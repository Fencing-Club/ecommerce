import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Vacation, VacationEmailPage } from "../../shared/vacation"
import { awayWhenPlaced } from "../src/vacation"
import { adminCall, defaultSender, eventCall, type FakeOrder, fakeWorld, otherShop, shop, testEnv } from "./fakes"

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

describe("the vacation emails sent", () => {
  const minute = 60 * 1000
  const order = (number: number, changes: Partial<FakeOrder> = {}): FakeOrder => ({
    id: `gid://shopify/Order/${number}`,
    name: `#${number}`,
    createdAt: "2026-12-28T18:15:00Z",
    email: `customer${number}@example.com`,
    statusPageUrl: `https://fencing.test/orders/${number}/status`,
    requiresShipping: true,
    subtotalLineItemsQuantity: 1,
    billingAddress: { firstName: "Sam" },
    shippingAddress: null,
    totalPriceSet: { presentmentMoney: { amount: "48.00", currencyCode: "USD" } },
    ...changes
  })

  let env: Awaited<ReturnType<typeof testEnv>>
  let world: ReturnType<typeof fakeWorld>

  /** Places an order and hands the Worker its event. */
  async function ordered(number: number, changes: Partial<FakeOrder> = {}) {
    world.state.orders.set(`gid://shopify/Order/${number}`, order(number, changes))
    await eventCall(env, "orders/create", { admin_graphql_api_id: `gid://shopify/Order/${number}` })
  }

  async function sent(startsOn = vacation.startsOn, page = 1, forShop = shop) {
    const response = await adminCall(env, `/vacation/emails?startsOn=${startsOn}&page=${page}`, {}, forShop)
    expect(response.status).toBe(200)
    const found: VacationEmailPage = await response.json()
    return found
  }

  beforeEach(async () => {
    env = await testEnv([shop, otherShop])
    world = fakeWorld()
    vi.stubGlobal("fetch", world.fetch)
    world.state.vacation = vacation
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it("lists each order emailed, newest first, with only its ID, its name and when", async () => {
    const start = Date.now()
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(start + minute)
    await ordered(1002)
    vi.setSystemTime(start + 2 * minute)
    await ordered(1001)
    expect(await sent()).toEqual({
      total: 2,
      emails: [
        { orderId: "gid://shopify/Order/1001", orderName: "#1001", sentAt: start + 2 * minute },
        { orderId: "gid://shopify/Order/1002", orderName: "#1002", sentAt: start + minute }
      ]
    })
  })

  it("lists an order once, at its first send, however often its event comes", async () => {
    const start = Date.now()
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(start + minute)
    await ordered(1001)
    vi.setSystemTime(start + 2 * minute)
    await ordered(1001)
    await adminCall(env, "/templates/vacation", {
      method: "PUT",
      body: { subject: "Changed", html: '<a href="{{ order.order_status_url }}">Status</a>', updatedAt: null }
    })
    await ordered(1001)
    expect(world.state.sent).toHaveLength(1)
    expect(await sent()).toEqual({
      total: 1,
      emails: [{ orderId: "gid://shopify/Order/1001", orderName: "#1001", sentAt: start + minute }]
    })
  })

  it("lists an order Resend took before the app could keep it", async () => {
    await ordered(1001)
    await env.DATA.prepare("delete from vacation_emails").run()
    await ordered(1001)
    expect((await sent()).total).toBe(1)
  })

  it("lists no order whose email didn't send", async () => {
    await ordered(1001, { email: "bounce@example.com" })
    await ordered(1002, { email: null })
    await ordered(1003, { requiresShipping: false })
    await ordered(1004, { createdAt: "2027-01-05T18:00:00Z" })
    world.state.resendStatus = 503
    await expect(ordered(1005)).rejects.toThrow("The orders/create event for")
    expect(await sent()).toEqual({ total: 0, emails: [] })
  })

  it("lists 25 at a time", async () => {
    for (let number = 1001; number <= 1027; number++) {
      await ordered(number)
    }
    const first = await sent(vacation.startsOn, 1)
    const second = await sent(vacation.startsOn, 2)
    expect(first.total).toBe(27)
    expect(first.emails).toHaveLength(25)
    expect(second.emails).toHaveLength(2)
    const names = [...first.emails, ...second.emails].map((email) => email.orderName)
    expect(new Set(names).size).toBe(27)
  })

  it("keeps only the latest vacation's emails", async () => {
    await ordered(1001)
    world.state.vacation = { ...vacation, startsOn: "2027-03-01", endsOn: "2027-03-07", shipsOn: "2027-03-09" }
    await ordered(1002, { createdAt: "2027-03-03T18:00:00Z" })
    expect((await sent("2026-12-24")).total).toBe(0)
    expect((await sent("2027-03-01")).emails.map((email) => email.orderName)).toEqual(["#1002"])
  })

  it("answers each shop with its own emails", async () => {
    await ordered(1001)
    expect((await sent(vacation.startsOn, 1, otherShop)).total).toBe(0)
  })

  it("forgets an order when Shopify erases its customer, and every one when it erases the shop", async () => {
    await ordered(1001)
    await ordered(1002)
    await eventCall(env, "customers/redact", {
      shop_domain: shop,
      customer: { id: 1, email: "customer1001@example.com", phone: null },
      orders_to_redact: [1001]
    })
    expect((await sent()).emails.map((email) => email.orderName)).toEqual(["#1002"])
    await eventCall(env, "shop/redact", { shop_domain: shop })
    expect((await sent()).total).toBe(0)
  })

  it("refuses a page without a vacation's first day or a page number", async () => {
    for (const search of ["", "?startsOn=soon", "?startsOn=2026-12-24&page=0", "?startsOn=2026-12-24&page=1.5"]) {
      const response = await adminCall(env, `/vacation/emails${search}`)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: "invalid-page" })
    }
  })
})
