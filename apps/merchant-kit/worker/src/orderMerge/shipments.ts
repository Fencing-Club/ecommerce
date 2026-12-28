import { and, eq, exists, sql } from "drizzle-orm"
import { request, assertNoUserErrors, type AdminQuery } from "../../../shared/adminApi"
import {
  dayAt,
  defaults,
  expand,
  normalize,
  originalTag,
  purchaseTags,
  ready,
  reasons,
  reviewFields,
  refundPlan,
  retryMergeEmail,
  type Purchase,
  type Shipment,
  type Settings
} from "../../../shared/orderMerge"
import { database } from "../db"
import { mergeMembers, mergeShipments } from "../db/schema"
import type { Env } from "../shopify"
import { sendMerge, sendRefundReceipt } from "./email"
import { labelQuote } from "./labelCost"
import { cancelOrder, createOrder, nextParcel, recoverOrder, shippingInput } from "./shippingOrder"
import { digest, purchase, snapshot, sources, type Source } from "./shopifyOrders"
type Context = { admin: AdminQuery; orderAdmin?: () => Promise<AdminQuery>; env: Env; shop: string; zone: string }
type Row = Shipment["orders"][number]
type Mutation = {
  userErrors: { message: string }[]
  fulfillmentHold?: { id: string }
  fulfillment?: { id: string }
  refund?: { id: string }
}
async function mutate(admin: AdminQuery, doc: string, variables: Record<string, unknown>) {
  const result = await request<Record<string, Mutation>>(admin, doc, variables)
  const payload = Object.values(result)[0]
  if (!payload) {
    throw new Error("unknown")
  }
  assertNoUserErrors(payload.userErrors)
  return payload
}
const routeOf = (order: Source) => order.fulfillmentOrders.nodes[0]
function ownHold(order: Source, id: string) {
  return order.fulfillmentOrders.nodes
    .flatMap((f) => f.fulfillmentHolds)
    .find((h) => h.heldByRequestingApp && h.handle === id)
}
async function release(admin: AdminQuery, order: Source, job: Shipment) {
  const h = ownHold(order, job.id)
  if (!h) {
    return
  }
  const route = order.fulfillmentOrders.nodes.find((f) => f.fulfillmentHolds.some((held) => held.id === h.id))
  if (!route) {
    throw new Error("hold")
  }
  await mutate(
    admin,
    `mutation Release($id:ID!,$holds:[ID!]!){fulfillmentOrderReleaseHold(id:$id,holdIds:$holds){fulfillmentOrder{id} userErrors{message}}}`,
    { id: route.id, holds: [h.id] }
  )
}

async function postage(admin: AdminQuery, job: Shipment, row: Row, n: Source) {
  if (row.refund === 0 || row.refundId) {
    return
  }
  if (n.refunds.length || n.returnStatus !== "NO_RETURN" || n.cancelledAt) {
    throw new Error("refund")
  }
  const total = (await purchase(n)).shipping
  if (total < row.refund) {
    throw new Error("refund")
  }
  const partial = total !== row.refund
  if (partial && n.shippingLines.nodes.some((s) => s.taxLines.length)) {
    throw new Error("tax")
  }
  const amount = (row.refund / 100).toFixed(2)
  type Estimate = {
    order: {
      suggestedRefund: {
        amountSet: { shopMoney: { amount: string } }
        suggestedTransactions: {
          amountSet: { shopMoney: { amount: string } }
          gateway: string
          parentTransaction: { id: string } | null
        }[]
      }
    }
  }
  const data = await request<Estimate>(
    admin,
    `query Preview($id:ID!,$amount:Money){order(id:$id){suggestedRefund(suggestFullRefund:false,refundLineItems:[],refundShipping:true,shippingAmount:$amount){amountSet{shopMoney{amount}} suggestedTransactions{amountSet{shopMoney{amount}} gateway parentTransaction{id}}}}}`,
    { id: n.id, amount: partial ? amount : null }
  )
  const estimate = data.order.suggestedRefund
  const [transaction] = estimate.suggestedTransactions
  if (
    estimate.suggestedTransactions.length !== 1 ||
    !transaction?.parentTransaction ||
    [estimate, transaction].some((m) => Math.round(Number(m.amountSet.shopMoney.amount) * 100) !== row.refund)
  ) {
    throw new Error("refund")
  }
  const result = await mutate(
    admin,
    `mutation Refund($input:RefundInput!,$key:String!){refundCreate(input:$input) @idempotent(key:$key){refund{id} userErrors{message}}}`,
    {
      key: job.id + "-" + n.id.split("/").at(-1),
      input: {
        orderId: n.id,
        notify: false,
        note: "Combined shipping " + job.id,
        shipping: partial ? { amount } : { fullRefund: true },
        transactions: [
          {
            orderId: n.id,
            kind: "REFUND",
            gateway: transaction.gateway,
            parentId: transaction.parentTransaction.id,
            amount
          }
        ]
      }
    }
  )
  if (!result.refund) {
    throw new Error("refund")
  }
  row.refundId = result.refund.id
}
function mergeTags(n: Source, row: Row) {
  const owned = new Set(row.addedTags)
  return n.tags.filter((tag) => owned.has(tag))
}
async function decorate(ctx: Context, job: Shipment, n: Source, row: Row) {
  const render = (s: string) =>
    expand(
      s,
      job.orders.map((o) => o.name),
      dayAt(job.created, ctx.zone)
    )
  const existing = new Set(n.tags.map(normalize))
  const tags = purchaseTags(job.settings).filter((tag) => !existing.has(normalize(tag)))
  const addition = render(job.settings.note).trim()
  const note =
    addition && !n.note?.split("\n").includes(addition) ? [n.note, addition].filter(Boolean).join("\n") : n.note
  if (tags.length) {
    await mutate(
      ctx.admin,
      "mutation AddTags($id:ID!,$tags:[String!]!){tagsAdd(id:$id,tags:$tags){userErrors{message}}}",
      { id: n.id, tags }
    )
    row.addedTags = [...new Set([...(row.addedTags ?? []), ...tags])]
    await persist(ctx, job, "Added shipment tags to " + row.name, true)
  }
  if (note !== n.note) {
    await mutate(
      ctx.admin,
      `mutation Decorate($input:OrderInput!){orderUpdate(input:$input){order{id} userErrors{message}}}`,
      { input: { id: n.id, note } }
    )
  }
}

