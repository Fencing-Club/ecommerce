import { describe, expect, it, vi } from "vitest"
import { type AdminQuery } from "../../shared/adminApi"
import { readEmailColors } from "../../shared/emailColors"
import { defaults, originalTag, shippingRefund, type Settings } from "../../shared/orderMerge"
import { database } from "../src/db"
import { mergeMembers, mergePolicies, mergeShipments } from "../src/db/schema"
import { syncStoreBrand } from "../src/emailIdentity"
import { receiveEvent } from "../src/index"
import { replay } from "../src/orderMerge/replay"
import { orderMergeRoute, mergeTick, fulfillmentChanged } from "../src/orderMerge/route"
import { act, createShipment, manageRefund, handOffLabel, settle } from "../src/orderMerge/shipments"
import { shippingInput } from "../src/orderMerge/shippingOrder"
import {
  purchase,
  remaining,
  shippingSample,
  type Source,
  collect,
  orderIndex,
  sources
} from "../src/orderMerge/shopifyOrders"
import { readQueue } from "../src/queue"
import { emailDefaults, shopDefault, renderTemplate, saveTemplate, shopTemplate } from "../src/templates"
import { adminCall, fakeWorld, eventMessage, testEnv, shop } from "./fakes"

const price = (amount: string) => ({ shopMoney: { amount, currencyCode: "USD" } })
const settings: Settings = {
  ...defaults,
  verificationLocation: "warehouse",
  verificationReference: "Sandbox run",
  shipping: true,
  warehouse: true,
  otherApps: true,
  integrations: true,
  notify: true
}
function order(id: string): Source {
  const createdAt = "2026-12-10T00:00:00Z"
  return {
    id,
    name: "#" + id,
    test: false,
    closed: false,
    cancelledAt: null,
    createdAt,
    updatedAt: createdAt,
    sourceName: "web",
    presentmentCurrencyCode: "USD",
    displayFinancialStatus: "PAID",
    displayFulfillmentStatus: "UNFULFILLED",
    returnStatus: "NO_RETURN",
    tags: [],
    note: "Keep this",
    customer: { id: "account", tags: [] },
    email: "customer@example.com",
    statusPageUrl: "https://example.com/orders/" + id,
    shippingAddress: { name: "Example", address1: "1 Test St", city: "Example", zip: "12345", countryCodeV2: "US" },
    totalOutstandingSet: price("0"),
    netPaymentSet: price("25"),
    subtotalPriceSet: price("20"),
    totalRefundedSet: price("0"),
    taxesIncluded: false,
    edited: false,
    risk: { recommendation: "ACCEPT" },
    originalTotalDutiesSet: null,
    refunds: [],
    shippingLines: { nodes: [{ title: "Ground", code: "US", discountedPriceSet: price("5"), taxLines: [] }] },
    lineItems: {
      nodes: [
        {
          id,
          quantity: 1,
          currentQuantity: 1,
          taxable: true,
          taxLines: [],
          originalUnitPriceSet: price("20"),
          name: "Blade",
          sku: "B",
          product: { id: "p" },
          requiresShipping: true,
          customAttributes: [],
          sellingPlan: null,
          variant: { id: "variant", inventoryItem: { measurement: { weight: { value: 1, unit: "KILOGRAMS" } } } }
        }
      ]
    },
    fulfillments: [],
    fulfillmentOrders: {
      nodes: [
        {
          id,
          status: "OPEN",
          requestStatus: "UNSUBMITTED",
          deliveryMethod: { methodType: "SHIPPING" },
          assignedLocation: {
            location: { id: "warehouse", name: "Warehouse", address: { countryCode: "US" }, fulfillmentService: null }
          },
          fulfillmentHolds: [],
          lineItems: { nodes: [{ remainingQuantity: 1, lineItem: { id } }] }
        }
      ]
    }
  }
}
it("uses fulfillment ownership across sales channels, including Amazon orders routed to the same warehouse", async () => {
  const n = order("1")
  for (const sourceName of ["web", "shopify_draft_order", "pos", "other-channel"]) {
    expect((await purchase({ ...n, sourceName })).risks).toEqual([])
  }
  for (const sourceName of ["amazon", "amazon-us"]) {
    const amazon = { ...n, sourceName }
    expect((await purchase({ ...amazon, tags: [" fbm "] })).risks).toEqual([])
    expect((await purchase(amazon)).risks).toContain("needs an FBM tag to confirm merchant fulfillment.")
    expect((await purchase({ ...amazon, tags: ["FBM", "FBA"] })).risks).toContain(
      "is assigned to an external fulfillment service."
    )
  }
  const route = n.fulfillmentOrders.nodes[0]
  const location = route?.assignedLocation.location
  if (!route || !location) {
    throw new Error("Missing route")
  }
  location.fulfillmentService = { type: "THIRD_PARTY" }
  expect((await purchase(n)).risks).toContain("is assigned to an external fulfillment service.")
  location.fulfillmentService = { type: "MANUAL" }
  expect((await purchase(n)).risks).toEqual([])
  n.sourceName = "shopify_draft_order"
  route.deliveryMethod = { methodType: "LOCAL" }
  n.displayFinancialStatus = "PENDING"
  n.displayFulfillmentStatus = "FULFILLED"
  expect((await purchase(n)).risks).toEqual([
    "is not fully paid.",
    "has fulfillment activity.",
    "requires domestic parcel shipping. Local delivery and pickup cannot merge."
  ])
})
async function example(ids = ["1", "2"]) {
  const env = await testEnv()
  const originals = ids.map(order)
  const rows = await Promise.all(originals.map((o) => purchase(o)))
  const calls: string[] = [],
    notifications: boolean[] = []
  const fulfillments: { id: string; status: string; trackingInfo: { number: string }[]; lines: string[] }[] = []
  const copy = {
    id: "shipping",
    name: "#1052",
    sourceIdentifier: "",
    test: true,
    edited: false,
    cancelledAt: "",
    displayFulfillmentStatus: "UNFULFILLED",
    fulfillments,
    fulfillmentOrders: { nodes: [{ assignedLocation: { location: { id: "warehouse" } } }] }
  }
  function ship(number: string, lines = ids) {
    copy.fulfillments.push({ id: "f" + number, status: "SUCCESS", trackingInfo: [{ number }], lines })
    copy.displayFulfillmentStatus = lines.length === ids.length ? "FULFILLED" : "PARTIALLY_FULFILLED"
  }
  const label = {
    price: "6.25",
    report: "",
    reportCount: 1,
    reportOrder: "1052",
    mismatch: false,
    voided: false,
    duplicate: false,
    wrongCurrency: false,
    invalidId: false,
    replacement: false,
    missing: false
  }
  const fail = {
    lostOrder: false,
    pendingCancellation: false,
    hold: false,
    afterShip: false,
    afterRefund: false,
    splitTender: false
  }
  function find(id: string) {
    const n = originals.find((o) => o.id === id)
    const route = n?.fulfillmentOrders.nodes[0]
    if (!n || !route) {
      throw new Error("Missing original")
    }
    return { n, route }
  }
  type Vars = {
    query: string
    amount: string | null
    tracking: { number: string }
    filter: string
    order: { sourceIdentifier: string; lineItems: unknown[]; tags: string[] }
    ids: string[]
    id: string
    input: { handle: string; note: string; id: string; orderId: string; transactions: { amount: string }[] }
    holds: string[]
    tags: string[]
    f: {
      lineItemsByFulfillmentOrder: { fulfillmentOrderId: string }[]
      trackingInfo: { number: string }
      notifyCustomer: boolean
    }
  }
  function respond(doc: string, v: Vars) {
    if (doc.includes("query SelectedOrders") || doc.includes("query HistoricalOrders")) {
      return { nodes: v.ids.map((id) => find(id).n) }
    }
    if (doc.includes("query MergeIdentity")) {
      return {
        shop: {
          name: "Sample store",
          email: "owner@merchant.test",
          contactEmail: "contact@merchant.test",
          currencyCode: "USD",
          primaryDomain: { url: "https://merchant.test" },
          ianaTimezone: "UTC"
        }
      }
    }
    if (doc.includes("query MergeLabelCost")) {
      expect(v.id).toBe(copy.id)
      const nodes = fulfillments.map((f, i) => ({
        action: "shipping_label_created_success",
        arguments: [label.invalidId ? "bad" : i + 1 + Number(label.replacement), "label.pdf"],
        message: "Store purchased a shipping label for $" + label.price + ".",
        additionalContent: JSON.stringify({
          root_component: {
            content: [
              {
                content: [
                  {
                    key: [{ content: "Tracking number" }],
                    value: [{ content: label.mismatch ? "other" : f.trackingInfo[0]?.number }]
                  }
                ]
              }
            ]
          }
        })
      }))
      return {
        shop: { currencyCode: label.wrongCurrency ? "CAD" : "USD", shopAddress: { countryCodeV2: "US" } },
        order: {
          ...copy,
          displayFulfillmentStatus: "FULFILLED",
          fulfillments,
          events: {
            pageInfo: { hasNextPage: false },
            nodes: [
              ...(label.missing ? [] : nodes),
              ...(label.duplicate ? nodes : []),
              ...(label.voided ? [{ action: "shipping_label_voided" }] : [])
            ]
          }
        }
      }
    }
    if (doc.includes("query MergeLabelReport")) {
      expect(v.query).toContain("WHERE order_id = 1052")
      return {
        shop: { currencyCode: "USD" },
        shopifyqlQuery: {
          parseErrors: [],
          tableData: {
            rows: label.report
              ? [
                  {
                    order_id: label.reportOrder,
                    shipping_labels: String(label.reportCount),
                    shipping_label_costs: label.report
                  }
                ]
              : []
          }
        }
      }
    }
    if (doc.includes("query Preview")) {
      const t = { amountSet: price(v.amount ?? "5"), gateway: "test", parentTransaction: { id: "payment" } }
      return {
        order: {
          suggestedRefund: { amountSet: price(v.amount ?? "5"), suggestedTransactions: fail.splitTender ? [t, t] : [t] }
        }
      }
    }
    if (doc.includes("query ShippingOrder")) {
      return { order: copy }
    }
    if (doc.includes("query RecoverShippingOrder")) {
      expect(v.filter).toBe('source_identifier:"' + copy.sourceIdentifier + '"')
      return { orders: { nodes: [copy] } }
    }
    if (doc.includes("query ParcelLines")) {
      const lines = copy.fulfillments.find((f) => f.id === v.id)?.lines ?? []
      return {
        fulfillment: {
          fulfillmentLineItems: {
            pageInfo: { hasNextPage: false },
            nodes: lines.map((id) => ({
              quantity: 1,
              lineItem: { customAttributes: [{ key: "_mk_line", value: id }], variant: { id: "variant" } }
            }))
          }
        }
      }
    }
    const op = doc.split(" ")[1]?.split("(")[0] ?? ""
    calls.push(op)
    if (op === "CreateShippingOrder") {
      expect(doc).toContain("inventoryBehaviour:BYPASS")
      expect(doc).toContain("sendReceipt:false")
      expect(v.order).toMatchObject({
        test: true,
        financialStatus: "PAID",
        currency: "USD",
        shippingAddress: { address1: "1 Test St", countryCode: "US" }
      })
      expect(v.order).not.toHaveProperty("transactions")
      expect(v.order).not.toHaveProperty("customer")
      expect(v.order.lineItems).toHaveLength(originals.filter((o) => o.displayFulfillmentStatus === "ON_HOLD").length)
      expect(v.order.lineItems[0]).toMatchObject({
        variantId: "variant",
        quantity: 1,
        priceSet: price("20.00"),
        properties: [{ name: "_mk_line", value: ids[0] }]
      })
      expect(v.order.tags[0]).toBe("merged-order")
      expect(v.order.tags).not.toContain(v.order.sourceIdentifier)
      copy.sourceIdentifier = v.order.sourceIdentifier
      if (fail.lostOrder) {
        throw new Error("Lost create response")
      }
      return { orderCreate: { order: copy, userErrors: [] } }
    }
    if (op === "CancelShippingOrder") {
      expect(doc).toContain("restock:false")
      expect(v.id).toBe(copy.id)
      if (!fail.pendingCancellation) {
        copy.cancelledAt = "canceled"
      }
      return { orderCancel: { job: { id: "cancel" }, orderCancelUserErrors: [] } }
    }
    if (op === "Hold") {
      if (fail.hold && v.id === "2") {
        throw new Error("hold failed")
      }
      const { n, route } = find(v.id)
      const hold = { id: "held" + n.id, handle: v.input.handle, heldByRequestingApp: true }
      route.fulfillmentHolds.push(hold)
      route.status = "ON_HOLD"
      n.displayFulfillmentStatus = "ON_HOLD"
      return { hold: { fulfillmentHold: hold, userErrors: [] } }
    }
    if (op === "Release") {
      const { n, route } = find(v.id)
      route.fulfillmentHolds = route.fulfillmentHolds.filter((h) => !v.holds.includes(h.id))
      if (!route.fulfillmentHolds.length) {
        route.status = "OPEN"
        n.displayFulfillmentStatus = "UNFULFILLED"
      }
    } else if (op === "AddTags") {
      find(v.id).n.tags.push(...v.tags)
    } else if (op === "RemoveMarker") {
      const { n } = find(v.id)
      n.tags = n.tags.filter((t) => !v.tags.includes(t))
    } else if (op === "Decorate") {
      find(v.input.id).n.note = v.input.note
    } else if (op === "Dispatch") {
      const { n, route } = find(v.f.lineItemsByFulfillmentOrder[0]?.fulfillmentOrderId ?? "")
      if (route.status !== "OPEN") {
        throw new Error("Already fulfilled or held")
      }
      route.status = "CLOSED"
      n.displayFulfillmentStatus = "FULFILLED"
      n.fulfillments.push({
        id: "parcel" + n.id,
        status: "SUCCESS",
        createdAt: new Date().toISOString(),
        trackingInfo: [v.f.trackingInfo]
      })
      notifications.push(v.f.notifyCustomer)
      if (fail.afterShip) {
        throw new Error("Lost response")
      }
      return { dispatch: { fulfillment: { id: "parcel" + n.id }, userErrors: [] } }
    } else if (op === "CorrectTracking") {
      expect(doc).toContain("notifyCustomer:false")
      const n = find(v.id.slice(6)).n
      const f = n.fulfillments[0]
      if (!f) {
        throw new Error("Missing fulfillment")
      }
      f.trackingInfo = [v.tracking]
      return { correct: { fulfillment: { id: v.id }, userErrors: [] } }
    } else if (op === "Refund") {
      const { n } = find(v.input.orderId)
      n.refunds.push({
        id: "ref" + n.id,
        note: v.input.note,
        totalRefundedSet: price(v.input.transactions[0]?.amount ?? "0"),
        transactions: { nodes: [{ kind: "REFUND", status: "SUCCESS" }] }
      })
      if (fail.afterRefund) {
        throw new Error("Lost refund response")
      }
      return { refund: { refund: { id: "ref" + n.id }, userErrors: [] } }
    } else {
      throw new Error("Unexpected mutation " + op)
    }
    return { success: { userErrors: [] } }
  }
  const admin: AdminQuery = async (doc, options) =>
    Response.json({ data: respond(doc, await Response.json(options?.variables ?? {}).json()) }).json()
  const ctx = { shop, admin, env, zone: "UTC" }
  const create = (s = settings, amount = 0) => createShipment(ctx, rows, s, false, amount)
  return { ctx, label, copy, ship, db: database(env), create, find, fail, calls, notifications, respond, originals }
}
describe("Purchased shipping label refunds", () => {
  const policy: Settings = { ...settings, refund: "label", autoCap: 500, labelCost: 1 }

  it("uses the verified label once for two originals, subtracts handling and retries a lost payment response only by reading it", async () => {
    const { create, ship, ctx, fail, calls, find } = await example()
    const job = await create({ ...policy, handlingFee: 25 })
    expect(job.orders.map((o) => o.refund)).toEqual([0, 0])
    expect(calls).not.toContain("Refund")
    ship("TRACK")
    fail.afterRefund = true
    await expect(act(ctx, job, "dispatch")).rejects.toThrow("Lost refund response")
    expect(job.label?.quote).toMatchObject({ source: "timeline", cost: 625 })
    expect(job.orders.map((o) => o.refund)).toEqual([0, 350])
    await settle(ctx, job)
    expect(job.stage).toBe("shipped")
    expect(find("2").n.refunds[0]?.totalRefundedSet).toEqual(price("3.50"))
    expect(calls.filter((c) => c === "Refund")).toHaveLength(1)
    expect(job.refundDelivery).toBeUndefined()
  })
  it("sends a single itemized receipt only for verified shipping refunds", async () => {
    const world = fakeWorld()
    vi.stubGlobal("fetch", world.fetch)
    try {
      const { ctx, create, ship, label } = await example(["1", "2", "3"])
      await adminCall(ctx.env, "/sender", { method: "POST", body: { domain: "merchant.test" } })
      for (const domain of world.state.domains.values()) {
        domain.status = "verified"
      }
      await adminCall(ctx.env, "/sender")
      const job = await create({ ...policy, autoCap: 1000, sendRefund: true })
      expect(world.state.sent).toHaveLength(0)
      label.price = "6.25"
      ship("TRACK")
      await act(ctx, job, "dispatch")
      expect(job.refundDelivery).toBe("sent")
      expect(world.state.sent).toHaveLength(1)
      const [msg] = world.state.sent
      expect(msg?.subject).toBe("We refunded $8.75 USD for shipping")
      expect(msg?.html).toContain("$3.75")
      expect(msg?.html).toContain("$5.00")
      expect(msg?.html).toContain("Order #2")
      expect(msg?.html).toContain("Order #3")
      expect(msg?.html).toContain("https://example.com/orders/1")
      expect(msg?.html).not.toContain("#1052")
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it("requires approval of the exact quoted difference above the limit and rechecks the label", async () => {
    const { create, ship, ctx, calls, label } = await example()
    const job = await create({ ...policy, autoCap: 0 })
    ship("A")
    await act(ctx, job, "dispatch")
    expect(job.label?.status).toBe("approval")
    expect(job.orders[1]?.refund).toBe(375)
    await expect(settle(ctx, job, 374)).rejects.toThrow("approval")
    expect(calls).not.toContain("Refund")
    label.price = "6.26"
    await expect(settle(ctx, job, 375)).rejects.toThrow("label")
    expect(calls).not.toContain("Refund")
    expect(job.label?.status).toBe("review")
    await handOffLabel(ctx, job)
    expect(job.stage).toBe("shipped")
    expect(job.orders.map(shippingRefund)).toEqual([0, 0])
  })
  it("checks for new returns even on purchases receiving none of the refund", async () => {
    const { create, ship, ctx, calls, find } = await example()
    const job = await create({ ...policy, autoCap: 0 })
    ship("A")
    await act(ctx, job, "dispatch")
    find("1").n.returnStatus = "IN_PROGRESS"
    await expect(settle(ctx, job, 375)).rejects.toThrow("payment")
    expect(job.label?.status).toBe("review")
    expect(calls).not.toContain("Refund")
  })
  it("pays only the amount explicitly approved, with no second payment on replay", async () => {
    const { create, ship, ctx, calls } = await example()
    const job = await create({ ...policy, autoCap: 374 })
    ship("A")
    await act(ctx, job, "dispatch")
    await settle(ctx, job, 375)
    expect(job.stage).toBe("shipped")
    await expect(settle(ctx, job, 375)).rejects.toThrow("stage")
    expect(calls.filter((c) => c === "Refund")).toHaveLength(1)
  })
  it("checks all active parcels and never charges a shortfall", async () => {
    const { create, ship, ctx, calls } = await example()
    const job = await create(policy)
    ship("A", ["1"])
    await act(ctx, job, "dispatch")
    expect(job.label?.quote).toBeUndefined()
    ship("B", ["2"])
    await act(ctx, job, "dispatch")
    expect(job.label?.quote?.cost).toBe(1250)
    expect(job.stage).toBe("shipped")
    expect(calls).not.toContain("Refund")
  })
  it("waits for the report on an ambiguous price, checks the order and label count, then uses the exact amount", async () => {
    const { create, ship, ctx, label, calls, copy } = await example()
    copy.id = "gid://shopify/Order/1052"
    label.price = "6,25"
    const job = await create(policy)
    ship("A")
    await act(ctx, job, "dispatch")
    expect(job.label?.retryAt).toBeGreaterThan(Date.now())
    expect(job.alert).toBeUndefined()
    label.report = "6.15"
    label.reportCount = 2
    await settle(ctx, job)
    label.reportCount = 1
    label.reportOrder = "42"
    await settle(ctx, job)
    expect(calls).not.toContain("Refund")
    label.reportOrder = "1052"
    await settle(ctx, job)
    expect(job.label?.quote).toMatchObject({ cost: 615, source: "report" })
    expect(job.orders.map((o) => o.refund)).toEqual([0, 385])
    expect(job.stage).toBe("shipped")
  })
  it.each(["mismatch", "voided", "duplicate", "wrongCurrency", "invalidId"] as const)(
    "blocks %s before sending money",
    async (problem) => {
      const { create, ship, ctx, label, calls } = await example()
      label[problem] = true
      const job = await create(policy)
      ship("A")
      await expect(act(ctx, job, "dispatch")).rejects.toThrow(problem === "wrongCurrency" ? "tracking" : "label")
      expect(job.alert).toBeTruthy()
      expect(calls).not.toContain("Refund")
    }
  )
  it("requires review for an order-level report with no matched purchase event even below the limit", async () => {
    const { create, ship, ctx, label, calls, copy } = await example()
    copy.id = "gid://shopify/Order/1052"
    label.missing = true
    label.report = "6.25"
    const job = await create(policy)
    ship("A")
    await act(ctx, job, "dispatch")
    expect(job.label?.status).toBe("approval")
    expect(job.label?.quote?.unlinked).toBe(true)
    expect(calls).not.toContain("Refund")
    await settle(ctx, job, 375)
    expect(calls.filter((c) => c === "Refund")).toHaveLength(1)
  })
  it("rejects a replacement with the same amount and tracking after approval was requested", async () => {
    const { create, ship, ctx, label, calls } = await example()
    const job = await create({ ...policy, autoCap: 0 })
    ship("A")
    await act(ctx, job, "dispatch")
    label.replacement = true
    await expect(settle(ctx, job, 375)).rejects.toThrow("label")
    expect(calls).not.toContain("Refund")
  })
  it("never substitutes the estimated savings amount for a missing label", async () => {
    const { create, ship, ctx, label, calls, copy } = await example()
    copy.id = "gid://shopify/Order/1052"
    label.missing = true
    const job = await create(policy)
    ship("A")
    await act(ctx, job, "dispatch")
    if (!job.label) {
      throw new Error("no cost policy")
    }
    job.label.waitingSince = Date.now() - 86400001
    await expect(settle(ctx, job)).rejects.toThrow("label")
    expect(job.label.status).toBe("review")
    expect(calls).not.toContain("Refund")
  })
})

describe("Shipment on original purchases", () => {
  it("rejects attempts to repeat a sent email or retry after the deduplication window", async () => {
    const { ctx, create } = await example()
    const job = await create()
    job.delivery = "sent"
    await expect(act(ctx, job, "resend")).rejects.toThrow("stage")
    job.delivery = "failed"
    job.created -= 86400000
    await expect(act(ctx, job, "resend")).rejects.toThrow("stage")
  })
  it.each([
    "canceled",
    "edited",
    "refund",
    "return",
    "independent fulfillment",
    "hold removed",
    "tag removed",
    "address"
  ])("pauses packing when a purchase changes before tracking arrives (%s)", async (reason) => {
    const { ctx, create, find, calls } = await example()
    const job = await create()
    const { n, route } = find("2")
    switch (reason) {
      case "canceled":
        n.cancelledAt = n.createdAt
        break
      case "edited":
        n.edited = true
        break
      case "refund":
        n.transactions = [{ status: "SUCCESS", kind: "REFUND", processedAt: n.createdAt, amountSet: price("5") }]
        break
      case "return":
        n.returnStatus = "IN_PROGRESS"
        break
      case "independent fulfillment":
        n.fulfillments.push({
          id: "external",
          createdAt: n.createdAt,
          status: "SUCCESS",
          trackingInfo: [{ number: "external" }]
        })
        break
      case "hold removed":
        route.fulfillmentHolds = []
        break
      case "tag removed":
        n.tags = []
        break
      case "address":
        n.shippingAddress = { ...n.shippingAddress, address2: "Unit 22" }
        break
    }
    await expect(act(ctx, job, "dispatch")).rejects.toThrow("changed")
    expect(job.alert).toContain("Stop packing")
    expect(job.alert).toContain(reason === "address" ? "#2 changed (address)" : "Stop packing")
    expect(JSON.stringify(job)).not.toContain("Unit 22")
    expect(JSON.stringify(job.fieldHashes)).not.toContain(n.shippingAddress?.city)
    const version = job.version
    await expect(act(ctx, job, "dispatch")).rejects.toThrow("changed")
    expect(job.version).toBe(version)
    expect(find("1").route.status).toBe("ON_HOLD")
    expect(calls).not.toContain("Release")
    expect(calls).not.toContain("Dispatch")
  })
  it("copies selected tags before applying original markers and preserves merchant changes on undo", async () => {
    const { ctx, create, find } = await example()
    const first = find("1").n,
      second = find("2").n
    first.tags.push("VIP", "Amazon")
    second.tags.push("FBM", "vip")
    const job = await create({
      ...settings,
      tags: "packed-together",
      mergedTags: "single-parcel",
      copyTags: "all",
      hiddenTags: "amazon,fbm"
    })
    expect(job.mergedTags).toEqual(["merged-order", "single-parcel", "VIP"])
    expect(first.tags).toEqual(["VIP", "Amazon", "merged", "packed-together"])
    expect(first.note).not.toContain(job.id)
    first.tags.push("Updated")
    await act(ctx, job, "undo")
    expect(first.tags).toEqual(["VIP", "Amazon", "Updated"])
    expect(second.tags).toEqual(["FBM", "vip"])
  })
  it("undo removes confirmed additions and preserves pre-existing tags and staff changes", async () => {
    const { ctx, create, find } = await example()
    const { n } = find("1")
    n.tags.push("Express")
    const job = await create({ ...settings, tags: "mk-shipping,MERGED-ORDER,express,paired" })
    expect(n.tags).toEqual(["Express", originalTag, "paired"])
    expect(find("2").n.tags).toEqual([originalTag, "express", "paired"])
    expect((await purchase(n)).risks).toContain("is already part of a combined shipment.")
    n.tags.push("staff")
    await act(ctx, job, "undo")
    expect(n.tags).toEqual(["Express", "staff"])
    expect(find("2").n.tags).toEqual([])
    expect((await purchase(n)).risks).toEqual([])
  })
  it("leaves purchases held when a label is voided, then accepts one replacement", async () => {
    const { ctx, create, copy, ship, calls, find } = await example()
    const job = await create({ ...settings, refund: "highest" }, 500)
    copy.fulfillments.push({ id: "void", status: "CANCELLED", lines: ["1", "2"], trackingInfo: [{ number: "void" }] })
    await expect(act(ctx, job, "dispatch")).rejects.toThrow("tracking")
    expect(find("1").route.status).toBe("ON_HOLD")
    expect(calls).not.toContain("Refund")
    ship("replacement")
    await act(ctx, job, "dispatch")
    await act(ctx, job, "dispatch")
    expect(job.stage).toBe("shipped")
    expect(job.orders.map((r) => r.sent)).toEqual(["replacement", "replacement"])
    expect(calls.filter((c) => c === "Refund")).toHaveLength(1)
  })
  it("checks the label again if Shopify voids it while originals are being synchronized", async () => {
    const { ctx, create, copy, ship, calls } = await example()
    const job = await create({ ...settings, refund: "highest" }, 500)
    ship("void")
    const transition = ctx.admin
    ctx.admin = async <Data>(doc: string, opts?: Parameters<AdminQuery>[1]) => {
      const result = await transition<Data>(doc, opts)
      if (doc.includes("mutation Dispatch") && copy.fulfillments[0]) {
        copy.fulfillments[0].status = "CANCELLED"
        copy.displayFulfillmentStatus = "UNFULFILLED"
      }
      return result
    }
    await expect(act(ctx, job, "dispatch")).rejects.toThrow("tracking")
    expect(job.alert).toContain("label")
    expect(calls).not.toContain("Refund")
  })
  it("reserves once, ships one parcel, preserves notes and sends only one notification", async () => {
    const { ctx, create, db, calls, find, notifications, ship } = await example()
    const job = await create()
    expect(job.stage).toBe("packing")
    await expect(create()).rejects.toThrow(/UNIQUE|Failed query/i)
    expect(await db.select().from(mergeShipments)).toHaveLength(1)
    const stale = structuredClone(job)
    expect(job.shippingOrder).toEqual({ id: "shipping", name: "#1052" })
    await act(ctx, job, "dispatch")
    stale.version--
    expect(job.stage).toBe("packing")
    expect(find("1").route.status).toBe("ON_HOLD")
    expect(calls).not.toContain("Dispatch")
    await expect(act(ctx, stale, "undo")).rejects.toThrow("stale")
    expect(find("1").n.note).toContain("Keep this\nCombined #1 and #2")
    ship("ABC")
    await act(ctx, job, "dispatch")
    expect(job.stage).toBe("shipped")
    expect(notifications).toEqual([true, false])
    expect(calls).toEqual([
      "Hold",
      "Hold",
      "CreateShippingOrder",
      "AddTags",
      "Decorate",
      "AddTags",
      "Decorate",
      "Release",
      "Dispatch",
      "Release",
      "Dispatch"
    ])
    await expect(act(ctx, job, "undo")).rejects.toThrow("dispatched")
  })
  it("copies the purchase prices, merchandise discounts, taxes and retained shipping without a second receipt", async () => {
    const { create, originals } = await example()
    const job = await create({ ...settings, refund: "highest" }, 500)
    const tax = (value: string) => ({ title: "Sales tax", rate: 0.1, priceSet: price(value) })
    for (const [i, o] of originals.entries()) {
      const line = o.lineItems.nodes[0]
      const shipping = o.shippingLines.nodes[0]
      const row = job.orders[i]
      if (!line || !shipping || !row) {
        throw new Error("Missing fixture")
      }
      line.originalUnitPriceSet = price(i ? "60" : "40")
      line.taxLines = [tax(i ? "5.40" : "3.60")]
      o.subtotalPriceSet = price(i ? "54" : "36")
      shipping.taxLines = [tax("0.50")]
      row.refund = i ? 550 : 0
    }
    const result = shippingInput(job, originals)
    expect(result).toMatchObject({
      test: true,
      financialStatus: "PAID",
      taxesIncluded: false,
      lineItems: [
        { priceSet: price("40.00"), taxLines: [tax("3.60")] },
        { priceSet: price("60.00"), taxLines: [tax("5.40")] }
      ],
      discountCode: { itemFixedDiscountCode: { amountSet: price("10.00") } },
      shippingLines: [{ priceSet: price("5.00"), taxLines: [tax("0.50")] }]
    })
    expect(result).not.toHaveProperty("transactions")
    for (const row of job.orders) {
      row.refund = 0
    }
    expect(shippingInput(job, originals).shippingLines).toMatchObject([
      { priceSet: price("10.00"), taxLines: [tax("1.00")] }
    ])
    for (const row of job.orders) {
      row.refund = 550
    }
    expect(shippingInput(job, originals).shippingLines).toMatchObject([{ priceSet: price("0.00"), taxLines: [] }])
  })
  it("preserves tax-inclusive values and does not create a discount for full-price merchandise", async () => {
    const { create, originals } = await example()
    const job = await create()
    for (const o of originals) {
      o.taxesIncluded = true
      const ship = o.shippingLines.nodes[0]
      if (ship) {
        ship.taxLines = [{ title: "GST", rate: 0.1, priceSet: price("0.45") }]
      }
    }
    const result = shippingInput(job, originals)
    expect(result.taxesIncluded).toBe(true)
    expect(result.discountCode).toBeUndefined()
    expect(result.shippingLines[0]).toMatchObject({ priceSet: price("10.00"), taxLines: [{ priceSet: price("0.90") }] })
    for (const row of job.orders) {
      row.refund = 100
    }
    expect(() => shippingInput(job, originals)).toThrow("tax")
  })
  it("recovers a partial hold and never releases another app’s hold", async () => {
    const { ctx, create, db, find, fail } = await example()
    fail.hold = true
    const job = await create()
    expect(job.stage).toBe("repair")
    fail.hold = false
    await act(ctx, job, "retry")
    expect(job.stage).toBe("packing")
    const other = { heldByRequestingApp: false, handle: "other", id: "other" }
    find("2").route.fulfillmentHolds.push(other)
    await act(ctx, job, "undo")
    expect(job.stage).toBe("undone")
    expect(find("2").route.fulfillmentHolds).toEqual([other])
    expect(await db.select().from(mergeMembers)).toHaveLength(0)
  })
  it("recovers the same Shopify order after a lost response", async () => {
    const { ctx, create, fail, calls } = await example()
    fail.lostOrder = true
    const job = await create()
    expect(job.stage).toBe("repair")
    expect(job.creatingOrder).toBe(true)
    await act(ctx, job, "retry")
    expect(job.shippingOrder?.name).toBe("#1052")
    expect(calls.filter((c) => c === "CreateShippingOrder")).toHaveLength(1)
  })
  it("keeps holds until Shopify confirms cancellation without restock", async () => {
    const { ctx, create, fail, copy, calls } = await example()
    fail.pendingCancellation = true
    const job = await create()
    await act(ctx, job, "undo")
    expect(job.stage).toBe("undoing")
    expect(calls).not.toContain("Release")
    copy.cancelledAt = "canceled"
    await act(ctx, job, "undo")
    expect(job.stage).toBe("undone")
    expect(calls.filter((c) => c === "CancelShippingOrder")).toHaveLength(1)
  })
  it("leaves the originals held when a shipping order is edited or has no tracking", async () => {
    const { ctx, create, ship, copy, calls } = await example()
    const job = await create()
    copy.edited = true
    await expect(act(ctx, job, "dispatch")).rejects.toThrow("changed")
    copy.edited = false
    ship("")
    await expect(act(ctx, job, "dispatch")).rejects.toThrow("tracking")
    expect(calls).not.toContain("Release")
  })
  it("checks the address again before fulfillment and refuses another currency", async () => {
    const { ctx, find, create, ship } = await example()
    const job = await create()
    const n = find("1").n
    n.shippingAddress = { ...n.shippingAddress, address2: "Apt 2" }
    ship("ABC")
    await expect(act(ctx, job, "dispatch")).rejects.toThrow("repair")
    expect(job.alert).toContain("#1 changed (address)")
    n.presentmentCurrencyCode = "CAD"
    expect((await purchase(n, job.id)).risks).toContain("was paid in a different currency.")
  })
  it("reconciles a timeout after dispatch and after refund without replaying either write", async () => {
    const { ctx, create, fail, calls, find, ship, copy } = await example()
    const policy: Settings = { ...settings, refund: "highest" }
    await expect(create(policy, 0)).rejects.toThrow("approval")
    const job = await create(policy, 500)
    ship("A", ["1"])
    fail.afterShip = true
    await expect(act(ctx, job, "dispatch")).rejects.toThrow("repair")
    fail.afterShip = false
    const parcel = copy.fulfillments[0]
    if (!parcel) {
      throw new Error("Missing fulfillment")
    }
    parcel.trackingInfo = [{ number: "wrong" }]
    await expect(act(ctx, job, "dispatch")).rejects.toThrow("tracking")
    parcel.trackingInfo = [{ number: "A" }]
    await act(ctx, job, "dispatch")
    expect(job.stage).toBe("dispatching")
    expect(calls).not.toContain("Refund")
    fail.afterRefund = true
    ship("B", ["2"])
    await expect(act(ctx, job, "dispatch")).rejects.toThrow("Lost refund response")
    await settle(ctx, job)
    expect(job.stage).toBe("shipped")
    expect(calls.filter((c) => c === "Dispatch")).toHaveLength(2)
    expect(calls.filter((c) => c === "Refund")).toHaveLength(1)
    expect(find("1").n.refunds).toHaveLength(0)
    expect(job.orders.map((r) => r.refundId)).toEqual([undefined, "ref2"])
  })
  it("stops for mixed tender and a return initiated before settlement", async () => {
    const { ctx, create, fail, calls, find, ship, copy } = await example()
    const job = await create({ ...settings, refund: "highest" }, 500)
    ship("A")
    expect(copy.test).toBe(true)
    fail.splitTender = true
    await expect(act(ctx, job, "dispatch")).rejects.toThrow("refund")
    fail.splitTender = false
    find("2").n.returnStatus = "IN_PROGRESS"
    await expect(settle(ctx, job)).rejects.toThrow("refund")
    expect(calls).not.toContain("Refund")
  })
})
it("uses the merchant’s public logo and readable colors, with a neutral fallback", async () => {
  const env = await testEnv()
  const brand = (foreground: string, file = "logo.png") => ({
    data: {
      shop: {
        brand: {
          logo: { image: { url: "https://cdn.example.com/" + file } },
          colors: { primary: [{ background: "#345678", foreground }] }
        }
      }
    }
  })
  const read = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(brand("#ffffff")))
    .mockResolvedValueOnce(Response.json(brand("#345679", "changed.png")))
    .mockRejectedValueOnce(new Error("unavailable"))
    .mockResolvedValueOnce(
      Response.json({ ...brand("#ffffff"), errors: [{ message: "Online Store channel is locked." }] })
    )
  vi.stubGlobal("fetch", read)
  try {
    const original = await shopDefault(env, shop, "order-merge")
    expect(original.logo).toBe("https://cdn.example.com/logo.png")
    await saveTemplate(env, shop, "order-merge", { ...original, subject: "Orders combined" }, null)
    expect(readEmailColors(original.html)?.light).toEqual({ background: "#345678", foreground: "#ffffff" })
    await syncStoreBrand(env, shop, true)
    const limited = await emailDefaults(env, shop, "order-merge")
    expect(limited.default?.html).not.toContain("#345679")
    expect(limited.brandStatus?.colors).toContain("contrast")
    expect(limited.brandStatus?.logo).toBe("Store logo")
    const edited = await shopTemplate(env, shop, "order-merge")
    expect(edited.template).toMatchObject({ subject: "Orders combined", logo: "https://cdn.example.com/changed.png" })
    await syncStoreBrand(env, shop, true)
    const neutral = await emailDefaults(env, shop, "order-merge")
    expect(neutral.brandStatus?.logo).toContain("Brand unavailable")
    await syncStoreBrand(env, shop, true)
    const locked = await emailDefaults(env, shop, "order-merge")
    expect(locked).toEqual(neutral)
    expect(read).toHaveBeenCalledTimes(4)
    const fallback = (await shopTemplate(env, shop, "order-merge")).template
    expect(fallback.logo).toBeUndefined()
    if (!fallback) {
      throw new Error("Missing neutral template")
    }
    expect(fallback.html).not.toContain("logo.png")
    const rendered = await renderTemplate(
      fallback,
      {
        shop: { name: "Market & Co", url: "https://example.com" },
        order_numbers: "#11, #14",
        orders: [
          { name: "#11", url: "https://example.com/orders/11" },
          { name: "#14", url: "https://example.com/orders/14" }
        ],
        order_url: "https://example.com/orders/11"
      },
      "USD"
    )
    expect(rendered.html).toContain("#11, #14")
    expect(rendered.html).toContain("https://example.com/orders/11")
    expect(rendered.html).toContain("https://example.com/orders/14")
  } finally {
    vi.unstubAllGlobals()
  }
})
it("averages up to 200 recent positive shipping charges across pages and skips known merges", async () => {
  const charge = (name: string, value: string) => ({ name, id: name, currentShippingPriceSet: price(value) })
  const { create } = await example()
  const job = await create()
  const ids = job.orders.map((o) => o.id)
  const pages = [
    [
      charge("#11_#12_OM", "22"),
      charge("#12", "22"),
      ...ids.map((id) => charge(id, "33")),
      charge("#10", "0"),
      charge("#13", "4")
    ],
    [charge("#11", "22"), ...Array.from({ length: 199 }, (_, i) => charge("#other" + i, "6")), charge("#oldest", "100")]
  ]
  const read = async () => {
    const nodes = pages.shift() ?? []
    return Response.json({
      data: { orders: { nodes, pageInfo: { hasNextPage: pages.length > 0, endCursor: "next" } } }
    }).json()
  }
  expect(await shippingSample(read, "USD", [job])).toEqual({ count: 200, average: 599 })
  expect(await shippingSample(read, "USD", [])).toBeNull()
})

it("shows zero remaining only after a complete return lookup", async () => {
  const row = await purchase(order("1"))
  const lookup =
    (hasNextPage: boolean): AdminQuery =>
    async () =>
      Response.json({ data: { returnableFulfillments: { pageInfo: { hasNextPage }, nodes: [] } } }).json()
  expect((await remaining(lookup(false), row)).items[0]?.returnable).toBe(0)
  expect((await remaining(lookup(true), row)).items[0]?.returnable).toBeUndefined()
})
it("stops when a gateway reports an error without a refund object", async () => {
  const { ctx, create, find, ship, calls } = await example()
  const job = await create({ ...settings, refund: "highest" }, 500)
  ship("tracking")
  const second = find("2").n
  const transition = ctx.admin
  ctx.admin = async <Data>(query: string, options?: Parameters<AdminQuery>[1]) => {
    const response = await transition<Data>(query, options)
    if (query.includes("mutation Dispatch") && second.displayFulfillmentStatus === "FULFILLED") {
      second.transactions = [
        { kind: "REFUND", status: "ERROR", processedAt: new Date().toISOString(), amountSet: price("5") }
      ]
    }
    return response
  }
  await expect(act(ctx, job, "dispatch")).rejects.toThrow("refund")
  expect(job.alert).toContain("won’t submit another refund")
  expect(job.orders[1]?.refundBlocked).toBe(true)
  await expect(settle(ctx, job)).rejects.toThrow("refund")
  await expect(manageRefund(ctx, job, "1")).rejects.toThrow("stage")
  await manageRefund(ctx, job, "2")
  expect(job.stage).toBe("shipped")
  expect(job.orders.map(shippingRefund)).toEqual([0, 0])
  expect(job.orders[1]?.refundManaged).toBe(true)
  await expect(manageRefund(ctx, job, "2")).rejects.toThrow("stage")
  await act(ctx, job, "dispatch")
  expect(calls).not.toContain("Refund")
})
it("pins the verified warehouse and refuses a copy routed elsewhere", async () => {
  const { create, calls, copy, ctx, ship } = await example()
  await expect(create({ ...settings, verificationReference: " " })).rejects.toThrow("blocked")
  await expect(create({ ...settings, verificationLocation: "another" })).rejects.toThrow("blocked")
  expect(calls).toEqual([])
  const job = await create()
  ship("one")
  copy.fulfillmentOrders.nodes = [{ assignedLocation: { location: { id: "elsewhere" } } }]
  await expect(act(ctx, job, "dispatch")).rejects.toThrow("changed")
  expect(job.alert).toContain("warehouse")
  expect(calls).not.toContain("Release")
})
it("corrects only owned fulfillments, without another dispatch, refund or notification, and flags a void", async () => {
  const { create, copy, ship, ctx, notifications, calls, find } = await example()
  const job = await create()
  ship("original")
  await act(ctx, job, "dispatch")
  const parcel = copy.fulfillments[0]
  if (!parcel) {
    throw new Error("Missing parcel")
  }
  parcel.trackingInfo = [{ number: "corrected" }]
  await act(ctx, job, "dispatch")
  await act(ctx, job, "dispatch")
  expect(find("1").n.fulfillments[0]?.trackingInfo[0]?.number).toBe("corrected")
  expect(job.orders.map((r) => r.sent)).toEqual(["corrected", "corrected"])
  expect(calls.filter((c) => c === "CorrectTracking")).toHaveLength(2)
  expect(notifications).toEqual([true, false])
  parcel.status = "CANCELLED"
  copy.displayFulfillmentStatus = "UNFULFILLED"
  await expect(act(ctx, job, "dispatch")).rejects.toThrow("tracking")
  expect(job.alert).toContain("canceled")
  expect(calls.filter((c) => c === "Dispatch")).toHaveLength(2)
  expect(calls).not.toContain("Refund")
})
it("never overwrites a staff tracking edit on the original", async () => {
  const { create, copy, ship, ctx, calls, find } = await example()
  const job = await create()
  ship("original")
  await act(ctx, job, "dispatch")
  const parcel = copy.fulfillments[0],
    first = find("1").n.fulfillments[0]
  if (!parcel || !first) {
    throw new Error("Missing parcel")
  }
  parcel.trackingInfo = [{ number: "corrected" }]
  first.trackingInfo = [{ number: "staff" }]
  await expect(act(ctx, job, "dispatch")).rejects.toThrow("tracking")
  expect(calls).not.toContain("CorrectTracking")
})
it("replays payment, closing and fulfillment in order, keeping failed checks ahead of uncertain history", async () => {
  const a = order("1"),
    b = order("2")
  b.createdAt = "2026-12-10T01:00:00Z"
  for (const n of [a, b]) {
    n.transactions = [{ kind: "SALE", status: "SUCCESS", processedAt: n.createdAt, amountSet: price("25") }]
  }
  const simulate = async (s = settings) => (await replay([a, b], s, "UTC"))[0]?.status
  expect(await simulate()).toBe("Would merge")
  a.fulfillments.push({ status: "SUCCESS", createdAt: "2026-12-10T01:15:00Z", trackingInfo: [] })
  expect(await simulate()).toBe("Needs review")
  expect(await simulate({ ...settings, timing: "daily", hour: 2 })).toBe("Excluded")
  expect(await simulate({ ...settings, timing: "delay", minutes: 90 })).toBe("Excluded")
  b.shippingAddress = { ...b.shippingAddress, address2: "unit 3" }
  expect(await simulate()).toBe("Excluded")
  b.shippingAddress = a.shippingAddress
  b.transactions = [{ kind: "SALE", status: "SUCCESS", processedAt: "2026-12-10T01:45:00Z", amountSet: price("25") }]
  expect(await simulate()).toBe("Excluded")
})
it("honors a throttle on reads, bounds retries and never retries access errors", async () => {
  vi.useFakeTimers()
  try {
    const read = async () => Response.json({ data: { nodes: [order("1")] } }).json()
    const fetchOrder = vi
      .fn<typeof read>(read)
      .mockRejectedValueOnce(new Error("The Admin API answered 429 for test"))
      .mockRejectedValueOnce(new Error("Throttled"))
    const result = sources(fetchOrder, ["1"])
    await vi.advanceTimersByTimeAsync(3000)
    expect((await result)[0]?.name).toBe("#1")
    expect(fetchOrder).toHaveBeenCalledTimes(3)
    fetchOrder.mockClear().mockRejectedValue(new Error("Throttled"))
    const failure = sources(fetchOrder, ["1"]).catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(7000)
    expect(await failure).toEqual(new Error("Throttled"))
    expect(fetchOrder).toHaveBeenCalledTimes(4)
    fetchOrder.mockClear().mockRejectedValue(new Error("access"))
    await expect(sources(fetchOrder, ["1"])).rejects.toThrow("access")
    expect(fetchOrder).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
})
it("finds a later match across 5000 unrelated orders and fails closed on a repeated cursor", async () => {
  const reads: string[] = []
  const fetchPage: AdminQuery = async (doc, options) => {
    if (doc.includes("query ListOrders")) {
      const page = Number(options?.variables?.after ?? 0)
      const nodes = Array.from({ length: page === 20 ? 1 : 250 }, (_, i) => ({
        id: String(page * 250 + i),
        createdAt: "2026-12-10T01:45:00Z",
        customer: { id: page === 20 ? "0" : String(page * 250 + i) }
      }))
      return Response.json({
        data: { orders: { nodes, pageInfo: { hasNextPage: page < 20, endCursor: String(page + 1) } } }
      }).json()
    }
    const ids = options?.variables?.ids
    if (!Array.isArray(ids)) {
      throw new Error("Missing IDs")
    }
    reads.push(...ids)
    return Response.json({ data: { nodes: ids.map(order) } }).json()
  }
  const page = await collect(fetchPage, "status:open", true)
  expect(page.partial).toBe(false)
  expect(reads).toEqual(["0", "5000"])
  const broken: AdminQuery = async () =>
    Response.json({
      data: { orders: { nodes: [{ id: "same" }], pageInfo: { hasNextPage: true, endCursor: "loop" } } }
    }).json()
  expect((await orderIndex(broken, "status:open")).partial).toBe(true)
})
it("checks multiple active shops in groups of at most three, once per shop", async () => {
  const shops = Array.from({ length: 8 }, (_, i) => "shop-" + i + ".myshopify.com")
  const env = await testEnv(shops)
  const db = database(env)
  for (const shop of shops) {
    await db
      .insert(mergePolicies)
      .values({ shop, revision: 1, active: 1, settings: defaults, reviewed: false, dismissed: [], queue: {} })
  }
  const started: string[] = []
  let active = 0,
    peak = 0
  await mergeTick(env, Date.now(), async (shop, work) => {
    started.push(shop)
    peak = Math.max(++active, peak)
    await work()
    active--
  })
  expect(peak).toBe(3)
  expect(started.sort()).toEqual(shops)
})
it("cannot claim a pair twice when two confirmations overlap", async () => {
  const { create, calls, db } = await example()
  const results = await Promise.allSettled([create(), create()])
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
  expect(await db.select().from(mergeMembers)).toHaveLength(2)
  expect(calls.filter((op) => op === "CreateShippingOrder")).toHaveLength(1)
})
it.each(["daily", "delay"] as const)(
  "runs %s once across concurrent ticks and respects the first arrival",
  async (timing) => {
    const { call, env, originals, calls } = await store()
    try {
      const start = Math.ceil(Date.now() / 3600000) * 3600000 + 1000
      const time = timing === "delay" ? start + 15 * 60000 : start + 3600000
      const s = { ...settings, timing, hour: new Date(time).getUTCHours(), minutes: 15 }
      const day = new Date().toISOString().slice(0, 10)
      expect((await call({ action: "settings", revision: 1, settings: s })).ok).toBe(true)
      const preview = await (await call({ action: "preview", revision: 2, start: day, end: day })).json()
      expect((await call({ action: "activate", revision: 2, preview: preview.preview })).ok).toBe(true)
      const [first, second] = originals
      if (!first || !second) {
        throw new Error("Missing orders")
      }
      first.createdAt = new Date(start).toISOString()
      await mergeTick(env, start)
      second.createdAt = new Date(start + 60000).toISOString()
      await mergeTick(env, start + 60000)
      expect(calls).toEqual([])
      await Promise.all([mergeTick(env, time), mergeTick(env, time)])
      await mergeTick(env, time + 60000)
      expect(calls.filter((op) => op === "CreateShippingOrder")).toHaveLength(1)
    } finally {
      vi.unstubAllGlobals()
    }
  }
)
it("defers an automatic candidate when another order joins during the scan", async () => {
  const { call, env, originals, calls } = await store(true)
  try {
    const day = new Date().toISOString().slice(0, 10)
    await call({ action: "settings", settings, revision: 1 })
    const preview = await (await call({ action: "preview", revision: 2, start: day, end: day })).json()
    expect((await call({ action: "activate", revision: 2, preview: preview.preview })).ok).toBe(true)
    const time = Date.now() + 1000
    for (const o of originals.slice(0, 2)) {
      o.createdAt = new Date(time).toISOString()
    }
    await mergeTick(env, time + 60000)
    expect(calls).toEqual([])
    expect(originals[2]?.createdAt).toBe(originals[0]?.createdAt)
    await mergeTick(env, time + 120000)
    expect(calls.filter((op) => op === "Hold")).toHaveLength(3)
    expect(calls.filter((op) => op === "CreateShippingOrder")).toHaveLength(1)
    expect(await (await call()).json()).toMatchObject({ shipments: [{ stage: "packing" }] })
  } finally {
    vi.unstubAllGlobals()
  }
})
async function store(addDuringScan = false) {
  const ids = ["1", "2", "3"].map((id) => "gid://shopify/Order/" + id)
  const { ctx, respond, originals, calls, ship, copy } = await example(ids)
  copy.id = "gid://shopify/Order/1052"
  let owner = true
  const scopes = ["write_orders", "read_customers", "read_locations", "write_merchant_managed_fulfillment_orders"]
  const handle: typeof fetch = async (input, init) => {
    if (String(input).endsWith("/oauth/access_token")) {
      return Response.json({
        access_token: "staff",
        associated_user_scope: scopes.join(","),
        associated_user: { account_owner: owner }
      })
    }
    const payload: { query: string; variables: Parameters<typeof respond>[1] & { q: string } } = await new Response(
      init?.body
    ).json()
    const { query, variables } = payload
    if (query.includes("query MergeShop")) {
      return Response.json({
        data: {
          shop: { ianaTimezone: "UTC", currencyCode: "USD" },
          currentAppInstallation: {
            accessScopes: scopes.map((h) => ({ handle: h })),
            app: { appStoreAppUrl: "https://apps.shopify.com/example" }
          }
        }
      })
    }
    if (query.includes("query ListOrders")) {
      if (addDuringScan && variables.q.includes("customer_id:") && originals[0] && originals[2]) {
        originals[2].createdAt = originals[0].createdAt
      }
      const point = variables.q.split("'")[1]
      const orders = point ? originals.filter((o) => Date.parse(o.createdAt) > Date.parse(point)) : originals
      return Response.json({
        data: {
          orders: {
            nodes: orders.map((o) => ({ id: o.id, createdAt: o.createdAt, customer: o.customer })),
            pageInfo: { hasNextPage: false, endCursor: null }
          }
        }
      })
    }
    if (query.includes("query MergeWarehouses")) {
      return Response.json({
        data: {
          locations: {
            nodes: [
              {
                id: "warehouse",
                name: "Warehouse",
                isActive: true,
                fulfillsOnlineOrders: true,
                fulfillmentService: null
              }
            ],
            pageInfo: { hasNextPage: false }
          }
        }
      })
    }
    return Response.json({ data: respond(query, variables) })
  }
  vi.stubGlobal("fetch", handle)
  const call = (body?: Record<string, unknown>) =>
    orderMergeRoute(
      new Request("https://worker.test/api/order-merge", body ? { method: "POST", body: JSON.stringify(body) } : {}),
      ctx.env,
      { shop, idToken: "staff" }
    )
  return {
    ids,
    copy,
    call,
    ship,
    calls,
    originals,
    env: ctx.env,
    staff: () => {
      owner = false
    }
  }
}
it("allows an explicit pair, rejects a stale group and prevents a staff settings change", async () => {
  const { call, ids, originals, calls, staff } = await store()
  try {
    for (const o of originals) {
      o.sourceName = "amazon"
      o.tags.push("FBM")
    }
    const pair = ids.slice(0, 2)
    const selected = await call({ action: "lookup", ids: pair })
    expect(await selected.json()).toMatchObject(pair.map((id) => ({ id, risks: [] })))
    expect(calls).toEqual([])
    const save = { action: "settings", revision: 1, settings }
    expect((await call(save)).status).toBe(200)
    const state = await (await call()).json()
    expect(state.reviewUrl).toBe("https://apps.shopify.com/example#modal-show=WriteReviewModal")
    const create = {
      action: "create",
      ids: ids.slice(0, 2),
      reviewedAt: state.now,
      confirm: true,
      updated: originals.slice(0, 2).map((o) => o.updatedAt),
      refund: 0,
      revision: 2
    }
    expect(await (await call(create)).json()).toEqual({ error: "membership" })
    expect(calls).toEqual([])
    const manual = await call({ ...create, manual: true })
    expect(await manual.json()).toMatchObject({ stage: "packing" })
    expect((await (await call()).json()).reviewed).toBe(false)
    expect((await call({ action: "reviewed" })).ok).toBe(true)
    expect((await (await call()).json()).reviewed).toBe(true)
    expect(calls).toEqual(["Hold", "Hold", "CreateShippingOrder", "AddTags", "Decorate", "AddTags", "Decorate"])
    staff()
    const [shipment] = (await (await call()).json()).shipments
    expect(
      (
        await call({
          action: "manageRefund",
          id: shipment.id,
          version: shipment.version,
          order: pair[1],
          confirm: true
        })
      ).status
    ).toBe(403)
    expect((await call({ ...save, revision: 2 })).status).toBe(403)
  } finally {
    vi.unstubAllGlobals()
  }
})
it("keeps preview read-only, limits history and only merges new orders after activation and syncs after pausing", async () => {
  const { call, originals, calls, env, ship, copy } = await store()
  try {
    expect((await call({ action: "settings", revision: 1, settings })).ok).toBe(true)
    const day = (days: number) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)
    const preview = { action: "preview", revision: 2, start: day(90), end: day(1) }
    expect(await (await call(preview)).json()).toEqual({ error: "history" })
    const simulation = await (await call({ ...preview, start: day(30) })).json()
    expect(calls).toHaveLength(0)
    expect((await call({ action: "activate", revision: 2, preview: "wrong" })).ok).toBe(false)
    expect((await call({ action: "activate", revision: 2, preview: simulation.preview })).ok).toBe(true)
    await mergeTick(env, Date.now())
    expect(calls).toHaveLength(0)
    for (const o of originals.slice(0, 2)) {
      o.createdAt = new Date(Date.now() + 1000).toISOString()
    }
    await mergeTick(env, Date.now() + 60000)
    await mergeTick(env, Date.now() + 120000)
    expect(calls).toEqual(["Hold", "Hold", "CreateShippingOrder", "AddTags", "Decorate", "AddTags", "Decorate"])
    expect((await call({ action: "pause", revision: 3 })).ok).toBe(true)
    expect(await (await call()).json()).toMatchObject({ active: 0, shipments: [{ stage: "packing", automatic: true }] })
    ship(
      "XYZ",
      originals.slice(0, 2).map((o) => o.id)
    )
    await mergeTick(env, Date.now() + 180000)
    expect(await (await call()).json()).toMatchObject({ shipments: [{ stage: "shipped" }] })
    const parcel = copy.fulfillments[0]
    if (!parcel) {
      throw new Error("Missing parcel")
    }
    parcel.trackingInfo = [{ number: "Changed" }]
    await fulfillmentChanged(env, shop, "other")
    expect(calls).not.toContain("CorrectTracking")
    await fulfillmentChanged(env, shop, copy.id)
    await fulfillmentChanged(env, shop, copy.id)
    expect(calls.filter((op) => op === "CorrectTracking")).toHaveLength(2)
    parcel.status = "CANCELLED"
    const beforeVoid = [...calls]
    const messages = [1052, "1052", 1052].map((order_id, i) => ({
      handle: "receipt-" + i,
      body: eventMessage(i === 2 ? "fulfillments/create" : "fulfillments/update", { order_id })
    }))
    const removed: string[] = []
    const queue = {
      async receive() {
        return messages.splice(0)
      },
      async remove(handle: string) {
        removed.push(handle)
      }
    }
    expect(await readQueue(queue, (body) => receiveEvent(env, body))).toBe(3)
    expect(removed).toHaveLength(3)
    expect(calls).toEqual(beforeVoid)
    expect(await (await call()).json()).toMatchObject({ shipments: [{ alert: expect.stringContaining("canceled") }] })
  } finally {
    vi.unstubAllGlobals()
  }
})

it("detects a dropped post-sync void without replaying writes or changing the history of healthy shipments", async () => {
  const { call, ids, env, originals, ship, copy, calls } = await store()
  try {
    await call({ action: "settings", revision: 1, settings })
    const state = await (await call()).json()
    const pair = ids.slice(0, 2)
    const response = await call({
      action: "create",
      manual: true,
      ids: pair,
      reviewedAt: state.now,
      confirm: true,
      updated: originals.slice(0, 2).map((o) => o.updatedAt),
      refund: 0,
      revision: 2
    })
    expect(await response.json()).toMatchObject({ stage: "packing" })
    ship("ABC", pair)
    await mergeTick(env, Date.now())
    const current = async () => (await (await call()).json()).shipments[0]
    const shipped = await current()
    expect(shipped.stage).toBe("shipped")
    const writes = [...calls]
    const minute = 60000
    await mergeTick(env, shipped.updated + 14 * minute)
    expect((await current()).trackingCheckedAt).toBeUndefined()
    await mergeTick(env, shipped.updated + 15 * minute)
    expect(await current()).toEqual({ ...shipped, trackingCheckedAt: shipped.updated + 15 * minute })
    const parcel = copy.fulfillments[0]
    if (!parcel) {
      throw new Error("Missing parcel")
    }
    parcel.status = "CANCELLED"
    await mergeTick(env, shipped.updated + 29 * minute)
    expect((await current()).alert).toBeUndefined()
    await mergeTick(env, shipped.updated + 30 * minute)
    const warned = await current()
    expect(warned.alert).toContain("canceled")
    await mergeTick(env, shipped.updated + 60 * minute)
    await fulfillmentChanged(env, shop, copy.id)
    expect(await current()).toEqual(warned)
    expect(calls).toEqual(writes)
  } finally {
    vi.unstubAllGlobals()
  }
})

it("keeps the operations address out of staff responses and shipment snapshots and requires a verified sender", async () => {
  const { call, ids, staff, originals } = await store()
  try {
    const email = "ops@example.com"
    const save = { action: "settings", revision: 1, settings: { ...settings, staff: { ...defaults.staff, email } } }
    const enabled = await call({
      ...save,
      settings: { ...settings, staff: { ...defaults.staff, email, successes: true, since: 123 } }
    })
    expect(await enabled.json()).toEqual({ error: "sender" })
    expect((await call(save)).status).toBe(200)
    const state = await (await call()).json()
    expect(state.settings.staff.email).toBe(email)
    staff()
    expect(await (await call()).text()).not.toContain(email)
    const response = await call({
      action: "create",
      ids: ids.slice(0, 2),
      reviewedAt: state.now,
      manual: true,
      confirm: true,
      updated: originals.slice(0, 2).map((o) => o.updatedAt),
      refund: 0,
      revision: 2
    })
    expect(response.status).toBe(200)
    expect(await response.text()).not.toContain(email)
  } finally {
    vi.unstubAllGlobals()
  }
})
