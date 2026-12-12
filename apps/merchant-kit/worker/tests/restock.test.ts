import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import worker from "../src/index"
import {
  adminCall,
  defaultSender,
  eventCall,
  fakeWorld,
  hour,
  proxyCall,
  shop,
  testEnv,
  variant,
  workContext
} from "./fakes"

let env: Awaited<ReturnType<typeof testEnv>>
let world: ReturnType<typeof fakeWorld>

const sword = variant(11, { title: "Size 0", productTitle: "Kids Sword" })

beforeEach(async () => {
  env = await testEnv()
  world = fakeWorld()
  world.state.variants.set(sword.id, sword)
  vi.stubGlobal("fetch", world.fetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const ask = (email: string, variantId: string | number = 11, type = "application/json") =>
  proxyCall(env, "/restock", {
    method: "POST",
    type,
    body:
      type === "application/json"
        ? JSON.stringify({ variant_id: variantId, email })
        : new URLSearchParams({ variant_id: String(variantId), email })
  })

/** The shop's sending domain, verified unless said otherwise. */
async function addVerifiedDomain(verified = true) {
  await adminCall(env, "/sender", { method: "POST", body: { domain: "fencing.test" } })
  for (const domain of world.state.domains.values()) {
    domain.status = verified ? "verified" : "pending"
  }
  await adminCall(env, "/sender")
}

const restock = (quantity: number, changes: Partial<typeof sword> = {}) =>
  world.state.variants.set(sword.id, { ...sword, sellableOnlineQuantity: quantity, ...changes })

/** Stock coming back for the sword, as Shopify reports it, and the alerts it sends. */
async function stockComesBack(quantity = 4) {
  restock(quantity)
  await eventCall(env, "inventory_levels/update", { inventory_item_id: 11, location_id: 1, available: quantity })
}

const requests = async (query = "") => (await (await adminCall(env, `/restock/requests${query}`)).json()).requests

const recipients = () => world.state.sent.flatMap((email) => email.to)

describe("asking for an alert on the storefront", () => {
  it("takes the request with the variant's product and inventory item", async () => {
    const response = await ask(" Fencer@Example.com ")
    expect(response.status).toBe(200)
    expect(await requests()).toEqual([
      expect.objectContaining({
        email: "fencer@example.com",
        productId: "gid://shopify/Product/11",
        variantId: sword.id,
        status: "waiting"
      })
    ])
  })

  it("takes a plain form as well as JSON", async () => {
    expect((await ask("form@example.com", 11, "application/x-www-form-urlencoded")).status).toBe(200)
    expect(await requests()).toHaveLength(1)
  })

  it("refuses a request Shopify didn't sign", async () => {
    const forged = await proxyCall(env, "/restock", { method: "POST" }, "not-the-secret")
    expect(forged.status).toBe(401)
  })

  it.each([
    ["an address that can't be one", "not-an-email", 11, "invalid-email", 400],
    ["a variant the shop doesn't have", "fencer@example.com", 99, "unknown-variant", 400],
    ["a variant that isn't an ID", "fencer@example.com", "sword", "unknown-variant", 400]
  ])("refuses %s", async (_, email, variantId, error, status) => {
    const response = await ask(email, variantId)
    expect(response.status).toBe(status)
    expect(await response.json()).toEqual({ error })
  })

  it("slows down one address asking too often", async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await ask("eager@example.com")
    }
    const response = await ask("eager@example.com")
    expect(response.status).toBe(429)
    expect(await response.json()).toEqual({ error: "too-many" })
  })

  it("keeps a shopper's place when they ask again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-01T10:00:00Z"))
    await ask("first@example.com")
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"))
    await ask("first@example.com")
    const [request] = await requests()
    expect(request.requestedAt).toBe("2026-12-01T10:00:00.000Z")
  })

  it("puts a shopper back in line when they ask again after an alert", async () => {
    await addVerifiedDomain()
    await ask("again@example.com")
    await stockComesBack()
    restock(0)
    await ask("again@example.com")
    expect(await requests()).toEqual([expect.objectContaining({ status: "waiting", sentAt: null })])
  })

  it("alerts a shopper again when stock comes back after they asked again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-01T10:00:00Z"))
    await addVerifiedDomain()
    await ask("again@example.com")
    await stockComesBack()
    restock(0)
    vi.setSystemTime(new Date("2026-12-01T11:00:00Z"))
    await ask("again@example.com")
    await stockComesBack(2)
    expect(recipients()).toEqual(["again@example.com", "again@example.com"])
    expect(await requests("?status=sent")).toHaveLength(1)
  })
})