function entry(job: Shipment, action: string) {
  job.updated = Date.now()
  job.events.push({ at: job.updated, action })
}
const lease = 120_000
function available(job: Shipment) {
  if ((job.busyUntil ?? 0) > Date.now()) {
    throw new Error("stale")
  }
}
async function persist(ctx: Context, job: Shipment, action: string, continuing = false) {
  job.busyUntil = continuing ? Date.now() + lease : 0
  const db = database(ctx.env)
  entry(job, action)
  const version = job.version
  const update = db
    .update(mergeShipments)
    .set({ record: { ...job, version: version + 1 }, version: version + 1, updated: job.updated })
    .where(and(eq(mergeShipments.shop, ctx.shop), eq(mergeShipments.id, job.id), eq(mergeShipments.version, version)))
    .returning({ id: mergeShipments.id })
  if (job.stage === "undone") {
    // Release the claims in the same transaction as the final state change.
    const [updated] = await db.batch([
      update,
      db.delete(mergeMembers).where(
        and(
          eq(mergeMembers.shop, ctx.shop),
          eq(mergeMembers.shipment, job.id),
          exists(
            db
              .select()
              .from(mergeShipments)
              .where(
                and(
                  eq(mergeShipments.id, job.id),
                  eq(mergeShipments.version, version + 1),
                  sql`json_extract(${mergeShipments.record}, '$.stage') = 'undone'`
                )
              )
          )
        )
      )
    ])
    if (!updated.length) {
      throw new Error("stale")
    }
  } else if (!(await update).length) {
    throw new Error("stale")
  }
  job.version = version + 1
}
async function reserve(ctx: Context, job: Shipment) {
  for (const row of job.orders) {
    const [n] = await sources(ctx.admin, [row.id])
    if (!n) {
      throw new Error("selection")
    }
    const view = await purchase(n, job.id)
    if (view.risks.length) {
      throw new Error("changed")
    }
    const held = ownHold(n, job.id)
    if (held) {
      row.hold = held.id
    } else {
      const payload = await mutate(
        ctx.admin,
        `mutation Hold($id:ID!,$input:FulfillmentOrderHoldInput!){fulfillmentOrderHold(id:$id,fulfillmentHold:$input){fulfillmentHold{id} userErrors{message}}}`,
        {
          id: routeOf(n)?.id,
          input: { handle: job.id, reason: "OTHER", reasonNotes: "Order Merge " + job.id, notifyMerchant: false }
        }
      )
      row.hold = payload.fulfillmentHold?.id
    }
  }
  const check = await sources(
    ctx.admin,
    job.orders.map((r) => r.id)
  )
  if (check.some((n) => !ownHold(n, job.id))) {
    throw new Error("hold")
  }
  const rows = await Promise.all(check.map((n) => purchase(n, job.id)))
  if ((await snapshot(rows)) !== job.fingerprint || reasons(rows, job.settings, Date.now(), ctx.zone).length) {
    throw new Error("changed")
  }
  if (job.creatingOrder) {
    await recoverOrder(ctx.admin, job)
  } else if (!job.shippingOrder) {
    const admin = ctx.orderAdmin ? await ctx.orderAdmin() : ctx.admin
    const order = shippingInput(job, check)
    job.mergedTags = order.tags
    job.creatingOrder = true
    await persist(ctx, job, "Original orders held. Creating the shipping order.", true)
    await createOrder(admin, job, order)
  }
  await persist(ctx, job, "Shipping order verified.", true)
  for (const [i, row] of job.orders.entries()) {
    const n = check[i]
    if (n && !row.decorated) {
      await decorate(ctx, job, n, row)
      row.decorated = true
    }
  }
  // The order or its routing can change while Shopify creates the copy and adds the picking markers.
  const held = await sources(
    ctx.admin,
    job.orders.map((o) => o.id)
  )
  if (await packingChange(job, held)) {
    throw new Error("changed")
  }
  delete job.alert
  job.stage = "packing"
  if (job.delivery === "pending") {
    await email(ctx, job, held)
  }
}
async function email(ctx: Context, job: Shipment, orders: Source[]) {
  try {
    await sendMerge(ctx.env, ctx.shop, ctx.admin, job, orders)
    job.delivery = "sent"
  } catch {
    job.delivery = "failed"
  }
}
async function fieldHashes(rows: Purchase[], salt: string): Promise<Record<string, Record<string, string>>> {
  return Object.fromEntries(
    await Promise.all(
      rows.map(async (o) => [
        o.id,
        Object.fromEntries(
          await Promise.all(
            Object.entries(reviewFields(o)).map(async ([key, value]) => [
              key,
              await digest(JSON.stringify([salt, o.id, key, value]))
            ])
          )
        )
      ])
    )
  )
}
export async function createShipment(
  ctx: Context,
  orders: Purchase[],
  settings: Settings,
  automatic: boolean,
  approved: number
) {
  if (!ready(settings) || reasons(orders, settings, Date.now(), ctx.zone).length) {
    throw new Error("blocked")
  }
  const refunds = refundPlan(orders, settings)
  const sum = refunds.reduce((a, b) => a + b, 0)
  if (sum !== approved || (automatic && sum > settings.autoCap)) {
    throw new Error("approval")
  }
  const now = Date.now()
  const job: Shipment = {
    id: "om-" + crypto.randomUUID(),
    settings: { ...settings, staff: defaults.staff },
    stage: "reserving",
    created: now,
    updated: now,
    version: 1,
    busyUntil: now + lease,
    automatic,
    fingerprint: await snapshot(orders),
    orders: orders.map((o, i) => ({ id: o.id, name: o.name, refund: refunds[i] ?? 0 })),
    events: [],
    label:
      settings.refund === "label"
        ? { currency: orders[0]?.currency ?? "", charges: orders.map((o) => o.shipping), status: "waiting" }
        : undefined,
    delivery: settings.send ? "pending" : "off"
  }
  job.fieldHashes = await fieldHashes(orders, job.id)
  entry(job, automatic ? "Scheduled merge" : "Staff confirmed merge")
  const db = database(ctx.env)
  await db.batch([
    db.insert(mergeShipments).values({ shop: ctx.shop, id: job.id, record: job, version: job.version, updated: now }),
    db.insert(mergeMembers).values(job.orders.map((o) => ({ shop: ctx.shop, source: o.id, shipment: job.id })))
  ])
  try {
    await reserve(ctx, job)
    await persist(ctx, job, "Ready to ship the merged order.")
  } catch {
    job.stage = "repair"
    job.alert = job.creatingOrder
      ? "Shopify may have created the merged order. Check for it before packing."
      : "Packing is paused. Check the holds on the original orders."
    await persist(ctx, job, job.alert)
  }
  return job
}
export type Action = "retry" | "dispatch" | "undo" | "resend"
function trackingChanges(job: Shipment, originals: Source[], corrections: { index: number; number: string }[]) {
  const changes = []
  for (const { index, number } of corrections) {
    const row = job.orders[index],
      n = originals[index]
    const active = n?.fulfillments.filter((f) => f.status === "SUCCESS") ?? []
    const f = active[0]
    if (
      !row?.sent ||
      !n ||
      n.cancelledAt ||
      n.displayFulfillmentStatus !== "FULFILLED" ||
      !f?.id ||
      f.id !== row.fulfillmentId ||
      active.length !== 1 ||
      f.trackingInfo.length !== 1
    ) {
      throw new Error("tracking")
    }
    const current = f.trackingInfo[0]?.number
    if (current !== row.sent && current !== number) {
      throw new Error("tracking")
    }
    if (number !== row.sent) {
      changes.push({ row, number, id: f.id, write: current !== number })
    }
  }
  return changes
}
const trackingWarning =
  "Stop shipping. Check for canceled labels or tracking changes on the merged order and originals. Confirm which parcels left before sending a replacement."

