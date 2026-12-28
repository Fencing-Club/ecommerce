import { describe, it, expect } from "vitest"
import { inventoryLevels } from "../../shared/restockInventory"
import { defaultRestockSettings, roundLimit, marketStock } from "../../shared/restockSettings"
import { matches, total, dateKey } from "../src/restock/attribution"
import { parseCsv } from "../src/restock/Import"
import { roundProgress, type Desk } from "../src/restock/model"

const money = (amount: string) => ({ shopMoney: { amount, currencyCode: "USD" } })
const entry = {
  id: 1,
  email: "shopper@example.com",
  variantId: "v1",
  productId: "p1",
  requestedAt: "2026-11-01T00:00:00Z",
  country: "US",
  source: null,
  reviewed: false,
  status: "sent",
  sentAt: "2026-11-02T00:00:00Z",
  attemptedAt: null,
  failure: null
} as const
const event = {
  id: entry.id,
  signup: entry.requestedAt,
  submitted: entry.sentAt,
  delivered: "2026-11-03T00:00:00Z",
  bounced: null,
  reason: null
}
const desk: Desk = {
  entries: [entry],
  activity: {
    sender: "",
    verified: true,
    tracking: true,
    configured: true,
    evidence: [{ ...event, delivered: entry.sentAt }, event],
    rounds: []
  },
  shop: { currencyCode: "USD", ianaTimezone: "UTC", name: "Shop" },
  settings: defaultRestockSettings,
  form: true,
  theme: null,
  sample: undefined,
  lists: [],
  now: Date.parse("2026-11-11T00:00:00Z")
}
const pageInfo = { hasNextPage: false }
const line = {
  id: "one",
  variant: { id: "v1" },
  quantity: 3,
  currentQuantity: 2,
  priceAfterAllDiscountsBeforeTaxesSet: money("24.50")
}
const order = {
  id: "first",
  name: "#1001",
  email: " Shopper@example.com ",
  displayFinancialStatus: "PARTIALLY_REFUNDED",
  test: false,
  cancelledAt: null,
  createdAt: "2026-11-10T00:00:00Z",
  lineItems: { pageInfo, nodes: [line, { ...line, id: "two", variant: { id: "v2" } }] },
  refunds: [
    {
      id: "refund",
      createdAt: "2026-11-11T00:00:00Z",
      refundLineItems: { pageInfo, nodes: [{ lineItem: { id: line.id }, subtotalSet: money("12.25") }] }
    }
  ]
}
describe("round progress", () => {
  const round: Desk["activity"]["rounds"][number] = {
    variantId: "v1",
    run: "run",
    market: "US",
    stock: 2,
    started: entry.sentAt,
    updated: event.delivered,
    status: "uncertain",
    approved: [1, 2, 3, 4],
    submitted: 0,
    groups: []
  }
  it("distinguishes an outstanding attempt from confirmed receipts and untouched requests", () => {
    const pending = { ...entry, id: 2, status: "sending", sentAt: null } as const
    const result = roundProgress(round, [
      { ...entry, evidence: event },
      pending,
      { ...entry, id: 3, evidence: { ...event, id: 3, bounced: event.delivered } },
      { ...entry, id: 4, status: "waiting", sentAt: null },
      { ...pending, id: 5 }
    ])
    expect(result).toEqual({ submitted: 2, delivered: 1, bounced: 1, accepted: 0, remaining: 2, pending: [pending] })
  })
  it("does not count an earlier alert or an attempt from a later group", () => {
    const result = roundProgress({ ...round, approved: Array.from({ length: 52 }, (_, i) => i + 1), submitted: 1 }, [
      { ...entry, evidence: { ...event, submitted: entry.requestedAt } },
      { ...entry, id: 52, status: "sending", sentAt: null }
    ])
    expect(result).toEqual({ submitted: 1, delivered: 0, bounced: 0, accepted: 1, remaining: 51, pending: [] })
  })
})
describe("sales after alerts", () => {
  it("credits the latest delivered alert and only the matching line's current units and net price", () => {
    const rows = matches([order, order], desk)
    expect(rows).toHaveLength(1)
    expect(rows[0].delivered).toBe(event.delivered)
    expect(total(rows)).toEqual({ orders: 1, units: 2, net: 24.5, refund: 12.25 })
  })
  it("groups repeated lines of the same variant within the order", () => {
    const rows = matches([{ ...order, lineItems: { pageInfo, nodes: [line, { ...line, id: "extra" }] } }], desk)
    expect(rows).toHaveLength(1)
    expect(total(rows)).toEqual({ orders: 1, units: 4, net: 49, refund: 12.25 })
  })
  it.each([
    { email: "other@example.com" },
    { test: true },
    { cancelledAt: order.createdAt },
    { displayFinancialStatus: "PENDING" },
    { createdAt: "2026-11-01T12:00:00Z" },
    { createdAt: "2026-11-10T00:00:01Z" }
  ])("excludes unrelated orders %o", (change) => {
    expect(matches([{ ...order, ...change }], desk)).toEqual([])
  })
  it("excludes bounces and unconfirmed delivery", () => {
    expect(
      matches([order], {
        ...desk,
        activity: {
          ...desk.activity,
          evidence: [
            { ...event, bounced: entry.sentAt },
            { ...event, delivered: null }
          ]
        }
      })
    ).toEqual([])
  })
  it("uses the store's calendar date", () => {
    expect(dateKey(Date.parse(order.createdAt), "America/Los_Angeles")).toBe("2026-11-09")
  })
})
describe("waitlists", () => {
  it.each([
    [25, 37],
    [50, 75],
    [100, 150]
  ])("paces a long waitlist at %i units", (stock, count) => expect(roundLimit(stock, 2, 1.5, 400)).toBe(count))
  it("holds untracked and unmapped stock", () => {
    expect(roundLimit(null, 1, null, 400)).toBe(0)
    expect(marketStock(45, [], "Portland")).toBeNull()
  })
  it("parses quoted CSV cells and refuses an unfinished row", () => {
    expect(parseCsv('email,sku\r\na@example.com,"1, ""blue"""')).toEqual([
      ["email", "sku"],
      ["a@example.com", '1, "blue"']
    ])
    expect(() => parseCsv('email,sku\na@example.com,"1')).toThrow("Invalid CSV")
  })
})

describe("production inventory and signup checks", () => {
  it("follows a renamed location by ID and holds ambiguous data", async () => {
    const level = {
      location: { id: "gid://shopify/Location/1", name: "Warehouse", fulfillsOnlineOrders: true },
      quantities: [{ quantity: 37 }]
    }
    const levels = await inventoryLevels(
      async (doc, options) => {
        expect(doc).toContain("RestockLevels")
        expect(options?.variables).toEqual({ id: "id", after: "cursor" })
        return Response.json({
          data: { inventoryItem: { inventoryLevels: { nodes: [level], pageInfo: { hasNextPage: false } } } }
        }).json()
      },
      { tracked: true, id: "id", inventoryLevels: { nodes: [], pageInfo: { hasNextPage: true, endCursor: "cursor" } } }
    )
    expect(marketStock(100, levels, level.location.id)).toBe(37)
    expect(marketStock(100, [{ ...level, location: { ...level.location, name: "Renamed" } }], level.location.id)).toBe(
      37
    )
    expect(marketStock(100, [...levels, level], level.location.id)).toBeNull()
  })
})