describe("sending alerts", () => {
  beforeEach(async () => {
    await addVerifiedDomain()
  })

  it("emails everyone waiting, from the shop's domain, when the variant can be bought online again", async () => {
    await ask("first@example.com")
    await ask("second@example.com")
    await stockComesBack()
    expect(recipients()).toEqual(["first@example.com", "second@example.com"])
    const [email] = world.state.sent
    expect(email).toMatchObject({
      from: '"Fencing Test" <alerts@fencing.test>',
      reply_to: "help@fencing.test",
      subject: "It’s back: Kids Sword"
    })
    expect(email?.html).toContain("https://fencing.test/products/item-11?variant=11")
    expect(email?.html).toContain("$45.00")
    expect(email?.html).toContain("Only 4 left.")
    expect(await requests("?status=sent")).toHaveLength(2)
  })

  it("lets mail apps unsubscribe in one click, on the shop's own storefront", async () => {
    await ask("first@example.com")
    await stockComesBack()
    const headers = world.state.sent[0]?.headers ?? {}
    expect(headers["List-Unsubscribe"]).toMatch(
      /^<https:\/\/fencing\.test\/apps\/merchant-kit\/unsubscribe\?request=\d+&token=[0-9a-f]{64}>$/
    )
    expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click")
  })

  it("sends each alert once when Shopify reports the change twice", async () => {
    await ask("first@example.com")
    await stockComesBack()
    await stockComesBack()
    expect(recipients()).toEqual(["first@example.com"])
  })

  it.each([
    ["stock is still out", { sellableOnlineQuantity: 0 }],
    ["the product is a draft", { sellableOnlineQuantity: 4, status: "DRAFT" as const }],
    [
      "the product isn't on the online store",
      { sellableOnlineQuantity: 4, publishedAt: null, onlineStoreUrl: null, onlineStorePreviewUrl: null }
    ]
  ])("waits while %s", async (_, changes) => {
    await ask("first@example.com")
    restock(0, changes)
    await eventCall(env, "inventory_levels/update", { inventory_item_id: 11, available: 4 })
    expect(world.state.sent).toEqual([])
    expect(await requests("?status=waiting")).toHaveLength(1)
  })

  it("sends while the store has a password, with a link to the product on the store's own address", async () => {
    await ask("first@example.com")
    restock(4, { onlineStoreUrl: null })
    await eventCall(env, "inventory_levels/update", { inventory_item_id: 11, available: 4 })
    expect(recipients()).toEqual(["first@example.com"])
    expect(world.state.sent[0]?.html).toContain("https://fencing-test.myshopify.com/products/item-11?variant=11")
  })

  it("sends for a variant whose stock isn't tracked", async () => {
    await ask("first@example.com")
    restock(0, { tracked: false })
    const context = workContext()
    await worker.scheduled({ cron: "7 * * * *", scheduledTime: Date.now() }, env, context)
    await context.settled()
    expect(recipients()).toEqual(["first@example.com"])
    expect(world.state.sent[0]?.html).not.toContain("left.")
  })

  it("doesn't look up stock when no one waits for the item", async () => {
    const before = world.state.adminQueries
    await stockComesBack()
    expect(world.state.adminQueries).toBe(before)
  })

  it("holds alerts while the shop has them turned off, but still takes requests", async () => {
    await adminCall(env, "/restock/settings", {
      method: "PUT",
      body: { enabled: false, minimumStock: 1, alertsPerUnit: null, hoursBetweenRounds: 24 }
    })
    expect((await ask("first@example.com")).status).toBe(200)
    await stockComesBack()
    expect(world.state.sent).toEqual([])
  })

  it("waits for the shop's minimum stock", async () => {
    await adminCall(env, "/restock/settings", {
      method: "PUT",
      body: { enabled: true, minimumStock: 3, alertsPerUnit: null, hoursBetweenRounds: 24 }
    })
    await ask("first@example.com")
    await stockComesBack(2)
    expect(world.state.sent).toEqual([])
    await stockComesBack(3)
    expect(recipients()).toEqual(["first@example.com"])
  })

  it("sends per unit in rounds, oldest requests first, when the shop paces alerts", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-01T10:00:00Z"))
    await adminCall(env, "/restock/settings", {
      method: "PUT",
      body: { enabled: true, minimumStock: 1, alertsPerUnit: 1.5, hoursBetweenRounds: 12 }
    })
    for (const name of ["a", "b", "c", "d", "e"]) {
      vi.advanceTimersByTime(1000)
      await ask(`${name}@example.com`)
    }
    await stockComesBack(2)
    expect(recipients()).toEqual(["a@example.com", "b@example.com", "c@example.com"])
    vi.advanceTimersByTime(11 * hour)
    await stockComesBack(2)
    expect(recipients()).toHaveLength(3)
    vi.advanceTimersByTime(2 * hour)
    await stockComesBack(2)
    expect(recipients()).toEqual(["a@example.com", "b@example.com", "c@example.com", "d@example.com", "e@example.com"])
  })

  it("sends the alerts a failed run left waiting on the hourly sweep", async () => {
    await ask("first@example.com")
    restock(4)
    const context = workContext()
    await worker.scheduled({ cron: "7 * * * *", scheduledTime: Date.now() }, env, context)
    await context.settled()
    expect(recipients()).toEqual(["first@example.com"])
  })

  it("marks an address Resend refuses as failed and still sends the rest", async () => {
    await ask("first@example.com")
    await ask("bounce@example.com")
    await ask("third@example.com")
    await stockComesBack()
    expect(recipients()).toEqual(["first@example.com", "third@example.com"])
    expect(await requests("?status=failed")).toEqual([
      expect.objectContaining({ email: "bounce@example.com", failure: "Invalid `to` field." })
    ])
  })

  it("keeps requests waiting, with Resend's reason, when Resend is down", async () => {
    world.state.resendStatus = 503
    await ask("first@example.com")
    await stockComesBack()
    expect(await requests()).toEqual([expect.objectContaining({ status: "waiting", failure: "Resend is unavailable" })])
    world.state.resendStatus = null
    await stockComesBack()
    expect(await requests("?status=sent")).toHaveLength(1)
  })

  it("sends now, whatever the shop's minimum, when staff ask", async () => {
    await adminCall(env, "/restock/settings", {
      method: "PUT",
      body: { enabled: true, minimumStock: 10, alertsPerUnit: null, hoursBetweenRounds: 24 }
    })
    await ask("first@example.com")
    restock(1)
    const response = await adminCall(env, "/restock/send", { method: "POST", body: { variantId: sword.id } })
    expect(await response.json()).toEqual({ sent: 1, failed: 0 })
    expect(recipients()).toEqual(["first@example.com"])
  })

  it("renders the shop's own template", async () => {
    await adminCall(env, "/templates/back-in-stock", {
      method: "PUT",
      body: {
        subject: "{{ product.title }} ({{ variant.title }}) is in",
        html: '<p>{{ shop.name }}</p><a href="{{ unsubscribe_url }}">Stop</a>',
        updatedAt: null
      }
    })
    await ask("first@example.com")
    await stockComesBack()
    expect(world.state.sent[0]).toMatchObject({
      subject: "Kids Sword (Size 0) is in",
      html: expect.stringMatching(
        /^<p>Fencing Test<\/p><a href="https:\/\/fencing\.test\/apps\/merchant-kit\/unsubscribe\?request=\d+&amp;token=/
      )
    })
  })
})

