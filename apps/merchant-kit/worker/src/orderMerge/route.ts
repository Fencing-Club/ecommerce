import { and, eq, gt, inArray, or, desc, sql, isNull } from "drizzle-orm"
import type { AdminQuery } from "../../../shared/adminApi"
import {
  alertsEnabled,
  defaults,
  dayAt,
  firstPreviewDay,
  canJoin,
  suggestions,
  groupKey,
  validSettings,
  reasons,
  refundPlan,
  ready,
  scheduleTime,
  type Purchase,
  type Shipment,
  type Workspace
} from "../../../shared/orderMerge"
import { isRecord, isStringList } from "../../../shared/valueGuards"
import { database } from "../db"
import { mergePolicies, mergeShipments } from "../db/schema"
import { shopTasks } from "../schedule"
import { shopSender, storedSender } from "../sender"
import { adminQuery, requireShopAdmin, type Env } from "../shopify"
import { exchangeStaffToken } from "../staffSession"
import { notifyStaff, staffPreferences } from "./alerts"
import { deliveryHistory } from "./delivery"
import { replay } from "./replay"
import { act, createShipment, inspectShipment, manageRefund, handOffLabel, settle } from "./shipments"
import {
  collect,
  information,
  purchase,
  remaining,
  shippingSample,
  sources,
  warehouses,
  orderIndex,
  repeatedAccounts
} from "./shopifyOrders"
type Policy = typeof mergePolicies.$inferSelect
const abort = (error: string, status = 409) => Response.json({ error }, { status })
const idsValid = (ids: unknown): ids is string[] =>
  isStringList(ids) &&
  ids.length >= 2 &&
  ids.length <= 20 &&
  new Set(ids).size === ids.length &&
  ids.every((id) => /^gid:\/\/shopify\/Order\/\d+$/.test(id))