export async function inspectShipment(ctx: Context, job: Shipment) {
  if (job.stage !== "shipped" || job.alert) {
    return
  }
  try {
    const parcel = await nextParcel(ctx.admin, job, () =>
      sources(
        ctx.admin,
        job.orders.map((o) => o.id)
      )
    )
    if (
      !parcel ||
      parcel.ids.length ||
      parcel.corrections.length !== job.orders.length ||
      trackingChanges(job, parcel.originals, parcel.corrections).length
    ) {
      throw new Error("tracking")
    }
  } catch (error) {
    // Network failures leave the next periodic check in charge. Only a confirmed
    // discrepancy warrants a staff alert. Corrections require the dispatch path.
    if (!(error instanceof Error) || !["tracking", "changed", "shippingOrder"].includes(error.message)) {
      throw error
    }
    await flagShipment(ctx, job, trackingWarning)
  }
}
async function checkTracking(
  ctx: Context,
  job: Shipment,
  originals: Source[],
  corrections: { index: number; number: string }[]
) {
  const changes = trackingChanges(job, originals, corrections)
  if (!changes.length) {
    return
  }
  await persist(ctx, job, "Checking corrected tracking against the original fulfillments", true)
  for (const { row, number, id, write } of changes) {
    if (write) {
      const result = await mutate(
        ctx.admin,
        `mutation CorrectTracking($id:ID!,$tracking:FulfillmentTrackingInput!){fulfillmentTrackingInfoUpdate(fulfillmentId:$id,trackingInfoInput:$tracking,notifyCustomer:false){fulfillment{id} userErrors{message}}}`,
        { id, tracking: { number } }
      )
      if (result.fulfillment?.id !== id) {
        throw new Error("tracking")
      }
      const [fresh] = await sources(ctx.admin, [row.id])
      if (!fresh || !isDispatched(fresh, number)) {
        throw new Error("tracking")
      }
    }
    row.sent = number
  }
  if (job.stage === "shipped") {
    delete job.alert
  }
  await persist(ctx, job, "Corrected tracking on the original orders.")
}
async function flagShipment(ctx: Context, job: Shipment, message: string) {
  if (job.alert === message && !job.busyUntil) {
    return
  }
  job.alert = message
  await persist(ctx, job, message)
}
async function packingChange(job: Shipment, before: Source[]) {
  const rows = await Promise.all(before.map((n) => purchase(n, job.id)))
  const changed = before.find((n, i) => {
    const row = job.orders[i]
    return row?.sent
      ? !isDispatched(n, row.sent)
      : !ownHold(n, job.id) || !n.tags.includes(originalTag) || rows[i]?.risks.length
  })
  if (changed || (await snapshot(rows)) !== job.fingerprint) {
    const order = changed ? changed.name : "An original order"
    let reason = "changed"
    if (changed?.cancelledAt) {
      reason = "was canceled"
    } else if (changed?.fulfillments.length) {
      reason = "has fulfillment activity"
    } else if (changed?.edited) {
      reason = "was edited"
    } else if (
      changed &&
      (changed.refunds.length ||
        changed.transactions?.some((t) => t.kind === "REFUND") ||
        changed.returnStatus !== "NO_RETURN")
    ) {
      reason = "has a return or refund"
    } else if (changed && !ownHold(changed, job.id)) {
      reason = "lost its hold"
    } else if (changed && !changed.tags.includes(originalTag)) {
      reason = "lost its warehouse tag"
    }
    const next =
      job.orders.some((o) => o.sent) || changed?.fulfillments.length
        ? "Compare the original shipments in Shopify before sending anything else."
        : "Void any unused label and undo this merge before packing again."
    const summary = []
    if (job.fieldHashes) {
      const current = await fieldHashes(rows, job.id)
      for (const row of rows) {
        const prior = job.fieldHashes[row.id]
        if (!prior) {
          continue
        }
        const fields = Object.keys(prior).filter((k) => prior[k] !== current[row.id]?.[k])
        if (fields.length) {
          summary.push(row.name + " changed (" + fields.join(", ") + ").")
        }
      }
    }
    const explanation = summary.length ? summary.join(" ") : order + " " + reason + "."
    return "Stop packing. " + explanation + " " + next
  }
  return null
}
async function checkPacking(ctx: Context, job: Shipment, before: Source[]) {
  const problem = await packingChange(job, before)
  if (problem) {
    await flagShipment(ctx, job, problem)
    throw new Error("changed")
  }
}
export async function act(ctx: Context, job: Shipment, action: Action) {
  available(job)
  const stage = job.stage
  let tracking = ""
  let ids: string[] = []
  const originals = () =>
    sources(
      ctx.admin,
      job.orders.map((o) => o.id)
    )
  let before: Source[]
  if (action === "dispatch") {
    if (!["packing", "dispatching", "shipped"].includes(stage)) {
      throw new Error("stage")
    }
    const parcel = await (async () => {
      try {
        const current = await nextParcel(ctx.admin, job, originals)
        if (current) {
          await checkTracking(ctx, job, current.originals, current.corrections)
        }
        return current
      } catch (error) {
        delete job.refundReview
        if (
          job.label &&
          job.label.status !== "approved" &&
          stage === "dispatching" &&
          job.orders.every((o) => o.sent)
        ) {
          job.label.status = "review"
          delete job.label.retryAt
        }
        await flagShipment(
          ctx,
          job,
          job.orders.some((row) => row.sent || row.pendingTracking)
            ? trackingWarning
            : "Stop packing. Check the merged order in Shopify for a canceled label, missing tracking or a warehouse change. Recheck after correcting it, or undo the merge if nothing shipped."
        )
        throw error
      }
    })()
    if (!parcel?.ids.length) {
      const waiting = job.orders.some((row) => !row.sent)
      if (waiting) {
        try {
          await checkPacking(ctx, job, parcel?.originals ?? (await originals()))
        } catch (error) {
          if (!(error instanceof Error && error.message === "changed")) {
            await flagShipment(
              ctx,
              job,
              "Stop packing. Shopify couldn’t confirm the original orders and holds. Recheck the shipment before shipping."
            )
          }
          throw error
        }
      }
      if (job.alert && (waiting || stage === "shipped")) {
        delete job.alert
        await persist(ctx, job, "Shipment checked in Shopify.")
      }
      return job
    }
    if (stage === "shipped") {
      throw new Error("stage")
    }
    for (const row of job.orders) {
      if (parcel.ids.includes(row.id)) {
        row.parcelId = parcel.parcels.get(row.id)
      }
    }
    before = parcel.originals
    tracking = parcel.tracking
    ids = parcel.ids
    job.stage = "dispatching"
  } else {
    before = await originals()
  }
  if (action === "undo") {
    if (
      job.orders.some((o) => o.sent) ||
      before.some((n) => n.fulfillments.some((f) => f.status === "SUCCESS")) ||
      !["packing", "repair", "undoing", "reserving"].includes(stage)
    ) {
      throw new Error("dispatched")
    }
    job.stage = "undoing"
  } else if (action === "retry") {
    if (!["repair", "reserving"].includes(stage) || job.orders.some((o) => o.sent)) {
      throw new Error("stage")
    }
    job.stage = "reserving"
  } else if (action === "resend") {
    if (!retryMergeEmail(job, Date.now())) {
      throw new Error("stage")
    }
    await checkPacking(ctx, job, before)
  }
  let mismatch: string | null = null
  await persist(ctx, job, "Started " + action, true)
  try {
    if (action === "undo") {
      if (!(await cancelOrder(ctx.admin, job))) {
        await persist(ctx, job, "Waiting for Shopify to cancel the shipping order. Originals remain on hold.")
        return job
      }
      for (const [i, n] of before.entries()) {
        const row = job.orders[i]
        if (!row || row.id !== n.id) {
          throw new Error("selection")
        }
        const tags = mergeTags(n, row)
        if (tags.length) {
          await mutate(
            ctx.admin,
            "mutation RemoveMarker($id:ID!,$tags:[String!]!){tagsRemove(id:$id,tags:$tags){userErrors{message}}}",
            { id: n.id, tags }
          )
        }
        await release(ctx.admin, n, job)
      }
      const check = await sources(
        ctx.admin,
        job.orders.map((o) => o.id)
      )
      if (
        check.some((n, i) => {
          const row = job.orders[i]
          return !row || ownHold(n, job.id) || mergeTags(n, row).length
        })
      ) {
        throw new Error("hold")
      }
      delete job.alert
      job.stage = "undone"
      await persist(ctx, job, "Released Order Merge holds. Purchases preserved.")
      return job
    }
    if (action === "retry") {
      await reserve(ctx, job)
    } else {
      const rows = await Promise.all(before.map((n) => purchase(n, job.id)))
      if (action === "dispatch") {
        for (const [i, row] of job.orders.entries()) {
          const n = before[i]
          if (n && row.pendingTracking && isDispatched(n, row.pendingTracking)) {
            row.fulfillmentId = n.fulfillments.find(
              (f) => f.status === "SUCCESS" && f.trackingInfo.some((t) => t.number === row.pendingTracking)
            )?.id
            row.sent = row.pendingTracking
            delete row.pendingTracking
          }
        }
      }
      if (
        (await snapshot(rows)) !== job.fingerprint ||
        before.some((n, i) => {
          const row = job.orders[i]
          if (row?.sent) {
            return !isDispatched(n, row.sent)
          }
          return (
            !n.tags.includes(originalTag) || (!ownHold(n, job.id) && !row?.pendingTracking) || rows[i]?.risks.length
          )
        })
      ) {
        mismatch = await packingChange(job, before)
        throw new Error("changed")
      }
      if (action === "dispatch") {
        for (const row of job.orders.filter((o) => ids.includes(o.id) && !o.sent)) {
          const original = rows.find((o) => o.id === row.id)
          if (!original) {
            throw new Error("changed")
          }
          const [n] = await sources(ctx.admin, [row.id])
          if (
            !n ||
            !n.tags.includes(originalTag) ||
            (!ownHold(n, job.id) && !row.pendingTracking) ||
            (await purchase(n, job.id)).risks.length ||
            (await snapshot([await purchase(n, job.id)])) !== (await snapshot([original]))
          ) {
            throw new Error("hold")
          }
          row.pendingTracking = tracking
          await persist(ctx, job, "Preparing tracking for " + row.name, true)
          await release(ctx.admin, n, job)
          const [fresh] = await sources(ctx.admin, [row.id])
          if (
            !fresh ||
            !fresh.tags.includes(originalTag) ||
            (await purchase(fresh, job.id)).risks.length ||
            fresh.fulfillmentOrders.nodes[0]?.status !== "OPEN" ||
            fresh.fulfillmentOrders.nodes[0]?.fulfillmentHolds.length ||
            (await snapshot([await purchase(fresh, job.id)])) !== (await snapshot([original]))
          ) {
            throw new Error("changed")
          }
          const notifyCustomer = job.settings.notify && !job.orders.some((o) => o.sent === tracking)
          const result = await mutate(
            ctx.admin,
            `mutation Dispatch($f:FulfillmentInput!){fulfillmentCreate(fulfillment:$f){fulfillment{id} userErrors{message}}}`,
            {
              f: {
                notifyCustomer,
                trackingInfo: { number: tracking },
                lineItemsByFulfillmentOrder: [{ fulfillmentOrderId: routeOf(fresh)?.id }]
              }
            }
          )
          if (!result.fulfillment) {
            throw new Error("tracking")
          }
          row.fulfillmentId = result.fulfillment.id
          row.sent = tracking
          delete row.pendingTracking
          await persist(ctx, job, "Dispatched " + row.name, true)
        }
      } else {
        await email(ctx, job, before)
      }
    }
    delete job.alert
    await persist(
      ctx,
      job,
      {
        retry: "Shipping order and holds verified",
        resend: "Email checked",
        dispatch: "Tracking recorded"
      }[action]
    )
  } catch {
    if (job.stage === "reserving") {
      job.stage = "repair"
    }
    if (action === "undo" && !job.cancelRequested) {
      job.stage = stage
    }
    await flagShipment(
      ctx,
      job,
      mismatch ??
        (job.orders.some((row) => row.pendingTracking)
          ? "Stop packing. Check tracking on the originals in Shopify. Retry sync to check for an existing fulfillment before recording tracking."
          : "Stop packing. Check the original orders and tracking in Shopify before retrying.")
    )
    throw new Error("repair")
  }
  if (job.stage === "dispatching" && job.orders.every((o) => o.sent)) {
    await settle(ctx, job)
  }
  return job
}
function isDispatched(n: Source, tracking: string) {
  return (
    n.displayFulfillmentStatus === "FULFILLED" &&
    !n.cancelledAt &&
    n.fulfillments.some((f) => f.status === "SUCCESS" && f.trackingInfo.some((t) => t.number === tracking))
  )
}
function verifiedRefund(n: Source, job: Shipment, row: Row) {
  const receipt = n.refunds.find((r) =>
    row.refundId ? r.id === row.refundId : r.note === "Combined shipping " + job.id
  )
  if (!receipt) {
    return false
  }
  row.refundId = receipt.id
  const [t] = receipt.transactions.nodes
  if (
    receipt.transactions.nodes.length !== 1 ||
    t?.kind !== "REFUND" ||
    t.status !== "SUCCESS" ||
    Math.round(Number(receipt.totalRefundedSet.shopMoney.amount) * 100) !== row.refund
  ) {
    throw new Error("refund")
  }
  return true
}
// Hand off exactly one unresolved adjustment. Never issue money or count a manual decision as a receipt.
export async function manageRefund(ctx: Context, job: Shipment, order: string) {
  available(job)
  const row = job.orders.find((o) => o.id === order)
  if (
    !row?.refund ||
    row.refundManaged ||
    !job.alert ||
    job.refundReview !== order ||
    job.stage !== "dispatching" ||
    job.orders.some((o) => !o.sent)
  ) {
    throw new Error("stage")
  }
  const all = await sources(
    ctx.admin,
    job.orders.map((o) => o.id)
  )
  if (all.some((n, i) => !isDispatched(n, job.orders[i]?.sent ?? ""))) {
    throw new Error("tracking")
  }
  await confirmParcel(ctx, job, all)
  const original = all.find((o) => o.id === order)
  if (!original) {
    throw new Error("selection")
  }
  const matched = original.refunds.find((r) =>
    row.refundId ? r.id === row.refundId : r.note === "Combined shipping " + job.id
  )
  if (matched?.transactions.nodes.some((t) => t.kind === "REFUND" && t.status === "SUCCESS")) {
    if (verifiedRefund(original, job, row)) {
      throw new Error("stale")
    }
  }
  row.refundManaged = true
  delete row.refundBlocked
  delete job.refundReview
  delete job.alert
  const finished = job.orders.every(
    (o) => !o.refund || o.refundManaged || all.some((n) => n.id === o.id && verifiedRefund(n, job, o))
  )
  if (finished) {
    job.stage = "shipped"
    entry(job, "Store owner took over the shipping refund on " + row.name + ". Order Merge won’t send this refund.")
    await completeShipment(ctx, job)
    return job
  }
  await persist(
    ctx,
    job,
    "Store owner took over the shipping refund on " + row.name + ". Order Merge won’t send this refund."
  )
  return job
}
// Shopify can cancel a label between the first fulfillment event and the refund.
async function confirmParcel(ctx: Context, job: Shipment, originals: Source[]) {
  const parcel = await nextParcel(ctx.admin, job, async () => originals)
  if (
    !parcel ||
    parcel.corrections.length !== job.orders.length ||
    parcel.corrections.some((c) => job.orders[c.index]?.sent !== c.number)
  ) {
    throw new Error("tracking")
  }
}
async function priceShipment(ctx: Context, job: Shipment, all: Source[], approval?: number) {
  const label = job.label
  if (!label || label.status === "manual") {
    throw new Error("label")
  }
  const quote = await labelQuote(ctx.admin, job)
  if (!quote) {
    if (label.quote) {
      throw new Error("label")
    }
    const now = Date.now()
    label.waitingSince ??= now
    const elapsed = now - label.waitingSince
    if (elapsed >= 86400000) {
      throw new Error("label")
    }
    const delay = elapsed < 3600000 ? 900000 : 3600000
    label.retryAt = Math.min(label.waitingSince + 86400000, now + (elapsed < 600000 ? 60000 : delay))
    delete job.alert
    await persist(ctx, job, "Waiting for Shopify to report the label cost.")
    return false
  }
  const previous = label.quote
  if (
    previous &&
    (quote.cost !== previous.cost ||
      JSON.stringify(previous.labels) !== JSON.stringify(quote.labels) ||
      JSON.stringify(previous.tracking) !== JSON.stringify(quote.tracking) ||
      !!previous.unlinked !== !!quote.unlinked)
  ) {
    throw new Error("label")
  }
  const purchases = await Promise.all(all.map((n) => purchase(n, job.id)))
  if (
    purchases.some(
      (p, i) =>
        p.id !== job.orders[i]?.id ||
        p.currency !== label.currency ||
        p.shipping !== label.charges[i] ||
        all[i]?.edited ||
        all[i]?.test
    )
  ) {
    throw new Error("label")
  }
  const plan = refundPlan(purchases, job.settings, quote.cost)
  if (purchases.some((p, i) => p.shippingTaxed && plan[i] && plan[i] !== p.shipping)) {
    throw new Error("tax")
  }
  if (previous && job.orders.some((row, i) => row.refund !== plan[i])) {
    throw new Error("label")
  }
  if (label.status === "approved") {
    return true
  }
  if (
    all.some(
      (n, i) =>
        n.returnStatus !== "NO_RETURN" ||
        n.displayFinancialStatus !== "PAID" ||
        n.presentmentCurrencyCode !== label.currency ||
        n.refunds.length ||
        purchases[i]?.refunded !== 0 ||
        n.transactions?.some((t) => t.kind === "REFUND") ||
        (n.transactions?.length ?? 0) >= 50
    )
  ) {
    throw new Error("payment")
  }
  const amount = plan.reduce((n, v) => n + v, 0)
  const approved = label.status === "approval" && previous && approval === amount
  label.quote = quote
  for (const [i, row] of job.orders.entries()) {
    row.refund = plan[i] ?? 0
  }
  if (amount > (quote.unlinked ? 0 : job.settings.autoCap) && !approved) {
    label.status = "approval"
    await flagShipment(
      ctx,
      job,
      quote.unlinked
        ? "Shopify reported a cost for this order without matching every tracking number. Check the labels in Shopify before approving the refund."
        : "Review the label cost and approve the shipping refund before any money is sent."
    )
    return false
  }
  label.status = "approved"
  delete job.alert
  await persist(
    ctx,
    job,
    amount ? "Label cost verified. Shipping refund approved." : "Label cost verified. No shipping refund is due.",
    true
  )
  return true
}