describe("sending before the shop has its own domain", () => {
  it.each([
    ["no domain", null],
    ["a domain that isn't verified yet", false]
  ])("emails from the app's address, with the shop's name, with %s", async (_, verified) => {
    if (verified !== null) {
      await addVerifiedDomain(verified)
    }
    await ask("first@example.com")
    await stockComesBack()
    expect(world.state.sent).toEqual([
      expect.objectContaining({ from: `"Fencing Test" <${defaultSender}>`, reply_to: "help@fencing.test" })
    ])
  })
})

describe("unsubscribing", () => {
  beforeEach(async () => {
    world.state.variants.set("gid://shopify/ProductVariant/12", variant(12))
    await addVerifiedDomain()
  })

  /** The unsubscribe link's query from the first alert sent. */
  async function unsubscribeQuery() {
    await ask("first@example.com")
    await ask("first@example.com", 12)
    await stockComesBack()
    const link = world.state.sent[0]?.headers?.["List-Unsubscribe"]?.slice(1, -1) ?? ""
    return Object.fromEntries(new URL(link).searchParams)
  }

  it("asks first when the link is opened, so a mail scanner can't unsubscribe anyone", async () => {
    const query = await unsubscribeQuery()
    const page = await proxyCall(env, "/unsubscribe", { query })
    expect(page.headers.get("content-type")).toBe("application/liquid")
    expect(await page.text()).toContain('<form method="post">')
    expect(await requests()).toHaveLength(2)
  })

  it("drops every request from the address at the shop when they confirm", async () => {
    const query = await unsubscribeQuery()
    const page = await proxyCall(env, "/unsubscribe", { method: "POST", query })
    expect(page.status).toBe(200)
    expect(await page.text()).toContain("You’re unsubscribed")
    expect(await requests()).toEqual([])
  })

  it("takes a mail app's one-click unsubscribe", async () => {
    const query = await unsubscribeQuery()
    const response = await proxyCall(env, "/unsubscribe", {
      method: "POST",
      query,
      type: "application/x-www-form-urlencoded",
      body: "List-Unsubscribe=One-Click"
    })
    expect(response.status).toBe(200)
    expect(await requests()).toEqual([])
  })

  it("refuses a link the app didn't sign", async () => {
    const query = await unsubscribeQuery()
    const page = await proxyCall(env, "/unsubscribe", { method: "POST", query: { ...query, token: "0".repeat(64) } })
    expect(page.status).toBe(404)
    expect(await requests()).toHaveLength(2)
  })
})