const byShop = (shop: string) => eq(mergePolicies.shop, shop)
async function policy(env: Env, shop: string): Promise<Policy> {
  const db = database(env)
  const current = await db.select().from(mergePolicies).where(byShop(shop)).get()
  if (current) {
    return { ...current, settings: { ...defaults, ...current.settings } }
  }
  const fresh = {
    shop,
    revision: 1,
    settings: defaults,
    active: 0,
    reviewed: false,
    dismissed: [],
    lastRun: null,
    queue: {},
    preview: null
  }
  await db.insert(mergePolicies).values(fresh).onConflictDoNothing()
  return fresh
}
async function change(env: Env, p: Policy, vars: Partial<Policy>) {
  const set = { ...vars, revision: p.revision + 1 }
  const rows = await database(env)
    .update(mergePolicies)
    .set(set)
    .where(and(byShop(p.shop), eq(mergePolicies.revision, p.revision)))
    .returning({ revision: mergePolicies.revision })
  if (!rows.length) {
    throw new Error("stale")
  }
}
async function history(env: Env, shop: string) {
  const records = await database(env)
    .select({ record: mergeShipments.record })
    .from(mergeShipments)
    .where(eq(mergeShipments.shop, shop))
    .orderBy(desc(mergeShipments.updated))
  return records.map((r) => r.record)
}
const openQuery = "status:open"
async function previews(admin: AdminQuery, p: Policy, start: string, end: string, zone: string) {
  const iso = (s: string, shift: number) => new Date(Date.parse(s) + shift * 86400000).toISOString().slice(0, 10)
  const { rows, partial } = await orderIndex(admin, "created_at:>=" + iso(start, -1) + " created_at:<" + iso(end, 2))
  const inRange = rows.filter((row) => {
    const day = dayAt(Date.parse(row.createdAt), zone)
    return day >= start && day <= end
  })
  const selected = repeatedAccounts(inRange)
  const records = await sources(
    admin,
    selected.map((o) => o.id)
  )
  const items = await replay(records, p.settings, zone)
  return { items, partial, count: inRange.length }
}
export async function orderMergeRoute(req: Request, env: Env, caller: { shop: string; idToken: string }) {
  const staff = await exchangeStaffToken(env, caller)
  if (staff.status !== "ok" || !staff.scopes?.has("write_orders")) {
    return abort("denied", 403)
  }
  const shop = caller.shop,
    admin = adminQuery(shop, staff.token),
    owner = staff.user?.owner === true
  const p = await policy(env, shop),
    db = database(env)
  if (req.method === "GET" && new URL(req.url).searchParams.get("view") === "alerts") {
    return Response.json(await history(env, shop), { headers: { "cache-control": "no-store" } })
  }
  if (req.method === "GET" && new URL(req.url).searchParams.get("view") === "delivery") {
    const kind = new URL(req.url).searchParams.get("kind")
    if (kind !== "Customer" && kind !== "Staff" && kind !== "Test") {
      return abort("invalid", 400)
    }
    if (kind !== "Customer" && !owner) {
      return abort("denied", 403)
    }
    return Response.json(await deliveryHistory(env, shop, kind), { headers: { "cache-control": "no-store" } })
  }
  const info = await information(admin)
  // Shopify only accepts orderCreate with installation credentials. All source reads and staff writes use the staff session.
  const orderAdmin = () => requireShopAdmin(env, shop)
  const ctx = { env, admin, orderAdmin, shop, zone: info.zone }
  const locations = info.missing.length ? [] : await warehouses(admin)
  if (p.settings.verificationLocation && !locations.some((l) => l.id === p.settings.verificationLocation)) {
    p.settings = {
      ...p.settings,
      verificationLocation: "",
      verificationReference: "",
      warehouse: false,
      shipping: false,
      integrations: false,
      otherApps: false
    }
  }
  const now = Date.now()
  if (req.method === "GET") {
    const shipments = await history(env, shop)
    const view = new URL(req.url).searchParams.get("view")
    if (view === "shipping-sample") {
      if (info.missing.length) {
        return abort("denied", 403)
      }
      return Response.json(await shippingSample(admin, info.currency, shipments), {
        headers: { "cache-control": "no-store" }
      })
    }
    const data =
      info.missing.length || view === "selection" ? { orders: [], partial: false } : await collect(admin, openQuery)
    const response: Workspace = {
      locations,
      settings: owner ? p.settings : { ...p.settings, staff: defaults.staff },
      senderVerified: owner && (await storedSender(env, shop))?.verified === true,
      revision: p.revision,
      active: p.active,
      dismissed: p.dismissed,
      shipments,
      ...data,
      ...info,
      reviewed: p.reviewed,
      owner,
      now,
      queue: p.queue
    }
    return Response.json(response, { headers: { "cache-control": "no-store" } })
  }
  if (req.method !== "POST") {
    return abort("method", 405)
  }
  const input: unknown = await req.json()
  if (!isRecord(input)) {
    return abort("invalid", 400)
  }
  const action = input.action
  try {
    if (action === "lookup") {
      const ids = input.ids
      if (!idsValid(ids) || info.missing.length) {
        return abort("selection")
      }
      const rows = await sources(admin, ids)
      return Response.json(await Promise.all(rows.map((n) => purchase(n))))
    }
    if (action === "settings" || action === "pause" || action === "activate" || action === "preview") {
      if (!owner) {
        return abort("owner", 403)
      }
      if (input.revision !== p.revision) {
        return abort("stale")
      }
      if (action === "preview") {
        const { start, end } = input
        if (
          typeof start !== "string" ||
          typeof end !== "string" ||
          ![start, end].every((s) => /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s))) ||
          start > end ||
          end > dayAt(now, info.zone) ||
          info.missing.length
        ) {
          return abort("dates")
        }
        if (start < firstPreviewDay(now, info.zone)) {
          return abort("history")
        }
        const result = await previews(admin, p, start, end, info.zone)
        const preview = result.partial ? null : crypto.randomUUID()
        await db
          .update(mergePolicies)
          .set({ preview })
          .where(and(byShop(shop), eq(mergePolicies.revision, p.revision)))
        return Response.json({ ...result, preview })
      }
      if (action === "activate") {
        if (info.missing.length || !ready(p.settings) || !input.preview || input.preview !== p.preview) {
          return abort("setup")
        }
        await change(env, p, { active: now, queue: {}, lastRun: null, preview: null })
      } else if (action === "pause") {
        await change(env, p, { active: 0, preview: null, queue: {} })
      } else {
        if (!validSettings(input.settings)) {
          return abort("settings", 400)
        }
        const settings = input.settings
        if (settings.verificationLocation && !locations.some((l) => l.id === settings.verificationLocation)) {
          return abort("setup")
        }
        if (
          p.settings.verificationLocation &&
          p.settings.verificationLocation !== settings.verificationLocation &&
          (settings.verificationReference === p.settings.verificationReference ||
            !settings.verificationReference.trim()) &&
          (settings.warehouse || settings.shipping || settings.integrations || settings.otherApps)
        ) {
          return abort("setup")
        }
        const staff = staffPreferences(settings.staff, p.settings.staff, now, info.zone)
        if (
          ((alertsEnabled(staff) && staff.since !== p.settings.staff.since) ||
            (settings.sendRefund && !p.settings.sendRefund)) &&
          !(await shopSender(env, shop))?.verified
        ) {
          return abort("sender")
        }
        await change(env, p, { settings: { ...settings, staff }, preview: null, active: 0, queue: {} })
      }
      return Response.json({ ok: true })
    }
    if (action === "reviewed") {
      await db
        .update(mergePolicies)
        .set({ reviewed: true })
        .where(and(byShop(shop), eq(mergePolicies.reviewed, false)))
      return Response.json({ ok: true })
    }
    if (action === "dismiss" || action === "restore" || action === "create") {
      const ids = input.ids
      if (!idsValid(ids) || input.revision !== p.revision) {
        return abort("stale")
      }
      const key = ids.slice().sort().join(",")
      if (action !== "create") {
        await change(env, p, {
          dismissed:
            action === "dismiss" ? Array.from(new Set([...p.dismissed, key])) : p.dismissed.filter((k) => k !== key)
        })
        return Response.json({ ok: true })
      }
      if (
        info.missing.length ||
        typeof input.refund !== "number" ||
        !isStringList(input.updated) ||
        input.confirm !== true
      ) {
        return abort("setup")
      }
      const updated = input.updated
      const fresh = await sources(admin, ids)
      if (fresh.some((n, i) => n.updatedAt !== updated[i])) {
        return abort("stale")
      }
      const purchases = await Promise.all(fresh.map((n) => purchase(n)))
      if (input.manual === true) {
        // The merchant can select a subset. A later matching purchase requires a fresh look.
        if (
          typeof input.reviewedAt !== "number" ||
          !Number.isSafeInteger(input.reviewedAt) ||
          input.reviewedAt > now ||
          now - input.reviewedAt > 3600000
        ) {
          return abort("stale")
        }
        const more = await collect(admin, "status:open created_at:>'" + new Date(input.reviewedAt).toISOString() + "'")
        if (
          more.partial ||
          more.orders.some((o) => !ids.includes(o.id) && !o.risks.length && o.account === purchases[0]?.account)
        ) {
          return abort("membership")
        }
      } else {
        const data = await collect(admin, openQuery)
        const group = suggestions(data.orders, p.settings, now, info.zone, await history(env, shop)).find((g) =>
          g.some((o) => ids.includes(o.id))
        )
        if (data.partial || !group || groupKey(group) !== key) {
          return abort("membership")
        }
      }
      const record = await createShipment(
        ctx,
        purchases,
        {
          ...p.settings,
          send: p.settings.send && input.send === true,
          ...(input.bulk === true ? { autoCap: 0, sendRefund: false } : {})
        },
        false,
        input.refund
      )
      return Response.json(record)
    }
    if (typeof input.id !== "string") {
      return abort("invalid")
    }
    const record = await db
      .select()
      .from(mergeShipments)
      .where(and(eq(mergeShipments.shop, shop), eq(mergeShipments.id, input.id)))
      .get()
    if (!record || record.version !== input.version) {
      return abort("stale")
    }
    const job = record.record
    if (action === "details") {
      const raw = await sources(
        admin,
        job.orders.map((o) => o.id)
      )
      const orders = await Promise.all(raw.map((n) => purchase(n, job.id)))
      for (const [i, o] of orders.entries()) {
        if (info.canReadReturns && job.orders[i]?.sent) {
          orders[i] = await remaining(admin, o)
        }
      }
      return Response.json(orders, { headers: { "cache-control": "no-store" } })
    }
    if (input.confirm !== true) {
      return abort("confirmation")
    }
    if (action === "manageRefund") {
      if (!owner) {
        return abort("owner", 403)
      }
      if (typeof input.order !== "string") {
        return abort("invalid")
      }
      return Response.json(await manageRefund(ctx, job, input.order))
    }
    if (action === "handOffLabel") {
      if (!owner) {
        return abort("owner", 403)
      }
      return Response.json(await handOffLabel(ctx, job))
    }
    if (action === "settle" || action === "approveLabel") {
      if (action === "approveLabel") {
        if (!owner) {
          return abort("owner", 403)
        }
        if (typeof input.refund !== "number" || job.label?.status !== "approval") {
          return abort("approval")
        }
      }
      if (job.stage !== "dispatching" || job.orders.some((o) => !o.sent)) {
        return abort("stage")
      }
      await act(ctx, job, "dispatch")
      await settle(ctx, job, action === "approveLabel" && typeof input.refund === "number" ? input.refund : undefined)
      return Response.json(job)
    }
    if (action !== "undo" && action !== "retry" && action !== "dispatch" && action !== "resend") {
      return abort("invalid")
    }
    return Response.json(await act(ctx, job, action))
  } catch (error) {
    const code = error instanceof Error ? error.message : ""
    return abort(
      [
        "changed",
        "selection",
        "repair",
        "stage",
        "tracking",
        "payment",
        "label",
        "shippingOrder",
        "refund",
        "hold",
        "dispatched",
        "approval",
        "blocked",
        "stale",
        "tax"
      ].includes(code)
        ? code
        : "recheck"
    )
  }
}

