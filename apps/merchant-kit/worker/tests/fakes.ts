// The world the Worker talks to, in memory: a connected shop's Admin API with its variants, Resend, Workers KV and the
// rate limit, and helpers to call the Worker as the admin and the storefront do, and to hand it Shopify's events.
import { createHmac } from "node:crypto"
import { vi } from "vitest"
import { type Env, handle, receiveEvent } from "../src/index"
import { testDatabase } from "./database"

export const clientId = "client-id"
export const secret = "client-secret"
export const shop = "fencing-test.myshopify.com"
export const otherShop = "other-store.myshopify.com"
export const hour = 60 * 60 * 1000

/** A Workers KV namespace in memory. */
export function memoryStore() {
  const values = new Map<string, string>()
  /** When each value given an `expirationTtl` goes, in milliseconds. */
  const expiries = new Map<string, number>()
  return {
    values,
    async get(key: string) {
      const expiry = expiries.get(key)
      if (expiry !== undefined && expiry <= Date.now()) {
        values.delete(key)
        expiries.delete(key)
      }
      const value = values.get(key)
      return value === undefined ? null : JSON.parse(value)
    },
    async put(key: string, value: string, options?: { expirationTtl: number }) {
      values.set(key, value)
      if (options) {
        expiries.set(key, Date.now() + options.expirationTtl * 1000)
      } else {
        expiries.delete(key)
      }
    },
    async delete(key: string) {
      values.delete(key)
    },
    async list({ prefix }: { prefix: string }) {
      return {
        keys: [...values.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({ name })),
        list_complete: true
      }
    }
  }
}

/** A variant on the fake shop, in the shape the Admin API answers with. */
export type FakeVariant = {
  id: string
  title: string
  price: string
  sellableOnlineQuantity: number
  tracked: boolean
  inventoryItemId: string
  productId: string
  productTitle: string
  status: "ACTIVE" | "ARCHIVED" | "DRAFT"
  publishedAt: string | null
  onlineStoreUrl: string | null
  onlineStorePreviewUrl: string | null
}

export const variant = (number: number, changes: Partial<FakeVariant> = {}): FakeVariant => ({
  id: `gid://shopify/ProductVariant/${number}`,
  title: "Medium",
  price: "45.00",
  sellableOnlineQuantity: 0,
  tracked: true,
  inventoryItemId: `gid://shopify/InventoryItem/${number}`,
  productId: `gid://shopify/Product/${number}`,
  productTitle: "Kids Sword",
  status: "ACTIVE",
  publishedAt: "2026-01-05T10:00:00Z",
  onlineStoreUrl: `https://fencing.test/products/item-${number}`,
  onlineStorePreviewUrl: `https://fencing-test.myshopify.com/products/item-${number}`,
  ...changes
})

const adminNode = (found: FakeVariant) => ({
  id: found.id,
  title: found.title,
  price: found.price,
  sellableOnlineQuantity: found.sellableOnlineQuantity,
  media: { nodes: [] },
  inventoryItem: { tracked: found.tracked },
  product: {
    id: found.productId,
    title: found.productTitle,
    status: found.status,
    publishedAt: found.publishedAt,
    onlineStoreUrl: found.onlineStoreUrl,
    onlineStorePreviewUrl: found.onlineStorePreviewUrl,
    featuredMedia: { preview: { image: { url: "https://cdn.test/sword.jpg" } } }
  }
})

/** An order as the Admin API answers it, with the fields the vacation email reads. */
export type FakeOrder = {
  id: string
  name: string
  createdAt: string
  email: string | null
  statusPageUrl: string
  requiresShipping: boolean
  subtotalLineItemsQuantity: number
  billingAddress: { firstName: string | null } | null
  shippingAddress: { firstName: string | null } | null
  totalPriceSet: { presentmentMoney: { amount: string; currencyCode: string } }
}

/** An email Resend took, as the Worker sent it. */
export type SentEmail = {
  from: string
  to: string[]
  reply_to?: string
  subject: string
  html: string
  headers?: Record<string, string>
}

