import { afterEach, expect, it, vi } from "vitest"
import { database } from "../src/db"
import { restockRequests, restockSettings, structuredDataChecks, structuredDataSettings } from "../src/db/schema"
import { handle, receiveEvent } from "../src/index"
import { accessToken, connectShop } from "../src/shopify"
import { eventMessage, idToken, otherShop, proxyCall, shop, testEnv } from "./fakes"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const event = (topic: string, when: number, payload: unknown = {}) => {
  const message = JSON.parse(eventMessage(topic, payload))
  message.detail.metadata["X-Shopify-Triggered-At"] = new Date(when).toISOString()
  return JSON.stringify(message)
}
const token = (access: string) =>
  Response.json({
    access_token: access,
    expires_in: 3600,
    refresh_token: access + "-refresh",
    refresh_token_expires_in: 7776000
  })
async function requests(env: Awaited<ReturnType<typeof testEnv>>) {
  const db = database(env)
  for (const domain of [shop, otherShop]) {
    await db.insert(restockRequests).values({
      shop: domain,
      productId: "1",
      variantId: "1",
      inventoryItemId: "1",
      email: "buyer@example.test",
      requestedAt: new Date()
    })
    await db.insert(structuredDataChecks).values({ shop: domain, trigger: "manual", startedAt: new Date() })
  }
  return db
}

it("stops structured data on uninstall, then erases only that store when Shopify redacts it", async () => {
  const env = await testEnv([])
  const api = vi.fn<typeof fetch>().mockResolvedValueOnce(token("old"))
  vi.stubGlobal("fetch", api)
  const now = Date.now()
  await connectShop(env, shop, idToken(), now - 3000)
  const db = await requests(env)
  for (const domain of [shop, otherShop]) {
    await db.insert(structuredDataSettings).values({
      shop: domain,
      alerts: true,
      alertFrequency: "daily",
      storefrontPassword: "test",
      passwordOrigin: "https://" + domain
    })
  }
  const uninstall = event("app/uninstalled", now)
  await receiveEvent(env, uninstall)
  await receiveEvent(env, uninstall)
  await receiveEvent(env, event("themes/publish", now + 1000))
  expect(await accessToken(env, shop)).toBeNull()
  const retained = await db.select().from(structuredDataSettings)
  expect(retained.find((r) => r.shop === shop)).toMatchObject({
    alerts: false,
    storefrontPassword: null,
    passwordOrigin: null
  })
  expect(retained.find((r) => r.shop === otherShop)).toMatchObject({ alerts: true, storefrontPassword: "test" })
  const jobs = await db.select().from(structuredDataChecks)
  expect(jobs.filter((r) => r.shop === shop)).toMatchObject([{ status: "interrupted", finishedAt: expect.any(Date) }])
  await receiveEvent(env, event("shop/redact", now + 48 * 3600000))
  expect(await db.select().from(structuredDataChecks)).toMatchObject([{ shop: otherShop, status: "running" }])
  expect(await db.select().from(structuredDataSettings)).toMatchObject([{ shop: otherShop, alerts: true }])
  expect(api).toHaveBeenCalledTimes(1)
})

it("checks cached access on a rapid reinstall and protects newer jobs from delayed or repeated events", async () => {
  const env = await testEnv([])
  const db = await requests(env)
  const api = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(token("old"))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(token("new"))
  vi.stubGlobal("fetch", api)
  const now = Date.now()
  await connectShop(env, shop, idToken(), now - 3000)
  await connectShop(env, shop, idToken(), now)
  expect(await accessToken(env, shop)).toBe("new")
  expect(api.mock.calls[2]?.[1]?.body?.toString()).toContain("subject_token=")
  expect(await db.select().from(restockSettings)).toMatchObject([{ shop, enabled: false, review: true }])
  await db.insert(structuredDataChecks).values({ shop, trigger: "manual", startedAt: new Date() })
  for (const topic of [
    "app/uninstalled",
    "orders/create",
    "app/uninstalled",
    "shop/redact",
    "themes/publish",
    "collections/delete"
  ]) {
    await receiveEvent(env, event(topic, now - 1500))
  }
  expect(await accessToken(env, shop)).toBe("new")
  expect(api).toHaveBeenCalledTimes(3)
  expect(
    await db
      .select({ shop: structuredDataChecks.shop, status: structuredDataChecks.status })
      .from(structuredDataChecks)
      .orderBy(structuredDataChecks.id)
  ).toEqual([
    { shop, status: "interrupted" },
    { shop: otherShop, status: "running" },
    { shop, status: "running" }
  ])
  expect(await db.select().from(restockRequests)).toHaveLength(2)
  await receiveEvent(env, event("customers/redact", now - 1, { customer: { email: "buyer@example.test" } }))
  expect(await db.select().from(restockRequests)).toMatchObject([{ shop: otherShop }])
})