async function runShop(env: Env, p: Policy, now: number) {
  const { shop, settings: s } = p
  const initialSlot = p.lastRun
  if (!ready(s)) {
    return
  }
  const admin = await requireShopAdmin(env, shop)
  const { missing, zone } = await information(admin)
  if (missing.length || !(await warehouses(admin)).some((l) => l.id === s.verificationLocation)) {
    return
  }
  const result = await collect(admin, openQuery, s.timing !== "delay")
  if (result.partial) {
    return
  }
  const jobs = await history(env, shop)
  const queue: Record<string, number> = {}
  const scheduled = !["immediate", "delay"].includes(s.timing)
  const slot = dayAt(now, zone) + "-" + s.hour
  const due = scheduleTime(s, now, now, zone) !== null
  const candidates: Purchase[][] = []
  for (const order of result.orders) {
    if (order.created >= p.active && canJoin(order, s, now, jobs)) {
      queue[order.id] = p.queue[order.id] ?? now
    }
  }
  for (const orders of suggestions(
    result.orders.filter((o) => o.created >= p.active && canJoin(o, s, now, jobs)),
    s,
    now,
    zone,
    jobs
  )) {
    if (
      orders.some((o) => o.created < p.active) ||
      p.dismissed.includes(groupKey(orders)) ||
      reasons(orders, s, now, zone, jobs).length
    ) {
      continue
    }
    const first = Math.min(...orders.map((o) => queue[o.id] ?? now))
    const time = scheduleTime(s, first, now, zone)
    if (time === null || time > now || (scheduled && p.lastRun === slot)) {
      continue
    }
    const sum = refundPlan(orders, s).reduce((n, v) => n + v, 0)
    if (sum <= s.autoCap) {
      candidates.push(orders)
    }
  }
  const stamp = scheduled && due ? slot : p.lastRun
  if (JSON.stringify(p.queue) !== JSON.stringify(queue) || stamp !== p.lastRun) {
    const claim = await database(env)
      .update(mergePolicies)
      .set({ queue, lastRun: stamp })
      .where(
        and(
          byShop(shop),
          eq(mergePolicies.revision, p.revision),
          eq(mergePolicies.active, p.active),
          initialSlot === null ? isNull(mergePolicies.lastRun) : eq(mergePolicies.lastRun, initialSlot),
          eq(mergePolicies.queue, p.queue)
        )
      )
      .returning({ shop: mergePolicies.shop })
    if (!claim.length) {
      return
    }
  }
  for (const orders of candidates) {
    const fresh = await policy(env, shop)
    if (fresh.active !== p.active || fresh.revision !== p.revision) {
      return
    }
    const latest = await sources(
      admin,
      orders.map((o) => o.id)
    )
    if (latest.some((n, i) => n.updatedAt !== orders[i]?.updated)) {
      continue
    }
    // A new order can arrive during the first scan. Rebuild this customer's group just before claiming it.
    const customer = orders[0]?.account.split("/").at(-1)
    if (!customer) {
      continue
    }
    const updated = await collect(admin, openQuery + " customer_id:" + customer)
    if (updated.partial) {
      continue
    }
    const current = suggestions(
      updated.orders.filter((o) => o.created >= p.active && canJoin(o, s, now, jobs)),
      s,
      now,
      zone,
      jobs
    )
    if (!current.some((group) => groupKey(group) === groupKey(orders))) {
      continue
    }
    const valid = await policy(env, shop)
    if (valid.revision !== p.revision || valid.active !== p.active) {
      return
    }
    await createShipment(
      { env, shop, admin, zone },
      orders,
      s,
      true,
      refundPlan(orders, s).reduce((a, b) => a + b, 0)
    )
  }
}
export async function fulfillmentChanged(env: Env, shop: string, orderId: string) {
  const row = await database(env)
    .select({ record: mergeShipments.record })
    .from(mergeShipments)
    .where(
      and(eq(mergeShipments.shop, shop), sql`json_extract(${mergeShipments.record}, '$.shippingOrder.id') = ${orderId}`)
    )
    .get()
  const job = row?.record
  if (!job || !["packing", "dispatching", "shipped"].includes(job.stage)) {
    return
  }
  if ((job.busyUntil ?? 0) > Date.now()) {
    throw new Error("stale")
  }
  const admin = await requireShopAdmin(env, shop)
  try {
    await act({ env, shop, admin, zone: "UTC" }, job, "dispatch")
  } catch (error) {
    // An actionable conflict is already recorded. Redelivery cannot fix it.
    if (
      !job.alert ||
      !(error instanceof Error) ||
      !["changed", "tracking", "shippingOrder", "repair", "refund", "label", "payment", "tax"].includes(error.message)
    ) {
      throw error
    }
  }
}
export async function mergeTick(env: Env, now: number, schedule = shopTasks()) {
  // A shop in review mode still needs fulfillment sync for existing merges.
  const pending = await database(env)
    .select()
    .from(mergeShipments)
    .where(sql`json_extract(${mergeShipments.record}, '$.stage') in ('packing','dispatching','undoing')`)
  // Claim a bounded batch atomically, without moving a completed merge in history
  // or invalidating staff reviews. Healthy reads do not touch the Shopify orders.
  const db = database(env)
  const { record, updated, id } = mergeShipments
  const last = sql`coalesce(json_extract(${record}, '$.trackingCheckedAt'), ${updated})`
  const hour = 3600000
  const due = db
    .select({ id })
    .from(mergeShipments)
    .where(
      and(
        gt(updated, now - 7 * 24 * hour),
        sql`json_extract(${record}, '$.stage') = 'shipped' and json_extract(${record}, '$.alert') is null
      and coalesce(json_extract(${record}, '$.busyUntil'), 0) <= ${now}
      and ${last} <= case when ${updated} > ${now - 24 * hour} then ${now - hour / 4} else ${now - 6 * hour} end`
      )
    )
    .orderBy(last, id)
    .limit(8)
  const completed = await db
    .update(mergeShipments)
    .set({ record: sql`json_set(${record}, '$.trackingCheckedAt', ${now})` })
    .where(inArray(id, due))
    .returning()
  const active = await database(env)
    .select()
    .from(mergePolicies)
    .where(or(gt(mergePolicies.active, 0), sql`json_extract(${mergePolicies.settings}, '$.staff.since') > 0`))
  const policies = new Map(active.map((p) => [p.shop, p]))
  const groups = Map.groupBy([...pending, ...completed], (row) => row.shop)
  const shops = new Set([...groups.keys(), ...policies.keys()]).values()
  async function drain() {
    for (const shop of shops) {
      await schedule(shop, async () => {
        for (const { record } of groups.get(shop) ?? []) {
          await checkShipment(env, shop, record, now)
        }
        const current = policies.get(shop)
        if (current?.active) {
          try {
            await runShop(env, { ...current, settings: { ...defaults, ...current.settings } }, now)
          } catch {
            console.warn("Order Merge could not complete a scheduled check")
          }
        }
        if (current?.settings.staff?.since) {
          try {
            await notifyStaff(env, current, now)
          } catch {
            console.warn("Order Merge could not send staff alerts")
          }
        }
      })
    }
  }
  await Promise.all([drain(), drain(), drain()])
}
async function checkShipment(env: Env, shop: string, job: Shipment, now: number) {
  if (
    (job.label?.retryAt ?? 0) > now ||
    !job.shippingOrder ||
    (job.busyUntil ?? 0) > now ||
    job.orders.some((o) => o.pendingTracking)
  ) {
    return
  }
  try {
    const admin = await requireShopAdmin(env, shop)
    const ctx = { env, admin, shop, zone: "UTC" }
    if (job.stage === "shipped") {
      await inspectShipment(ctx, job)
    } else if (job.stage === "undoing") {
      await act(ctx, job, "undo")
    } else if (job.orders.some((o) => !o.sent)) {
      await act(ctx, job, "dispatch")
    } else if (!job.alert) {
      await act(ctx, job, "dispatch")
      await settle(ctx, job)
    }
  } catch {
    console.warn("Order Merge could not confirm the Shopify shipment")
  }
}
export async function forgetMerges(env: Env, shop: string, ids?: string[]) {
  const db = database(env)
  if (!ids) {
    await db.delete(mergePolicies).where(byShop(shop))
    await db.delete(mergeShipments).where(eq(mergeShipments.shop, shop))
    return
  }
  if (!ids.length) {
    return
  }
  const p = await db.select().from(mergePolicies).where(byShop(shop)).get()
  if (!p) {
    return
  }
  const contains = (id: string) => ids.includes(id)
  for (const job of await history(env, shop)) {
    if ((job.shippingOrder && contains(job.shippingOrder.id)) || job.orders.some((o) => contains(o.id))) {
      await db.delete(mergeShipments).where(and(eq(mergeShipments.shop, shop), eq(mergeShipments.id, job.id)))
    }
  }
  await change(env, p, {
    dismissed: p.dismissed.filter((k) => !k.split(",").some(contains)),
    queue: Object.fromEntries(Object.entries(p.queue).filter(([id]) => !contains(id)))
  })
}