describe("privacy requests", () => {
  it("drops a customer's requests when Shopify redacts them", async () => {
    await ask("gone@example.com")
    await ask("stays@example.com")
    await eventCall(env, "customers/redact", {
      shop_domain: shop,
      customer: { id: 1, email: "Gone@Example.com", phone: null },
      orders_to_redact: []
    })
    expect((await requests()).map(({ email }: { email: string }) => email)).toEqual(["stays@example.com"])
  })

  it("erases everything for a shop when Shopify redacts it, its Resend domain too", async () => {
    await addVerifiedDomain()
    await adminCall(env, "/templates/back-in-stock", { method: "PUT", body: { subject: "Back", html: "<p>Back</p>" } })
    await ask("first@example.com")
    await eventCall(env, "shop/redact", { shop_domain: shop })
    expect(world.state.domains.size).toBe(0)
    for (const table of ["senders", "email_templates", "restock_requests", "restock_settings"]) {
      expect(env.DATA.sqlite.prepare(`select count(*) as rows from ${table}`).get()).toEqual({ rows: 0 })
    }
    expect(env.TOKENS.values.size).toBe(0)
  })
})

describe("the Back in stock page's data", () => {
  it("counts requests by state and lists the variants with the most shoppers waiting", async () => {
    world.state.variants.set("gid://shopify/ProductVariant/12", variant(12))
    await ask("a@example.com")
    await ask("b@example.com")
    await ask("c@example.com", 12)
    const summary = await (await adminCall(env, "/restock")).json()
    expect(summary).toMatchObject({
      settings: { enabled: true, minimumStock: 1, alertsPerUnit: null, hoursBetweenRounds: 24 },
      counts: { waiting: 3, sending: 0, sent: 0, failed: 0 },
      variants: [
        { variantId: sword.id, waiting: 2 },
        { variantId: "gid://shopify/ProductVariant/12", waiting: 1 }
      ]
    })
  })

  it.each([
    ["a minimum below one", { minimumStock: 0 }],
    ["a pace below a tenth of an alert per unit", { alertsPerUnit: 0.05 }],
    ["rounds more than a week apart", { hoursBetweenRounds: 169 }],
    ["a missing switch", { enabled: undefined }]
  ])("refuses settings with %s", async (_, changes) => {
    const response = await adminCall(env, "/restock/settings", {
      method: "PUT",
      body: { enabled: true, minimumStock: 1, alertsPerUnit: null, hoursBetweenRounds: 24, ...changes }
    })
    expect(response.status).toBe(400)
  })

  it("finds an address's requests, for a customer's data request", async () => {
    await ask("a@example.com")
    await ask("b@example.com")
    expect(await requests("?email=B@example.com")).toEqual([expect.objectContaining({ email: "b@example.com" })])
  })

  it("finds addresses by how they start, taking % and _ as typed", async () => {
    await ask("anna@example.com")
    await ask("annie@example.com")
    await ask("a_b@example.com")
    expect(await requests("?email=ann")).toHaveLength(2)
    expect(await requests("?email=a_")).toEqual([expect.objectContaining({ email: "a_b@example.com" })])
    expect(await requests("?email=%25")).toEqual([])
  })

  it("pages through requests, newest first", async () => {
    for (let number = 0; number < 51; number++) {
      await ask(`shopper${number}@example.com`)
    }
    const first = await (await adminCall(env, "/restock/requests")).json()
    expect(first.requests).toHaveLength(50)
    expect(first.more).toBe(true)
    expect(first.requests[0].email).toBe("shopper50@example.com")
    const next = await (await adminCall(env, `/restock/requests?before=${first.requests.at(-1).id}`)).json()
    expect(next).toEqual({ requests: [expect.objectContaining({ email: "shopper0@example.com" })], more: false })
  })

  it("exports every request as CSV with the titles Shopify has now", async () => {
    world.state.variants.set(sword.id, { ...sword, productTitle: "=Sword, kids" })
    await ask("a@example.com")
    const response = await adminCall(env, "/restock/requests.csv")
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8")
    const [header, row] = (await response.text()).split("\r\n")
    expect(header).toBe("email,product,variant,variant_id,status,requested_at,sent_at,failure")
    expect(row).toMatch(/^a@example\.com,"'=Sword, kids",Size 0,11,waiting,\d{4}-/)
  })

  it("deletes a request", async () => {
    await ask("a@example.com")
    const [request] = await requests()
    expect((await adminCall(env, `/restock/requests/${request.id}`, { method: "DELETE" })).status).toBe(204)
    expect(await requests()).toEqual([])
  })

  it("keeps each shop to its own requests", async () => {
    await ask("a@example.com")
    const other = await adminCall(env, "/restock/requests", {}, "other-store.myshopify.com")
    expect(await other.json()).toEqual({ requests: [], more: false })
  })
})