/** The shop's Admin API with its variants, and Resend with its domains and the email it took. */
export function fakeWorld() {
  const state = {
    variants: new Map<string, FakeVariant>(),
    domains: new Map<string, { name: string; status: string }>(),
    sent: [] as SentEmail[],
    batches: [] as { key: string | null; emails: SentEmail[] }[],
    /** Makes Resend answer every batch with this status, as when it's down. */
    resendStatus: null as number | null,
    adminQueries: 0,
    /** The shop's `$app:vacation` metafield value, or null when it has none. */
    vacation: null as unknown,
    /** The shop's orders by ID, newest first, as the vacation email and its preview read them. */
    orders: new Map<string, FakeOrder>(),
    /** How often an order's customer details were read for the vacation email. */
    orderReads: 0
  }
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const url = String(input)
    const method = init?.method ?? "GET"
    if (url === `https://${shop}/admin/api/2026-10/graphql.json`) {
      state.adminQueries += 1
      const { query, variables } = JSON.parse(String(init?.body))
      if (query.includes("query RestockVariant(")) {
        const found = state.variants.get(variables.id)
        const productVariant = found && {
          id: found.id,
          product: { id: found.productId },
          inventoryItem: { id: found.inventoryItemId }
        }
        return Response.json({ data: { productVariant: productVariant ?? null } })
      }
      const vacationStore = {
        name: "Fencing Test",
        email: "owner@fencing.test",
        contactEmail: "help@fencing.test",
        currencyCode: "USD",
        ianaTimezone: "America/Los_Angeles",
        primaryDomain: { url: "https://fencing.test" },
        vacation: state.vacation === null ? null : { jsonValue: state.vacation }
      }
      if (query.includes("query VacationEmailStore")) {
        return Response.json({ data: { shop: vacationStore } })
      }
      if (query.includes("query VacationRecentOrders")) {
        const nodes = [...state.orders.values()].map(({ id, name, createdAt }) => ({ id, name, createdAt }))
        return Response.json({ data: { shop: { ianaTimezone: vacationStore.ianaTimezone }, orders: { nodes } } })
      }
      if (query.includes("query VacationOrderCheck(")) {
        const order = state.orders.get(variables.id)
        const shopCheck = { ianaTimezone: vacationStore.ianaTimezone, vacation: vacationStore.vacation }
        return Response.json({ data: { shop: shopCheck, order: order ? { createdAt: order.createdAt } : null } })
      }
      if (query.includes("query VacationEmailOrder(")) {
        state.orderReads += 1
        return Response.json({ data: { shop: vacationStore, order: state.orders.get(variables.id) ?? null } })
      }
      if (query.includes("query OrderGifts(") || query.includes("query RewardsOrder(")) {
        // A new order's gifts and rewards, which this Shopify knows nothing of.
        return Response.json({ data: { shop: { currencyCode: "USD", rewardsSettings: null }, order: null } })
      }
      if (query.includes("query RestockVariants(")) {
        const nodes = variables.ids.map((id: string) => {
          const found = state.variants.get(id)
          return found ? adminNode(found) : null
        })
        const shopInfo = {
          name: "Fencing Test",
          email: "owner@fencing.test",
          contactEmail: "help@fencing.test",
          currencyCode: "USD",
          primaryDomain: { url: "https://fencing.test" }
        }
        return Response.json({ data: { shop: shopInfo, nodes } })
      }
    }
    if (url.startsWith("https://api.resend.com/")) {
      return resend(url.slice("https://api.resend.com".length), method, init)
    }
    return new Response(null, { status: 404 })
  })

  function resend(path: string, method: string, init?: RequestInit) {
    const records = [{ record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=key", status: "pending" }]
    if (path === "/domains" && method === "POST") {
      const { name, open_tracking, click_tracking } = JSON.parse(String(init?.body))
      if ([...state.domains.values()].some((domain) => domain.name === name)) {
        return Response.json({ message: "This domain is already registered." }, { status: 403 })
      }
      if (open_tracking !== false || click_tracking !== false) {
        return Response.json({ message: "Tracking must be off" }, { status: 422 })
      }
      const id = `domain-${state.domains.size + 1}`
      state.domains.set(id, { name, status: "not_started" })
      return Response.json({ id, name, status: "not_started", records })
    }
    const domainId = path.match(/^\/domains\/([^/]+)/)?.[1] ?? ""
    const domain = state.domains.get(domainId)
    if (path.startsWith("/domains/") && !domain) {
      return Response.json({ message: "Domain not found" }, { status: 404 })
    }
    if (domain && path.endsWith("/verify") && method === "POST") {
      return Response.json({ object: "domain", id: domainId })
    }
    if (domain && method === "GET") {
      return Response.json({ id: domainId, name: domain.name, status: domain.status, records })
    }
    if (domain && method === "DELETE") {
      state.domains.delete(domainId)
      return Response.json({ object: "domain", id: domainId, deleted: true })
    }
    if (path === "/emails/batch" && method === "POST") {
      if (state.resendStatus) {
        return Response.json({ message: "Resend is unavailable" }, { status: state.resendStatus })
      }
      const emails: SentEmail[] = JSON.parse(String(init?.body))
      if (emails.some((email) => email.to.some((to) => to.includes("bounce")))) {
        return Response.json({ message: "Invalid `to` field." }, { status: 422 })
      }
      const key = new Headers(init?.headers).get("idempotency-key")
      // Like Resend, a key used again sends nothing: with the same body it answers as before, with another it refuses.
      const earlier = state.batches.find((batch) => key !== null && batch.key === key)
      if (earlier) {
        return JSON.stringify(earlier.emails) === JSON.stringify(emails)
          ? Response.json({ data: emails.map((_, index) => ({ id: `email-${index}` })) })
          : Response.json({ message: "This idempotency key has been used with another request body." }, { status: 409 })
      }
      state.batches.push({ key, emails })
      state.sent.push(...emails)
      return Response.json({ data: emails.map((_, index) => ({ id: `email-${index}` })) })
    }
    return new Response(null, { status: 404 })
  }

  return { state, fetch }
}

/** The structured data checks' queue, keeping what was sent so a test can run it. */
export function memoryChecks() {
  const messages: { shop: string; checkId: number }[] = []
  /** The delay each message was sent with, in seconds, in the order they were sent. */
  const delays: (number | undefined)[] = []
  return {
    messages,
    delays,
    async send(message: { shop: string; checkId: number }, options?: { delaySeconds?: number }) {
      messages.push(message)
      delays.push(options?.delaySeconds)
    }
  }
}

/** The rate limit binding, letting through the first `limit` calls for each key. */
export function fakeRateLimit(limit = 5) {
  const calls = new Map<string, number>()
  return {
    async limit({ key }: { key: string }) {
      calls.set(key, (calls.get(key) ?? 0) + 1)
      return { success: (calls.get(key) ?? 0) <= limit }
    }
  }
}

/** The embedded admin's built files: a script, and the one HTML page every other path gets. */
export const adminFiles = {
  async fetch(request: Request) {
    if (new URL(request.url).pathname === "/assets/main.js") {
      return new Response("export {}", { headers: { "content-type": "text/javascript" } })
    }
    return new Response("<!doctype html>", { headers: { "content-type": "text/html" } })
  }
}

/** The app's own address, which a shop's email comes from until it verifies a domain. */
export const defaultSender = "noreply@mail.app.test"

/** A Worker environment with a fresh database, and the shops given connected with tokens good for a day. */
export async function testEnv(connected: string[] = [shop]) {
  const tokens = memoryStore()
  for (const each of connected) {
    await tokens.put(
      `shop:${each}`,
      JSON.stringify({
        accessToken: `access-${each}`,
        accessTokenExpiresAt: Date.now() + 24 * hour,
        refreshToken: `refresh-${each}`,
        refreshTokenExpiresAt: Date.now() + 90 * 24 * hour
      })
    )
  }
  const database = await testDatabase()
  const env = {
    ASSETS: adminFiles,
    TOKENS: tokens,
    DATA: database,
    SIGNUP_LIMIT: fakeRateLimit(),
    CHECKS: memoryChecks(),
    SHOPIFY_CLIENT_ID: clientId,
    SHOPIFY_CLIENT_SECRET: secret,
    RESEND_API_KEY: "resend-key",
    DEFAULT_SENDER: defaultSender,
    GOOGLE_CLIENT_ID: "google-client",
    GOOGLE_CLIENT_SECRET: "google-secret",
    GOOGLE_SIGN_IN_ORIGIN: "https://sign-in.test"
  } satisfies Env
  return env
}

const base64Url = (text: string) => Buffer.from(text).toString("base64url")

/** An admin ID token as Shopify signs it for a shop, valid for a minute from now. */
export function idToken(forShop = shop, claims: Record<string, unknown> = {}, signingSecret = secret) {
  const seconds = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }))
  const payload = base64Url(
    JSON.stringify({
      iss: `https://${forShop}/admin`,
      dest: `https://${forShop}`,
      aud: clientId,
      sub: "42",
      exp: seconds + 60,
      nbf: seconds - 1,
      iat: seconds - 1,
      ...claims
    })
  )
  const signature = createHmac("sha256", signingSecret).update(`${header}.${payload}`).digest("base64url")
  return `${header}.${payload}.${signature}`
}

