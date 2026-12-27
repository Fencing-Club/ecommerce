import { afterEach, expect, it, vi } from "vitest"
import { defaults } from "../../shared/orderMerge"
import { appKey, forFeature, registrations, type AppRegistration } from "../src/apps"
import { database } from "../src/db"
import {
  appInstallations,
  deliveryWindows,
  emailIdentities,
  emailTemplates,
  mergePolicies,
  restockRequests,
  restockSettings,
  senders
} from "../src/db/schema"
import { handle, receiveEvent } from "../src/index"
import { sweepShops } from "../src/schedule"
import { accessToken, connectedShops } from "../src/shopify"
import { eventMessage, idToken, shop, testEnv } from "./fakes"

const merge: AppRegistration = {
  feature: "order-merge",
  clientId: "merge",
  secret: "merge-secret",
  source: "aws.partner/shopify.com/111/merge",
  origin: "https://merge.example"
}
const stock: AppRegistration = {
  feature: "back-in-stock",
  clientId: "stock",
  secret: "stock-secret",
  source: "aws.partner/shopify.com/222/stock",
  origin: "https://stock.example",
  handle: "stock-alerts",
  proxyPath: "/apps/stock-alerts"
}

function event(app: AppRegistration, topic: string, when: number, payload: unknown = {}) {
  const body = JSON.parse(eventMessage(topic, payload))
  body.source = app.source
  body.time = new Date(when).toISOString()
  return JSON.stringify(body)
}

