import { createHmac } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { AdminQuery } from "../../shared/adminApi"
import worker, { handle } from "../src/index"
import { publishedMarkets, verifiedOrigin } from "../src/marketRoot"
import { connectDeliveryEvents, deliverySecret } from "../src/resend"
import { continueRounds, sendRestockAlerts, sweepRestock } from "../src/restock"
import { deliveryEvidence, restockRequestPage } from "../src/restockRequests"
import { unsubscribePage } from "../src/unsubscribe"
import {
  adminCall,
  defaultSender,
  eventCall,
  fakeWorld,
  hour,
  proxyCall,
  otherShop,
  shop,
  testEnv,
  variant,
  workContext
} from "./fakes"

let env: Awaited<ReturnType<typeof testEnv>>
let world: ReturnType<typeof fakeWorld>

const sword = variant(11, { title: "Size 0", productTitle: "Kids Sword" })

beforeEach(async () => {
  env = await testEnv([shop, otherShop])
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

  it("rejects unsolicited signups on buyable or unpublished variants", async () => {
    restock(1)
    expect((await ask("abc@example.com")).status).toBe(400)
    restock(0, { publishedAt: null })
    expect((await ask("abc@example.com")).status).toBe(400)
    expect(await requests()).toHaveLength(0)
  })

  it("checks product ownership, tracked inventory, and continue-selling before writing", async () => {
    const signup = () =>
      proxyCall(env, "/restock", {
        method: "POST",
        type: "application/json",
        body: JSON.stringify({ product_id: "12", variant_id: "11", country: "AU", email: "a@example.com" })
      })
    expect((await signup()).status).toBe(400)
    restock(0, { tracked: false })
    expect((await ask("a@example.com")).status).toBe(400)
    restock(0, { inventoryPolicy: "CONTINUE" })
    expect((await ask("a@example.com")).status).toBe(400)
    expect(await requests()).toHaveLength(0)
  })
  it("keeps a paused shop’s deduplicated signup and country without sending", async () => {
    await adminCall(env, "/restock/settings", {
      method: "PUT",
      body: { enabled: false, minimumStock: 1, alertsPerUnit: null, hoursBetweenRounds: 24 }
    })
    for (let i = 0; i < 2; i++) {
      const result = await proxyCall(env, "/restock", {
        method: "POST",
        query: { path_prefix: "/tools/alerts" },
        type: "application/json",
        body: JSON.stringify({ product_id: "11", variant_id: "11", country: "AU", email: "a@example.com" })
      })
      expect(await result.json()).toEqual({ ok: true })
    }
    expect(await requests()).toMatchObject([
      { variantId: sword.id, productId: sword.productId, country: "AU", status: "waiting" }
    ])
    expect(recipients()).toHaveLength(0)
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
    expect((await ask("another@example.com")).status).toBe(200)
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
      subject: "Back in stock — Kids Sword"
    })
    expect(email?.html).toContain("https://fencing.test/products/item-11?variant=11")
    expect(email?.html).toContain("$45.00")
    expect(email?.html).not.toContain("Only 4 left.")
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

  it.each([
    ["example.ca", "example.ca"],
    ["foreign.test", "fencing.test"]
  ])("verifies %s against the shop before using it in a country-specific alert", async (host, expected) => {
    const result = await proxyCall(env, "/restock", {
      method: "POST",
      type: "application/json",
      query: { path_prefix: "/tools/notify" },
      body: JSON.stringify({
        country: "CA",
        host,
        locale: "fr-CA",
        root: "/fr-ca/",
        variant_id: 11,
        email: "shopper@example.com"
      })
    })
    expect(result.status).toBe(200)
    await stockComesBack(1)
    const [mail] = world.state.sent
    expect(mail.html).toContain(`https://${expected}/fr-ca/products/item-11?variant=11&amp;country=CA`)
    expect(mail.html).toContain("58,95")
    expect(mail.html).toContain(`https://${expected}/fr-ca/tools/notify/unsubscribe?`)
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

  it("requires an explicit limit for untracked inventory", async () => {
    await ask("first@example.com")
    restock(0, { tracked: false })
    const context = workContext()
    await worker.scheduled({ cron: "7 * * * *", scheduledTime: Date.now() }, env, context)
    await context.settled()
    expect(recipients()).toEqual([])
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

  it("refuses to bypass stock rules on manual approval", async () => {
    await adminCall(env, "/restock/settings", {
      method: "PUT",
      body: { enabled: true, minimumStock: 10, alertsPerUnit: null, hoursBetweenRounds: 24 }
    })
    await ask("first@example.com")
    restock(1)
    const response = await adminCall(env, "/restock/send", {
      method: "POST",
      body: { variantId: sword.id, market: "", stock: 1, recipients: [1] }
    })
    expect(await response.json()).toMatchObject({ sent: 0, held: "changed" })
    expect(recipients()).toEqual([])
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

  it.each([
    ["confirm", "mail-minus"],
    ["done", "check"],
    ["broken", "link-2-off"],
    ["retry", "wifi-off"]
  ] as const)("renders a decorative status icon beside the %s heading", async (state, icon) => {
    const html = await unsubscribePage(state).text()
    expect(html).toMatch(/<svg\s[^>]*aria-hidden="true"/)
    expect(html).toContain(`class="lucide lucide-${icon}"`)
    expect(html).toMatch(/<h1>[^<]+<\/h1>/)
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
    expect([...env.TOKENS.values.keys()]).toEqual([`shop:${otherShop}`])
  })
})

describe("the Back in stock page's data", () => {
  it("keeps the same shop's receipts in Activity, Sales and Summary at the 5,000 receipt boundary", async () => {
    const now = Date.now()
    const insert = env.DATA.sqlite.prepare(`
      insert into restock_requests (shop,product_id,variant_id,inventory_item_id,email,requested_at)
      values (?, 'product', 'variant', 'item', ?, ?)
    `)
    const receipt = env.DATA.sqlite.prepare(`
      insert into restock_deliveries (message,shop,request_id,signup,submitted)
      values (?, ?, ?, ?, ?)
    `)
    const signup = now - 41 * 24 * hour
    const seed = (store: string, message: string, submitted: number) => {
      const id = insert.run(store, message + "@example.com", signup).lastInsertRowid
      receipt.run(message, store, id, signup, submitted)
      return Number(id)
    }
    // A full batch with identical submission times must have a deterministic cutoff.
    const ids = Array.from({ length: 5001 }, (_, i) => seed(shop, "batch" + String(i).padStart(4, "0"), now))
    seed(otherShop, "foreign", now + 1)
    const { evidence, incompleteEvidence } = await deliveryEvidence(env, shop)
    expect(incompleteEvidence).toBe(true)
    expect(evidence.map((row) => row.id)).toEqual(ids.slice(1).reverse())
    for (const view of ["sales", "summary"]) {
      const page = await restockRequestPage(env, shop, { view, email: "batch000" })
      expect(page.requests.map((row) => row.id)).toEqual(ids.slice(1, 10).reverse())
    }
  })

  it("counts requests by state and lists the variants with the most shoppers waiting", async () => {
    world.state.variants.set("gid://shopify/ProductVariant/12", variant(12))
    await ask("a@example.com")
    await ask("b@example.com")
    await ask("c@example.com", 12)
    expect(await (await adminCall(env, "/restock?q=fixture%20NV-JKT%20taille%3A%C3%A9t")).json()).toMatchObject({
      stats: { requests: 1, variants: 1 },
      variants: [{ variantId: "gid://shopify/ProductVariant/12" }]
    })
    expect(world.state.restockSearch).toBe("fixture* NV-JKT* taille* ét*")
    expect(await (await adminCall(env, "/restock/requests?view=summary")).json()).toEqual({ requests: [], more: false })
    const summary = await (await adminCall(env, "/restock")).json()
    expect(summary).toMatchObject({
      settings: { enabled: true, review: false, minimumStock: 1, alertsPerUnit: null, hoursBetweenRounds: 24 },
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
    expect(header).toBe("email,product,variant,variant_id,status,requested_at,sent_at,failure,country_code")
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
    const other = await adminCall(env, "/restock/requests", {}, otherShop)
    expect(await other.json()).toEqual({ requests: [], more: false })
  })
})

describe("reviewing a restock", () => {
  const activity = async () => (await adminCall(env, "/restock/activity")).json()
  const post = (path: string, body: Record<string, unknown>) =>
    adminCall(env, "/restock/" + path, { method: "POST", body })
  const source = "test-import"
  async function importRows(count: number, offset = 0) {
    const rows = Array.from({ length: count }, (_, i) => ({
      variantId: sword.id,
      country: "US",
      email: "row" + (offset + i) + "@example.com",
      requestedAt: new Date(Date.UTC(2025, 10, 1, 0, offset + i)).toISOString()
    }))
    expect((await post("import", { rows, source })).status).toBe(200)
    return rows
  }
  it("automatically notifies 500 people once on one unit across consecutive events", async () => {
    const rows = await importRows(500)
    await post("activate", { source })
    await stockComesBack(1)
    await stockComesBack(1)
    expect(recipients()).toHaveLength(50)
    expect(await (await adminCall(env, "/restock")).json()).toMatchObject({
      variants: [{ waiting: 450, byCountry: { US: 450 } }],
      stats: { requests: 450, variants: 1 }
    })
    for (let i = 0; i < 9; i++) {
      await continueRounds(env)
    }
    expect(recipients()).toEqual(rows.map((row) => row.email))
    await stockComesBack(1)
    expect(recipients()).toHaveLength(500)
  }, 15000)
  it("continues a 2,001-person waitlist across automatic rounds without repeating recipients", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    const rows = [...(await importRows(1000)), ...(await importRows(1000, 1000)), ...(await importRows(1, 2000))]
    await post("activate", { source })
    await stockComesBack(1)
    for (const total of [1000, 2000]) {
      const nextSweep = Date.now() + hour
      for (let group = 1; group < 20; group++) {
        vi.advanceTimersByTime(60_000)
        await continueRounds(env)
      }
      expect(recipients()).toHaveLength(total)
      vi.setSystemTime(nextSweep)
      await sweepRestock(env, shop)
    }
    await sweepRestock(env, shop)
    expect(recipients()).toEqual(rows.map((row) => row.email))
  }, 30000)
  it("starts a fresh automatic round for the unsent queue when stock returns after a sellout", async () => {
    const rows = await importRows(51)
    await post("activate", { source })
    await stockComesBack(1)
    restock(0)
    await continueRounds(env)
    expect((await activity()).rounds[0]).toMatchObject({ submitted: 50, stock: 0, status: "paused" })
    await stockComesBack(0)
    expect(recipients()).toHaveLength(50)
    await stockComesBack(1)
    await stockComesBack(1)
    expect(recipients()).toEqual(rows.map((row) => row.email))
  })
  it("keeps a staff pause across inventory events and starts a fresh round after the wait", async () => {
    await importRows(51)
    await post("activate", { source })
    await stockComesBack(1)
    const [{ run }] = (await activity()).rounds
    expect(await (await post("pause", { variantId: sword.id, market: "", run })).json()).toMatchObject({ paused: true })
    await stockComesBack(1)
    await continueRounds(env)
    expect(recipients()).toHaveLength(50)
    await sendRestockAlerts(env, shop, {}, Date.now() + 25 * hour)
    expect(recipients()).toHaveLength(51)
  })
  it("rechecks the sender when the next group becomes due", async () => {
    await addVerifiedDomain()
    await importRows(51)
    await post("activate", { source })
    await stockComesBack(1)
    expect(world.state.sent[0]?.from).toContain("@fencing.test")
    for (const record of world.state.domains.values()) {
      record.status = "failed"
    }
    await continueRounds(env)
    expect(world.state.sent[50]?.from).toContain("@mail.app.test")
  })
  it("requires current staff access to retrieve and change customer data", async () => {
    world.state.owner = false
    world.state.staffScopes = "read_products,read_inventory,read_orders"
    for (const op of ["send", "resolve", "activate", "import", "review", "pause"]) {
      expect((await post(op, {})).status).toBe(403)
    }
    expect((await adminCall(env, "/restock/requests.csv")).status).toBe(403)
    expect((await adminCall(env, "/restock/requests/1", { method: "DELETE" })).status).toBe(403)
    world.state.staffScopes = ""
    expect((await adminCall(env, "/restock/requests")).status).toBe(403)
    expect(recipients()).toEqual([])
  })
  it("keeps imports on hold until activation, then uses the original signup order", async () => {
    const rows = await importRows(3)
    await stockComesBack(5)
    expect(recipients()).toEqual([])
    expect(await requests()).toHaveLength(3)
    await post("activate", { source })
    await stockComesBack(5)
    expect(recipients()).toEqual(rows.map((r) => r.email))
  })
  it("holds an outdated approval and pauses after 50 if the remaining stock cannot support 150 alerts", async () => {
    await adminCall(env, "/restock/settings", {
      method: "PUT",
      body: {
        enabled: true,
        minimumStock: 2,
        alertsPerUnit: 1.5,
        hoursBetweenRounds: 24,
        review: true,
        markets: { US: "gid://shopify/Location/1" }
      }
    })
    const rows = await importRows(155)
    await post("activate", { source })
    await stockComesBack(100)
    expect(recipients()).toEqual([])
    const approval = {
      market: "US",
      variantId: sword.id,
      stock: 100,
      recipients: rows.slice(0, 150).map((_, i) => i + 1)
    }
    expect(await (await post("send", { ...approval, stock: 99 })).json()).toMatchObject({ held: "changed" })
    expect(await (await post("send", approval)).json()).toMatchObject({ sent: 50 })
    expect(await (await post("send", approval)).json()).toMatchObject({ held: "changed" })
    restock(40)
    await continueRounds(env)
    expect(recipients()).toEqual(rows.slice(0, 50).map((r) => r.email))
    expect((await activity()).rounds[0]).toMatchObject({ submitted: 50, stock: 40, status: "paused" })
  })
  it("sends each group once and never replaces an approved recipient who unsubscribes", async () => {
    await importRows(105)
    await post("activate", { source })
    await stockComesBack(100)
    await continueRounds(env)
    expect(new Set(recipients()).size).toBe(100)
    expect((await activity()).evidence).toHaveLength(100)
    const [removed] = await requests()
    await adminCall(env, "/restock/requests/" + removed.id, { method: "DELETE" })
    await continueRounds(env)
    expect((await activity()).rounds[0].status).toBe("paused")
    expect(recipients()).toHaveLength(100)
  })
  function receipt(index: number) {
    const tag = world.state.sent[index].tags?.[0]
    const time = String(Math.floor(Date.now() / 1000))
    const body = JSON.stringify({
      type: "email.delivered",
      created_at: new Date().toISOString(),
      data: { email_id: `email-0-${index}`, tags: { restock: tag?.value } }
    })
    const signature = createHmac("sha256", "test-secret")
      .update("msg." + time + "." + body)
      .digest("base64")
    return handle(
      new Request("https://example.test/webhooks/resend", {
        method: "POST",
        body,
        headers: { "svix-id": "msg", "svix-timestamp": time, "svix-signature": "v1," + signature }
      }),
      { ...env, RESEND_WEBHOOK_SECRET: "whsec_" + btoa("test-secret") }
    )
  }

  it("keeps claims after the provider accepts a batch but the second receipt write fails", async () => {
    const rows = await importRows(13)
    await post("activate", { source })
    env.DATA.sqlite.exec(`
      create trigger interrupt_receipts before insert on restock_deliveries
      when new.message = 'email-0-12' begin select raise(abort, 'interrupted'); end
    `)
    await stockComesBack()
    env.DATA.sqlite.exec("drop trigger interrupt_receipts")
    expect(recipients()).toEqual(rows.map((row) => row.email))
    expect((await activity()).rounds[0].status).toBe("uncertain")
    expect(await requests("?status=sending")).toHaveLength(1)
    expect(await requests("?status=sent")).toHaveLength(12)
    await continueRounds(env)
    await stockComesBack()
    expect((await receipt(12)).status).toBe(204)
    expect((await receipt(12)).status).toBe(204)
    await continueRounds(env)
    expect((await activity()).rounds[0]).toMatchObject({ status: "done", submitted: 13, groups: [{ count: 13 }] })
    expect(await requests("?status=sent")).toHaveLength(13)
    expect(world.state.batches).toHaveLength(1)
  })

  it("recovers a stale lock after acceptance and request settlement but before recording round progress", async () => {
    await ask("accepted@example.com")
    restock(1)
    const now = Date.now()
    env.DATA.sqlite.exec(`
      create trigger interrupt_round before update on restock_rounds
      when new.status = 'done' begin select raise(abort, 'interrupted'); end
    `)
    await expect(sendRestockAlerts(env, shop, {}, now)).rejects.toThrow(/interrupted|update "restock_rounds"/i)
    env.DATA.sqlite.exec("drop trigger interrupt_round")
    expect((await activity()).rounds[0]).toMatchObject({ status: "sending", submitted: 0 })
    expect(await requests("?status=sent")).toHaveLength(1)
    await continueRounds(env, now + 14 * 60000)
    expect((await activity()).rounds[0].status).toBe("sending")
    await continueRounds(env, now + 16 * 60000)
    await continueRounds(env, now + 17 * 60000)
    expect((await activity()).rounds[0]).toMatchObject({ status: "done", submitted: 1, groups: [{ count: 1 }] })
    expect(recipients()).toEqual(["accepted@example.com"])
  })

  it("keeps a lost receipt on hold, reconciles a signed event and never submits twice", async () => {
    await ask("lost@example.com")
    const real = world.fetch
    vi.stubGlobal("fetch", async (...args: Parameters<typeof real>) => {
      const result = await real(...args)
      if (String(args[0]).endsWith("/emails/batch")) {
        throw new Error("connection lost")
      }
      return result
    })
    await stockComesBack()
    const round = (await activity()).rounds[0]
    expect(round.status).toBe("uncertain")
    await stockComesBack()
    expect(recipients()).toEqual(["lost@example.com"])
    expect((await receipt(0)).status).toBe(204)
    expect((await receipt(0)).status).toBe(204)
    expect((await activity()).rounds[0]).toMatchObject({ status: "done", submitted: 1 })
    expect((await activity()).evidence[0].delivered).toBeTruthy()
    expect((await requests())[0].status).toBe("sent")
    expect((await post("resolve", { confirmed: true, run: round.run, recipients: [1] })).status).toBe(400)
  })
  it("requires the exact unresolved group and never requeues an unconfirmed address", async () => {
    await ask("held@example.com")
    const real = world.fetch
    vi.stubGlobal("fetch", async (...args: Parameters<typeof real>) =>
      String(args[0]).endsWith("/emails/batch") ? Response.json({ data: [] }) : real(...args)
    )
    await stockComesBack()
    const { run } = (await activity()).rounds[0]
    expect((await post("resolve", { run, confirmed: true, recipients: [999] })).status).toBe(400)
    expect((await post("resolve", { run, confirmed: true, recipients: [1] })).status).toBe(200)
    expect((await requests())[0].status).toBe("failed")
    expect((await activity()).rounds[0]).toMatchObject({ submitted: 0, status: "paused" })
    await stockComesBack()
    expect(recipients()).toEqual([])
  })
  it("registers the Worker endpoint once without modifying other Resend subscriptions", async () => {
    const configured = { ...env, RESTOCK_DELIVERY_EVENTS: "enabled" }
    const hooks = [{ id: "other", endpoint: "https://other.example.test", status: "enabled", events: [] }]
    const actions: string[] = []
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      actions.push(String(init.method))
      if (init.method === "POST") {
        hooks.push({ id: "hook", status: "enabled", ...JSON.parse(String(init.body)) })
      }
      if (url.includes("?")) {
        return Response.json({ has_more: false, data: hooks })
      }
      return Response.json({ ...hooks[1], signing_secret: "whsec_dGVzdA==" })
    })
    await connectDeliveryEvents(configured)
    await connectDeliveryEvents(configured)
    expect(await deliverySecret(configured)).toBe("whsec_dGVzdA==")
    expect(actions).toEqual(["GET", "POST", "GET", "GET"])
    expect(hooks[1].events).toContain("email.delivered")
  })
  function publishedTheme() {
    const live = {
      id: "gid://shopify/OnlineStoreTheme/12",
      role: "MAIN",
      processing: false,
      processingFailed: false,
      name: "Example",
      updatedAt: "2026-12-01T00:00:00Z"
    }
    const real = world.fetch
    vi.stubGlobal("fetch", async (...args: Parameters<typeof real>) => {
      const query = String(args[1]?.body)
      if (query.includes("RestockSetup")) {
        return Response.json({
          data: {
            productVariants: {
              nodes: [
                {
                  ...sword,
                  inventoryItem: { tracked: true },
                  inventoryPolicy: "DENY",
                  product: { status: "ACTIVE", publishedAt: "today", templateSuffix: null }
                }
              ]
            }
          }
        })
      }
      if (!query.includes("ThemeFiles")) {
        return real(...args)
      }
      const file = query.includes("templates/product")
        ? {
            filename: "templates/product.json",
            body: {
              content: JSON.stringify({
                sections: {
                  main: {
                    type: "my-details",
                    blocks: { x: { type: "shopify://apps/merchant-kit/blocks/back-in-stock/real" } }
                  }
                }
              })
            }
          }
        : {
            filename: "sections/my-details.liquid",
            body: { content: '{% content_for \'blocks\' %}{% schema %}{"blocks":[{"type":"@app"}]}{% endschema %}' }
          }
      return Response.json({
        data: { themes: { nodes: [{ ...live, files: { nodes: [file], pageInfo: { hasNextPage: false } } }] } }
      })
    })
    return live
  }
  it("checks the actual product template, sender and inventory and preserves history", async () => {
    await addVerifiedDomain()
    publishedTheme()
    expect(await (await post("checks", {})).json()).toMatchObject({ form: true, sender: true, inventory: true })
    expect((await activity()).checks).toHaveLength(1)
    expect((await activity()).collection).toBe(true)
  })
  it("isolates a signed test from real requests and binds proof to the shop, variant and published revision", async () => {
    const live = publishedTheme()
    const checked = await (await post("checks", { variantId: sword.id })).json()
    expect(checked).toMatchObject({ form: true, sender: false, token: expect.any(String) })
    const probe = (stage: string, changes: Record<string, unknown> = {}) =>
      proxyCall(env, "/restock", {
        method: "POST",
        query: { path_prefix: "/tools/waitlist" },
        type: "application/json",
        body: JSON.stringify({
          email: "signup-test@example.invalid",
          country: "US",
          product_id: 11,
          variant_id: 11,
          theme_id: 12,
          stage,
          test: checked.token,
          ...changes
        })
      })
    expect(await (await probe("visible")).json()).toEqual({ ok: true, stage: "visible" })
    expect((await activity()).checks[0].proof.stage).toBe("visible")
    expect(await (await probe("submitted")).json()).toEqual({ ok: true, stage: "submitted" })
    expect((await activity()).checks[0].proof).toMatchObject({
      stage: "submitted",
      country: "US",
      path: "/tools/waitlist",
      themeId: live.id,
      variantId: sword.id
    })
    for (const bad of [
      { country: "" },
      { test: "expired" },
      { email: "private@example.com" },
      { variant_id: 999 },
      { theme_id: "33" }
    ]) {
      expect((await probe("submitted", bad)).status).toBe(400)
    }
    live.updatedAt = "new-revision"
    expect((await probe("submitted")).status).toBe(400)
    expect(await requests()).toEqual([])
    expect(recipients()).toEqual([])
  })
  it("does not request restricted location fields for shared online stock", async () => {
    await ask("stock@example.com")
    await stockComesBack()
    const query = world.fetch.mock.calls.find(([, opts]) => String(opts?.body).includes("query RestockVariants("))
    const operation = JSON.parse(String(query?.[1]?.body))
    expect(operation.variables.locations).toBe(false)
    expect(operation.query).toContain("@include(if:$locations)")
    expect(recipients()).toEqual(["stock@example.com"])
  })
  it("requires a signed delivery event and keeps the first receipt on replay", async () => {
    await ask("customer@example.com")
    await stockComesBack()
    const event = (offset: number, secret = "test-secret", type = "email.delivered") => {
      const time = String(Math.floor(Date.now() / 1000))
      const body = JSON.stringify({
        type,
        created_at: new Date(Date.now() - offset).toISOString(),
        data: { email_id: "email-0-0" }
      })
      const signature = createHmac("sha256", secret)
        .update("msg." + time + "." + body)
        .digest("base64")
      return handle(
        new Request("https://example.test/webhooks/resend", {
          method: "POST",
          body,
          headers: { "svix-id": "msg", "svix-timestamp": time, "svix-signature": "v1," + signature }
        }),
        { ...env, RESEND_WEBHOOK_SECRET: "whsec_" + btoa("test-secret") }
      )
    }
    expect((await event(20000, "wrong")).status).toBe(401)
    expect((await activity()).evidence[0].delivered).toBeNull()
    expect((await event(20000)).status).toBe(204)
    const receipt = (await activity()).evidence[0].delivered
    expect(receipt).toBeTruthy()
    expect((await event(15000)).status).toBe(204)
    expect((await activity()).evidence[0].delivered).toBe(receipt)
    world.state.variants.set("gid://shopify/ProductVariant/12", variant(12))
    await ask("customer@example.com", 12)
    expect((await event(1000, "test-secret", "email.complained")).status).toBe(204)
    expect((await requests("?status=failed"))[0]?.failure).toBe("Spam complaint")
  })
})

it("requires unambiguous complete market coverage and prefers the region-specific locale", async () => {
  const store = { host: "example.ca", root: "/fr", locale: "fr-CA" }
  const root = { locale: "fr-CA", url: "https://example.ca/fr" }
  const other = { locale: "fr", url: "https://example.com/fr" }
  expect(verifiedOrigin([other, root], store)).toBe("https://example.ca")
  expect(verifiedOrigin([other, root], { ...store, host: "example.com" })).toBeNull()
  expect(verifiedOrigin([root, root], store)).toBeNull()
  expect(verifiedOrigin([root], { ...store, locale: "fr-FR" })).toBeNull()
  expect(verifiedOrigin([root], { ...store, root: "/en" })).toBeNull()
  const pageInfo = { hasNextPage: false }
  const regions = { nodes: [{ code: "CA" }], pageInfo }
  const webPresences = { pageInfo, nodes: [{ rootUrls: [root] }] }
  const market = {
    status: "ACTIVE",
    conditions: { conditionTypes: ["REGION"], regionsCondition: { regions } },
    webPresences
  }
  const query: AdminQuery = async () =>
    Response.json({ data: { markets: { nodes: [market, market], pageInfo } } }).json()
  expect((await publishedMarkets(query))?.get("CA")).toBeNull()
  regions.pageInfo = { hasNextPage: true }
  expect(await publishedMarkets(query)).toBeNull()
})