// No automatic payment has been authorized while the label is unresolved.
export async function handOffLabel(ctx: Context, job: Shipment) {
  available(job)
  const label = job.label
  if (
    !label ||
    !["approval", "review"].includes(label.status) ||
    job.stage !== "dispatching" ||
    !job.alert ||
    job.orders.some((row) => !row.sent || row.refundId || row.refundBlocked || row.refundManaged)
  ) {
    throw new Error("stage")
  }
  const all = await sources(
    ctx.admin,
    job.orders.map((o) => o.id)
  )
  if (all.some((n, i) => !isDispatched(n, job.orders[i]?.sent ?? ""))) {
    throw new Error("tracking")
  }
  await confirmParcel(ctx, job, all)
  label.status = "manual"
  for (const row of job.orders) {
    row.refund = 0
  }
  delete job.alert
  job.stage = "shipped"
  await persist(ctx, job, "Store owner will handle shipping in Shopify. Order Merge issued no refund.")
  return job
}
export async function settle(ctx: Context, job: Shipment, approval?: number) {
  available(job)
  if (job.stage !== "dispatching" || !job.orders.every((o) => o.sent)) {
    throw new Error("stage")
  }
  if (
    approval !== undefined &&
    (job.label?.status !== "approval" || !job.label.quote || approval !== job.orders.reduce((a, b) => a + b.refund, 0))
  ) {
    throw new Error("approval")
  }
  if (job.label) {
    delete job.label.retryAt
  }
  await persist(ctx, job, "Checking dispatch and approved refunds", true)
  delete job.refundReview
  let checking: Row | undefined
  try {
    const all = await sources(
      ctx.admin,
      job.orders.map((o) => o.id)
    )
    if (all.some((n, i) => !isDispatched(n, job.orders[i]?.sent ?? ""))) {
      throw new Error("tracking")
    }
    if (job.settings.refund === "label" || job.orders.some((row) => row.refund && !row.refundManaged)) {
      await confirmParcel(ctx, job, all)
    }
    if (job.settings.refund === "label" && !(await priceShipment(ctx, job, all, approval))) {
      return
    }
    for (const row of job.orders) {
      if (!row.refund || row.refundManaged) {
        continue
      }
      checking = undefined
      const [n] = await sources(ctx.admin, [row.id])
      if (!n || !isDispatched(n, row.sent ?? "")) {
        throw new Error("tracking")
      }
      checking = row
      if (verifiedRefund(n, job, row)) {
        delete row.refundBlocked
        continue
      }
      // Some gateways record an ERROR transaction without creating a Shopify Refund.
      // A missing refund object alone cannot prove that a payment attempt never happened.
      if (
        row.refundBlocked ||
        n.transactions?.some((t) => t.kind === "REFUND") ||
        (n.transactions?.length ?? 0) >= 50
      ) {
        row.refundBlocked = true
        throw new Error("refund")
      }
      if (
        row.refundId ||
        n.edited ||
        n.displayFinancialStatus !== "PAID" ||
        n.test ||
        n.presentmentCurrencyCode !== n.netPaymentSet.shopMoney.currencyCode
      ) {
        throw new Error("refund")
      }
      try {
        await postage(ctx.admin, job, row, n)
      } catch (error) {
        const [observed] = await sources(ctx.admin, [row.id])
        if (observed?.transactions?.some((t) => t.kind === "REFUND" && t.status !== "SUCCESS")) {
          row.refundBlocked = true
          throw new Error("refund")
        }
        throw error
      }
      await persist(ctx, job, "Submitted shipping refund for " + row.name, true)
      const [updated] = await sources(ctx.admin, [row.id])
      if (!updated || !verifiedRefund(updated, job, row)) {
        throw new Error("refund")
      }
    }
  } catch (e) {
    job.refundReview = checking?.id
    let message =
      "Check the label and tracking on the merged order and original purchases in Shopify. Recheck here before refunding shipping."
    if (job.label && !checking && job.label.status !== "approved") {
      job.label.status = "review"
    }
    if (job.label && !checking && !(e instanceof Error && e.message === "tracking")) {
      message =
        e instanceof Error && e.message === "tax"
          ? "A partial shipping tax refund needs review. Check the original payments in Shopify."
          : "The label cost could not be verified. Check for a void, replacement or missing Shopify Shipping label before retrying."
      if (e instanceof Error && e.message === "payment") {
        message =
          "A payment or return changed on an original order. Review all original payments in Shopify before refunding shipping."
      }
    } else if (checking?.refundBlocked) {
      message =
        "Shopify recorded a refund attempt on " +
        checking.name +
        ". Check the payment timeline. Order Merge won’t submit another refund."
    } else if (checking) {
      message =
        "Check the payment timeline on " +
        checking.name +
        " before retrying. Recheck the refund here or handle it in Shopify."
    }
    await flagShipment(ctx, job, message)
    throw e
  }
  delete job.alert
  job.stage = "shipped"
  await completeShipment(ctx, job)
}

async function completeShipment(ctx: Context, job: Shipment) {
  const confirmed = job.orders.filter((row) => row.refundId && !row.refundManaged && row.refund > 0)
  if (job.settings.sendRefund && confirmed.length && !job.refundDelivery) {
    // Claim delivery before sending. Losing an email response must never replay a financial action.
    job.refundDelivery = "failed"
    await persist(ctx, job, "Shipping refund confirmed. Preparing the customer receipt.", true)
    try {
      const orders = await sources(
        ctx.admin,
        job.orders.map((o) => o.id)
      )
      if (confirmed.some((row) => !orders.some((n) => n.id === row.id && verifiedRefund(n, job, row)))) {
        throw new Error("refund")
      }
      await sendRefundReceipt(ctx.env, ctx.shop, ctx.admin, job, orders)
      job.refundDelivery = "sent"
      entry(job, "Shipping refund receipt submitted.")
    } catch {
      entry(job, "Couldn’t confirm delivery of the shipping refund receipt. Check customer email history.")
    }
  }
  await persist(ctx, job, "Shipment complete. Handle returns on original purchases.")
}
