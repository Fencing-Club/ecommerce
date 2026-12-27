import { describe, expect, it } from "vitest"
import {
  defaults,
  groups,
  suggestions,
  reasons,
  refundPlan,
  scheduleTime,
  validSettings,
  tagsForShipping,
  type Purchase
} from "../shared/orderMerge"
import { purchase } from "../worker/src/orderMerge/shopifyOrders"
const a: Purchase = {
  id: "1",
  name: "#1",
  created: 100,
  updated: "1",
  account: "account",
  recipient: "A Smith",
  address: "10 Main, Apt 2",
  country: "US",
  location: "x",
  locationName: "Warehouse",
  service: "Ground",
  serviceCode: "G",
  currency: "USD",
  tags: [],
  customerTags: [],
  items: [],
  paid: 4500,
  refunded: 0,
  shipping: 500,
  subtotal: 4000,
  risks: [],
  shippedAt: 0,
  emailKey: "",
  note: ""
}
const b = { ...a, name: "#2", id: "2", created: 101, shipping: 800, subtotal: 6000 }
describe("Order Merge", () => {
  it("requires a real account and a complete matching unit even when discovery returns a pair", () => {
    const rows = [a, { ...b, address: "10 Main, Apt 3" }]
    expect(groups(rows, true)).toHaveLength(1)
    expect(groups(rows)).toHaveLength(0)
    expect(reasons(rows, defaults, 110, "UTC")).toHaveLength(1)
    expect(reasons([a, a], defaults, 110, "UTC")).toContain("Choose 2 to 20 different orders.")
  })
  it("blocks fulfilled unpaid local delivery independently", async () => {
    const money = { shopMoney: { amount: "0", currencyCode: "USD" } }
    const order = await purchase({
      id: "a",
      name: "#1",
      test: false,
      closed: false,
      cancelledAt: null,
      createdAt: "2026-01-01",
      updatedAt: "",
      sourceName: "web",
      presentmentCurrencyCode: "USD",
      displayFinancialStatus: "PENDING",
      displayFulfillmentStatus: "FULFILLED",
      returnStatus: "NO_RETURN",
      tags: [],
      note: null,
      customer: null,
      email: null,
      statusPageUrl: null,
      shippingAddress: null,
      totalOutstandingSet: money,
      netPaymentSet: money,
      subtotalPriceSet: money,
      totalRefundedSet: money,
      taxesIncluded: false,
      edited: false,
      risk: { recommendation: "ACCEPT" },
      originalTotalDutiesSet: null,
      refunds: [],
      shippingLines: { nodes: [] },
      lineItems: { nodes: [] },
      fulfillments: [],
      fulfillmentOrders: {
        nodes: [
          {
            id: "fo",
            status: "CLOSED",
            requestStatus: "UNSUBMITTED",
            deliveryMethod: { methodType: "LOCAL" },
            assignedLocation: { location: null },
            fulfillmentHolds: [],
            lineItems: { nodes: [] }
          }
        ]
      }
    })
    expect(order.risks).toEqual(
      expect.arrayContaining([
        "is not fully paid.",
        "has fulfillment activity.",
        expect.stringContaining("Local delivery")
      ])
    )
  })
  it("keeps an old fulfilled unpaid delivery out of a new eligible pair", () => {
    const past = { ...a, id: "3", risks: ["has fulfillment activity.", "is not fully paid."] }
    expect(suggestions([past, a, b], defaults, 120, "UTC")).toEqual([[a, b], [past]])
  })
  it("never creates extra shipping charges and assigns ties to the earliest source", () => {
    expect(refundPlan([b, a], defaults)).toEqual([0, 0])
    expect(refundPlan([b, a], { ...defaults, refund: "highest" })).toEqual([0, 500])
    expect(refundPlan([a, { ...b, shipping: 500 }], { ...defaults, refund: "highest" })).toEqual([0, 500])
    const byLabel = { ...defaults, refund: "label", handlingFee: 100, labelCost: 555 } as const
    expect(refundPlan([a, b], byLabel)).toEqual([0, 0])
    expect(refundPlan([a, b], byLabel, 900)).toEqual([300, 0])
    expect(refundPlan([b, a], byLabel, 600)).toEqual([100, 500])
    expect(refundPlan([a, b], byLabel, 2000)).toEqual([0, 0])
  })
  it("accepts only the three supported refund policies", () => {
    for (const refund of ["keep", "highest", "label"]) {
      expect(validSettings({ ...defaults, refund })).toBe(true)
    }
    for (const refund of ["oldest", "newest", "lowest", "rate", "threshold"]) {
      expect(validSettings({ ...defaults, refund })).toBe(false)
    }
  })
  it("keeps the original deadline and separates eligibility from scheduling", () => {
    const at = 86400101
    expect(reasons([a, b], defaults, at, "UTC")).toEqual([])
    expect(reasons([a, b], { ...defaults, age: 24 }, at, "UTC")).toEqual(["#1 exceeds the age limit."])
    expect(scheduleTime({ ...defaults, timing: "delay" }, 0, 780000, "UTC")).toBe(900000)
    expect(scheduleTime({ ...defaults, timing: "daily" }, 0, 0, "UTC")).toBeNull()
  })
  it("rejects empty rules and honors global exclusions", () => {
    expect(validSettings(defaults)).toBe(true)
    expect(validSettings({ ...defaults, rules: [{ match: "any", conditions: [] }] })).toBe(false)
    expect(reasons([{ ...a, tags: ["no-merge"] }, b], { ...defaults, exclude: "No-Merge" }, 110, "UTC")).toEqual([
      "#1 has an excluded tag."
    ])
  })
})
it("keeps discovery matches separate from eligible shipments", () => {
  const first = { ...a, address: "1 Main Street, Apt 3", tags: ["team-blue"] }
  const second = { ...b, address: first.address }
  const other = { ...first, id: "3", name: "#3", recipient: "Other", account: "other", address: "1 Main St, Apt 3" }
  const orders = [first, second, other]
  expect(suggestions(orders, defaults, 120, "UTC")).toEqual([[first, second]])
  for (const settings of [
    { ...defaults, addressComparison: "standard" as const },
    { ...defaults, matchTags: true, prefix: "team-" }
  ]) {
    const rows = suggestions(orders, settings, 120, "UTC")
    expect(rows).toHaveLength(2)
    expect(rows.filter((row) => !reasons(row, settings, 120, "UTC").length)).toEqual([[first, second]])
  }
  expect(validSettings({ ...defaults, matchTags: true, prefix: " " })).toBe(false)
})
describe("Order tags", () => {
  const orders = [
    { ...b, tags: ["VIP", "FBM", "packed"] },
    { ...a, tags: ["AMAZON", "VIP", "mk-shipping", "merged"] }
  ]
  it("copies only pre-existing tags, respecting chronology and exclusions", () => {
    expect(tagsForShipping(defaults, orders)).toEqual(["merged-order"])
    const policy = { ...defaults, hiddenTags: "fbm, Amazon", tags: "original", mergedTags: "Packed, PACKED" }
    expect(tagsForShipping({ ...policy, copyTags: "all" }, orders)).toEqual(["merged-order", "Packed", "VIP"])
    expect(tagsForShipping({ ...defaults, copyTags: "oldest" }, orders)).toEqual(["merged-order", "AMAZON", "VIP"])
    expect(tagsForShipping({ ...defaults, copyTags: "newest" }, orders)).toEqual([
      "merged-order",
      "VIP",
      "FBM",
      "packed"
    ])
  })
  it("rejects reserved and oversized tags at the settings boundary", () => {
    for (const key of ["tags", "mergedTags", "hiddenTags"]) {
      for (const value of [" MeRgEd ", "VIP, merged-ORDER", "mk-shipping", "mk-combined-original", "a".repeat(56)]) {
        expect(validSettings({ ...defaults, [key]: value })).toBe(false)
      }
      expect(validSettings({ ...defaults, [key]: "a".repeat(55) })).toBe(true)
    }
  })
  it("checks tag capacity on both sides before creating anything", () => {
    const tags = Array.from({ length: 250 }, (_, i) => "tag-" + i)
    const issues = reasons([{ ...a, tags }, b], { ...defaults, copyTags: "all" }, 110, "UTC")
    expect(issues).toHaveLength(2)
    expect(issues.join(" ")).toMatch(/merged order.*250 tags.*#1.*250 tags/)
  })
})
