import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Vacation } from "../../shared/vacation"
import { awayWhenPlaced } from "../src/vacation"
import { adminCall, defaultSender, eventCall, type FakeOrder, fakeWorld, testEnv } from "./fakes"

const vacation: Vacation = {
  version: 1,
  startsOn: "2026-12-24",
  endsOn: "2027-01-04",
  shipsOn: "2027-01-06",
  timeZone: "America/Los_Angeles",
  orders: "keep",
  notice: { daysBefore: 7, message: "", link: "" },
  email: true
}
const timeZone = "America/Los_Angeles"

describe("awayWhenPlaced", () => {
  it("goes by the day the order was placed, in the store's time zone", () => {
    // 11:30 pm on Dec 23 in Los Angeles is already Dec 24 in UTC.
    expect(awayWhenPlaced(vacation, "2026-12-24T07:30:00Z", timeZone)).toBe(false)
    expect(awayWhenPlaced(vacation, "2026-12-24T08:30:00Z", timeZone)).toBe(true)
    expect(awayWhenPlaced(vacation, "2027-01-05T07:59:00Z", timeZone)).toBe(true)
    expect(awayWhenPlaced(vacation, "2027-01-05T08:00:00Z", timeZone)).toBe(false)
  })

  it("is false when the store turned the email off", () => {
    expect(awayWhenPlaced({ ...vacation, email: false }, "2026-12-28T18:15:00Z", timeZone)).toBe(false)
  })
})

describe("sending the vacation email", () => {
  const orderId = "gid://shopify/Order/1001"
  const order: FakeOrder = {
    id: orderId,
    name: "#1001",
    createdAt: "2026-12-28T18:15:00Z",
    email: "customer@example.com",
    statusPageUrl: "https://fencing.test/orders/1001/status",
    requiresShipping: true,
    subtotalLineItemsQuantity: 3,
    billingAddress: { firstName: "Sam" },
    shippingAddress: null,
    totalPriceSet: { presentmentMoney: { amount: "214.00", currencyCode: "CAD" } }
  }

  let env: Awaited<ReturnType<typeof testEnv>>
  let world: ReturnType<typeof fakeWorld>

  async function verifiedDomain() {
    await adminCall(env, "/sender", { method: "POST", body: { domain: "fencing.test" } })
    for (const domain of world.state.domains.values()) {
      domain.status = "verified"
    }
    await adminCall(env, "/sender")
  }

  const placed = (changes: Partial<FakeOrder> = {}) => world.state.orders.set(orderId, { ...order, ...changes })
  const orderEvent = () => eventCall(env, "orders/create", { admin_graphql_api_id: orderId })

  beforeEach(async () => {
    env = await testEnv()
    world = fakeWorld()
    vi.stubGlobal("fetch", world.fetch)
    world.state.vacation = vacation
    placed()
    await verifiedDomain()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("emails an order placed while the store is away, from the store, in the order's currency", async () => {
    const saved = await adminCall(env, "/templates/vacation", {
      method: "PUT",
      body: {
        subject: "{{ order.name }} ships {{ vacation.ships_on }}",
        html: '<p>{{ customer.first_name }} {{ order.item_count }} {{ order.total_price | money }} <a href="{{ order.order_status_url }}">Status</a></p>',
        updatedAt: null
      }
    })
    expect(saved.status).toBe(200)
    await orderEvent()
    expect(world.state.sent).toEqual([
      {
        from: '"Fencing Test" <alerts@fencing.test>',
        to: ["customer@example.com"],
        reply_to: "help@fencing.test",
        subject: "#1001 ships 2027-01-06",
        html: '<p>Sam 3 CA$214.00 <a href="https://fencing.test/orders/1001/status">Status</a></p>'
      }
    ])
  })

  it("emails an order once, however often its event comes", async () => {
    await orderEvent()
    await orderEvent()
    await adminCall(env, "/templates/vacation", {
      method: "PUT",
      body: { subject: "Changed", html: '<a href="{{ order.order_status_url }}">Status</a>', updatedAt: null }
    })
    await expect(orderEvent()).resolves.toBeUndefined()
    expect(world.state.sent).toHaveLength(1)
  })

  it("reads nothing of the customer for an order placed while the store isn't away", async () => {
    placed({ createdAt: "2027-01-05T18:00:00Z" })
    await orderEvent()
    world.state.vacation = { ...vacation, email: false }
    placed()
    await orderEvent()
    world.state.vacation = null
    await orderEvent()
    expect(world.state.sent).toEqual([])
    expect(world.state.orderReads).toBe(0)
  })

  it("sends nothing for an order without an email address or with nothing to ship", async () => {
    placed({ email: null })
    await orderEvent()
    placed({ requiresShipping: false })
    await orderEvent()
    expect(world.state.sent).toEqual([])
  })

  it("comes from the app's address until the store's domain is verified", async () => {
    for (const domain of world.state.domains.values()) {
      domain.status = "pending"
    }
    await adminCall(env, "/sender")
    await orderEvent()
    expect(world.state.sent).toEqual([expect.objectContaining({ from: `"Fencing Test" <${defaultSender}>` })])
  })

  it("drops an address Resend refuses, and tries again when Resend is down", async () => {
    placed({ email: "bounce@example.com" })
    await expect(orderEvent()).resolves.toBeUndefined()
    placed()
    world.state.resendStatus = 503
    await expect(orderEvent()).rejects.toThrow("The orders/create event for")
    world.state.resendStatus = null
    await orderEvent()
    expect(world.state.sent).toHaveLength(1)
  })
})