it("fails closed when Shopify cannot confirm a cached token, without rotating it", async () => {
  const env = await testEnv()
  const api = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 503 }))
  vi.stubGlobal("fetch", api)
  const response = await handle(
    new Request("https://sync.example/connect", { method: "POST", headers: { authorization: "Bearer " + idToken() } }),
    env
  )
  expect(response.status).toBe(503)
  expect(await accessToken(env, shop)).toBe("access-" + shop)
  expect(api).toHaveBeenCalledTimes(1)
})

it.each([true, false])("ignores a superseded credential refresh (success %s)", async (success) => {
  const env = await testEnv([])
  const now = Date.now()
  const pending = Promise.withResolvers<Response>()
  const started = Promise.withResolvers<void>()
  const api = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(token("old"))
    .mockImplementationOnce(() => {
      started.resolve()
      return pending.promise
    })
    .mockResolvedValueOnce(token("new"))
  vi.stubGlobal("fetch", api)
  await connectShop(env, shop, idToken(), now - 7200000)
  const refresh = accessToken(env, shop, now)
  await started.promise
  await receiveEvent(env, event("app/uninstalled", now - 500))
  await connectShop(env, shop, idToken(), now)
  pending.resolve(success ? token("expired") : new Response(null, { status: 400 }))
  expect(await refresh).toBeNull()
  expect(await accessToken(env, shop)).toBe("new")
})

it("validates a different admin token on the first non-Offers route, then reuses only a matching proof", async () => {
  const env = await testEnv([])
  const api = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(token("old"))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(token("new"))
    .mockResolvedValueOnce(Response.json({ data: { currentAppInstallation: { id: "active" } } }))
  const owner = () =>
    Response.json({
      access_token: "staff",
      associated_user: { account_owner: true },
      associated_user_scope: "read_orders"
    })
  const authorization = vi.fn<typeof fetch>(async (input, init) =>
    String(init?.body).includes("online-access-token") ? owner() : api(input, init)
  )
  vi.stubGlobal("fetch", authorization)
  const now = Date.now()
  await connectShop(env, shop, idToken(shop, { jti: "initial" }), now - 500)
  const fresh = idToken(shop, { jti: "reinstall" })
  const visit = () =>
    handle(new Request("https://sync.example/api/sender", { headers: { authorization: "Bearer " + fresh } }), env)
  expect((await visit()).status).toBe(200)
  expect(await accessToken(env, shop)).toBe("new")
  expect((await visit()).status).toBe(200)
  expect(api).toHaveBeenCalledTimes(3)
  expect(authorization).toHaveBeenCalledTimes(5)
  const later = idToken(shop, { jti: "second" })
  await connectShop(env, shop, later, now + 61_000, false)
  await connectShop(env, shop, later, now + 62_000, false)
  expect(api).toHaveBeenCalledTimes(4)
  expect(await env.TOKENS.get("shop:" + shop)).toMatchObject({ verifiedAt: now + 61_000 })
})

it("retains a rejected connection for neither background use nor another staff request", async () => {
  const env = await testEnv()
  const api = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
  vi.stubGlobal("fetch", api)
  await expect(connectShop(env, shop, idToken())).rejects.toThrow("Shopify gave no token")
  expect(await accessToken(env, shop)).toBeNull()
})
it("requires a trusted event time before erasing a shop that reconnected", async () => {
  const env = await testEnv([])
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(token("live")))
  await connectShop(env, shop, idToken())
  const message = JSON.parse(eventMessage("shop/redact", {}))
  delete message.time
  await expect(receiveEvent(env, JSON.stringify(message))).rejects.toThrow("shop/redact")
  expect(await accessToken(env, shop)).toBe("live")
})

it("accepts a custom signed proxy prefix without substituting the configured default", async () => {
  const env = await testEnv()
  const request = { query: { path_prefix: "/tools/club", locale: "fr-CA" } }
  expect((await proxyCall(env, "/rewards-cart", request)).status).toBe(200)
  expect((await proxyCall(env, "/rewards-cart", request, "incorrect-secret")).status).toBe(401)
})