function request(app: AppRegistration, path = "/connect", auth = app) {
  return new Request(app.origin + path, {
    method: "POST",
    headers: { authorization: "Bearer " + idToken(shop, { aud: auth.clientId }, auth.secret) }
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

async function installed() {
  const env = { ...(await testEnv([])), SHOPIFY_APPS: JSON.stringify([merge, stock]) }
  const api = vi.fn<typeof fetch>().mockImplementation(async (_, init) => {
    const body = new URLSearchParams(String(init?.body))
    const app = [merge, stock].find((candidate) => candidate.clientId === body.get("client_id"))
    if (!app || app.secret !== body.get("client_secret")) {
      return new Response(null, { status: 401 })
    }
    return Response.json({
      access_token: app.clientId,
      expires_in: 3600,
      refresh_token: app.clientId + "-refresh",
      refresh_token_expires_in: 7776000
    })
  })
  vi.stubGlobal("fetch", api)
  for (const app of [merge, stock]) {
    expect((await handle(request(app), env)).status).toBe(204)
  }
  const orders = forFeature(env, "order-merge")
  const restock = forFeature(env, "back-in-stock")
  const db = database(env)
  await db
    .insert(mergePolicies)
    .values({ shop, active: 1, revision: 1, settings: defaults, dismissed: [], reviewed: false, queue: {} })
  await db.insert(restockRequests).values({
    shop,
    productId: "1",
    variantId: "1",
    inventoryItemId: "1",
    email: "buyer@example.test",
    requestedAt: new Date()
  })
  for (const owner of [orders, restock]) {
    await db.insert(deliveryWindows).values({ shop, feature: appKey(owner, "test"), attempted: 1, until: new Date() })
    await db
      .insert(emailTemplates)
      .values({ shop, kind: owner.app?.feature ?? "", subject: "Custom", html: "Body", updatedAt: new Date() })
  }
  await db.insert(emailIdentities).values({ shop, profile: { background: "#123456" }, revision: "1" })
  return { env, db, api, orders, restock, now: Date.now() }
}

it("authenticates each app separately and rejects ambiguous sources before touching shop data", async () => {
  const { env, orders, restock, now, api } = await installed()
  expect(await accessToken(orders, shop)).toBe("merge")
  expect(await accessToken(restock, shop)).toBe("stock")
  expect(await accessToken(env, shop)).toBeNull()
  expect((await handle(request(merge, "/connect", stock), env)).status).toBe(401)
  expect((await handle(request(merge, "/api/templates/back-in-stock/test"), env)).status).toBe(403)
  expect((await handle(request(stock, "/api/order-merge"), env)).status).toBe(403)
  expect((await handle(request({ ...stock, origin: "https://unknown.example" }), env)).status).toBe(404)
  for (const source of ["", "aws.partner/shopify.com/111/other"]) {
    await expect(receiveEvent(env, event({ ...merge, source }, "app/uninstalled", now))).rejects.toThrow(
      "The app/uninstalled event"
    )
  }
  for (const field of ["clientId", "secret", "source", "origin", "feature"] as const) {
    expect(() =>
      registrations({ ...env, SHOPIFY_APPS: JSON.stringify([stock, { ...merge, [field]: stock[field] }]) })
    ).toThrow("Duplicate Shopify app registration")
  }
  for (const invalid of ["", "[]", "{}", "not-json"]) {
    expect(() => registrations({ ...env, SHOPIFY_APPS: invalid })).toThrow("Invalid Shopify app configuration")
  }
  expect(await connectedShops(orders)).toEqual([shop])
  expect(await connectedShops(restock)).toEqual([shop])
  expect(api).toHaveBeenCalledTimes(2)
})

it("routes customer privacy and operational events only to the originating app", async () => {
  const { env, db, api, now } = await installed()
  const customer = { customer: { email: "buyer@example.test" } }
  await receiveEvent(env, event(merge, "customers/redact", now, customer))
  await receiveEvent(env, event(merge, "inventory_levels/update", now, { inventory_item_id: 1 }))
  await receiveEvent(env, event(stock, "orders/create", now, {}))
  expect(await db.select().from(restockRequests)).toHaveLength(1)
  expect(api).toHaveBeenCalledTimes(2)
  await receiveEvent(env, event(stock, "customers/redact", now, customer))
  expect(await db.select().from(restockRequests)).toHaveLength(0)
})

it("pauses and erases only the uninstalled app, retaining shared settings through retries until final redaction", async () => {
  const { env, db, orders, restock, now } = await installed()
  for (let i = 0; i < 2; i++) {
    await receiveEvent(env, event(merge, "app/uninstalled", now))
  }
  expect(await connectedShops(orders)).toEqual([])
  expect(await connectedShops(restock)).toEqual([shop])
  expect(await db.select().from(mergePolicies)).toMatchObject([{ active: 0 }])
  expect(await db.select().from(restockSettings)).toHaveLength(0)
  expect(await db.select().from(emailTemplates)).toHaveLength(2)
  for (let i = 0; i < 2; i++) {
    await receiveEvent(env, event(merge, "shop/redact", now + 1))
  }
  expect(await db.select().from(mergePolicies)).toHaveLength(0)
  expect(await db.select().from(emailTemplates)).toMatchObject([{ kind: "back-in-stock" }])
  expect(await db.select().from(emailIdentities)).toHaveLength(1)
  expect(await db.select().from(deliveryWindows)).toMatchObject([{ feature: appKey(restock, "test") }])
  expect(await db.select().from(restockRequests)).toHaveLength(1)
  expect(await accessToken(restock, shop)).toBe("stock")
  await receiveEvent(env, event(stock, "shop/redact", now + 2))
  expect(await db.select().from(restockRequests)).toHaveLength(0)
  expect(await db.select().from(emailTemplates)).toHaveLength(0)
  expect(await db.select().from(emailIdentities)).toHaveLength(0)
  expect(await db.select().from(deliveryWindows)).toHaveLength(0)
  expect(await db.select().from(appInstallations)).toHaveLength(0)
})

it("rejects stale cleanup after reinstall and preserves the other app's active work", async () => {
  const { env, db, orders, restock, now } = await installed()
  await receiveEvent(env, event(stock, "app/uninstalled", now))
  expect(await db.select().from(restockSettings)).toMatchObject([{ enabled: false, review: true }])
  expect(await db.select().from(mergePolicies)).toMatchObject([{ active: 1 }])
  vi.useFakeTimers()
  vi.setSystemTime(now + 2000)
  expect((await handle(request(stock), env)).status).toBe(204)
  vi.spyOn(console, "warn").mockReturnValue()
  await receiveEvent(env, event(stock, "shop/redact", now + 1000))
  await receiveEvent(env, event(stock, "app/uninstalled", now))
  expect(await accessToken(restock, shop)).toBe("stock")
  expect(await accessToken(orders, shop)).toBe("merge")
  expect(await db.select().from(restockRequests)).toHaveLength(1)
})

it("keeps a failed final sender cleanup retryable and blocks a concurrent new installation until it succeeds", async () => {
  const { env, db, api, now } = await installed()
  await db
    .insert(senders)
    .values({ shop, domain: "mail.example.test", resendDomainId: "sender-id", createdAt: new Date() })
  await receiveEvent(env, event(stock, "shop/redact", now))
  expect(await db.select().from(senders)).toHaveLength(1)
  const final = event(merge, "shop/redact", now)
  api.mockResolvedValueOnce(new Response(null, { status: 500 }))
  await expect(receiveEvent(env, final)).rejects.toThrow("The shop/redact event")
  expect((await handle(request(stock), env)).status).toBe(503)
  expect(await db.select().from(emailIdentities)).toHaveLength(1)
  api
    .mockResolvedValueOnce(
      Response.json({ id: "sender-id", name: "mail.example.test", status: "verified", records: [] })
    )
    .mockResolvedValueOnce(Response.json({ id: "sender-id" }))
  await receiveEvent(env, final)
  expect(await db.select().from(senders)).toHaveLength(0)
  expect(await db.select().from(appInstallations)).toHaveLength(0)
  expect((await handle(request(stock), env)).status).toBe(204)
})

it("does not let an independent event remove a suite token", async () => {
  const env = await testEnv()
  const previous = await accessToken(env, shop)
  expect(previous).toBeTruthy()
  await expect(receiveEvent(env, event(merge, "app/uninstalled", Date.now()))).rejects.toThrow(
    "The app/uninstalled event"
  )
  expect(await accessToken(env, shop)).toBe(previous)
})

it("uses independent sweep checkpoints and the corresponding client for each admin shell", async () => {
  const { env, orders, restock, now } = await installed()
  const served: string[] = []
  const assets = {
    fetch: async () =>
      new Response('<head><meta name="shopify-api-key" content="suite"><title>Merchant Kit</title></head>', {
        headers: { "content-type": "text/html", etag: "suite" }
      })
  }
  await Promise.all(
    [orders, restock].map((owner) =>
      sweepShops(owner, "daily", now, true, async (domain) => {
        const token = await accessToken(owner, domain)
        if (token) {
          served.push(token)
        }
      })
    )
  )
  expect(served.sort()).toEqual(["merge", "stock"])
  for (const app of [merge, stock]) {
    const page = await handle(new Request(app.origin + "/"), { ...env, ASSETS: assets })
    expect(page.headers.has("etag")).toBe(false)
    const html = await page.text()
    expect(html).not.toContain("Merchant Kit")
    expect(html).not.toContain(app.secret)
    expect(html).toContain('name="app-handle" content="' + (app.handle ?? app.feature) + '"')
    expect(html).toContain('name="app-feature" content="' + app.feature + '"')
    expect(html).toContain('<head><meta name="shopify-api-key" content="' + app.clientId + '">')
  }
})

it("assigns shared cleanup once when two applications are redacted together", async () => {
  const { env, api, db, now } = await installed()
  await db
    .insert(senders)
    .values({ shop, domain: "mail.example.test", resendDomainId: "sender-id", createdAt: new Date() })
  api
    .mockResolvedValueOnce(
      Response.json({ id: "sender-id", name: "mail.example.test", status: "verified", records: [] })
    )
    .mockResolvedValueOnce(Response.json({ id: "sender-id" }))
  await Promise.all([merge, stock].map((app) => receiveEvent(env, event(app, "shop/redact", now))))
  expect(api.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(1)
  expect(await db.select().from(appInstallations)).toEqual([])
  expect(await db.select().from(senders)).toEqual([])
  expect(await db.select().from(emailIdentities)).toEqual([])
})