/** Work the Worker hands on after answering, kept so a test can wait for it. */
export function workContext() {
  const pending: Promise<unknown>[] = []
  return {
    waitUntil: (promise: Promise<unknown>) => void pending.push(promise),
    settled: () => Promise.all(pending)
  }
}

/** A call from the embedded admin, with the shop's ID token. */
export const adminCall = (env: Env, path: string, init: { method?: string; body?: unknown } = {}, forShop = shop) =>
  handle(
    new Request(`https://worker.test/api${path}`, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${idToken(forShop)}`, "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body)
    }),
    env
  )

/** A storefront request through the app proxy, signed the way Shopify signs it unless another secret is given. */
export function proxyCall(
  env: Env,
  path: string,
  init: { method?: string; body?: BodyInit; type?: string; query?: Record<string, string> } = {},
  signingSecret = secret
) {
  const params = new URLSearchParams({
    shop,
    logged_in_customer_id: "",
    path_prefix: "/apps/merchant-kit",
    timestamp: String(Math.floor(Date.now() / 1000)),
    ...init.query
  })
  const message = [...params.keys()]
    .sort()
    .map((key) => `${key}=${params.getAll(key).join(",")}`)
    .join("")
  params.set("signature", createHmac("sha256", signingSecret).update(message).digest("hex"))
  return handle(
    new Request(`https://worker.test/proxy${path}?${params}`, {
      method: init.method ?? "GET",
      headers: init.type ? { "content-type": init.type } : {},
      body: init.body
    }),
    env
  )
}

/** A Shopify event as it arrives in the queue: the EventBridge event, with the webhook's headers as metadata. */
export const eventMessage = (topic: string, payload: unknown, forShop = shop) =>
  JSON.stringify({
    version: "0",
    id: "4fd0f0e8-0000-0000-0000-000000000000",
    "detail-type": "shopifyWebhook",
    source: "aws.partner/shopify.com/459324915713/merchant-kit",
    detail: {
      payload,
      metadata: {
        "Content-Type": "application/json",
        "X-Shopify-Topic": topic,
        "X-Shopify-Shop-Domain": forShop,
        "X-Shopify-API-Version": "2026-10",
        "X-Shopify-Webhook-Id": "b54557e4-0000-0000-0000-000000000000"
      }
    }
  })

/** Hands the Worker a Shopify event from the queue. */
export const eventCall = (env: Env, topic: string, payload: unknown, forShop = shop) =>
  receiveEvent(env, eventMessage(topic, payload, forShop))
