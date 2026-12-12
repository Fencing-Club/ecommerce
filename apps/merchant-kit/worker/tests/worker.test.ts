import { createHmac } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import worker, { type Env, handle, receiveEvent } from "../src/index"
import { type QueueMessage, readQueue } from "../src/queue"

const clientId = "client-id"
const secret = "client-secret"
const shop = "fencing-test.myshopify.com"
const hour = 60 * 60 * 1000

/** A Workers KV namespace in memory. */
function memoryStore() {
  const values = new Map<string, string>()
  return {
    values,
    async get(key: string) {
      const value = values.get(key)
      return value === undefined ? null : JSON.parse(value)
    },
    async put(key: string, value: string) {
      values.set(key, value)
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

let env: Env & { TOKENS: ReturnType<typeof memoryStore> }

const base64Url = (text: string) => Buffer.from(text).toString("base64url")

/** An admin ID token as Shopify signs it, for the shop, valid for a minute from now. */
function idToken(claims: Record<string, unknown> = {}, signingSecret = secret) {
  const seconds = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }))
  const payload = base64Url(
    JSON.stringify({
      iss: `https://${shop}/admin`,
      dest: `https://${shop}`,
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

/** A shop on Shopify with one Bundle and save offer, its token endpoint, and the storefront copy the Worker writes. */
function fakeShopify() {
  const state = {
    accessTokens: new Set<string>(),
    refreshTokens: new Set<string>(),
    issued: 0,
    tokenRequests: [] as string[],
    discountTitle: "Small parts",
    storefrontCopy: undefined as unknown
  }
  const issue = () => {
    state.issued += 1
    const token = { access_token: `access-${state.issued}`, refresh_token: `refresh-${state.issued}` }
    state.accessTokens.add(token.access_token)
    state.refreshTokens.add(token.refresh_token)
    return Response.json({ ...token, scope: "write_discounts", expires_in: 3600, refresh_token_expires_in: 7776000 })
  }
  const discountNode = () => ({
    id: "gid://shopify/DiscountAutomaticNode/1",
    configuration: {
      jsonValue: {
        packs: [{ quantity: 3, percent: 10 }],
        count: "product",
        defaultQuantity: null,
        popularQuantity: null,
        includeCollectionIds: [],
        includeProductIds: ["gid://shopify/Product/456"],
        excludeCollectionIds: [],
        excludeProductIds: []
      }
    },
    discount: {
      __typename: "DiscountAutomaticApp",
      discountId: "gid://shopify/DiscountAutomaticApp/1",
      title: state.discountTitle,
      status: "ACTIVE",
      startsAt: "2026-12-01T00:00:00Z",
      endsAt: null,
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
      asyncUsageCount: 0,
      appDiscountType: { functionId: "function" },
      combinesWith: { shippingDiscounts: true, orderDiscounts: false }
    }
  })
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const url = String(input)
    if (url === `https://${shop}/admin/oauth/access_token`) {
      const params = new URLSearchParams(String(init?.body))
      state.tokenRequests.push(params.get("grant_type") ?? "")
      const known = params.get("client_id") === clientId && params.get("client_secret") === secret
      if (known && params.get("grant_type") === "urn:ietf:params:oauth:grant-type:token-exchange") {
        return issue()
      }
      if (
        known &&
        params.get("grant_type") === "refresh_token" &&
        state.refreshTokens.has(params.get("refresh_token")!)
      ) {
        return issue()
      }
      return Response.json({ error: "invalid_grant" }, { status: 400 })
    }
    if (url === `https://${shop}/admin/api/2026-10/graphql.json`) {
      if (!state.accessTokens.has(new Headers(init?.headers).get("x-shopify-access-token") ?? "")) {
        return new Response(null, { status: 401 })
      }
      const { query, variables } = JSON.parse(String(init?.body))
      if (query.includes("query BundleDiscounts")) {
        return Response.json({
          data: { discountNodes: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [discountNode()] } }
        })
      }
      if (query.includes("query ShopBundleOffers")) {
        const bundleOffers = state.storefrontCopy === undefined ? null : { jsonValue: state.storefrontCopy }
        return Response.json({ data: { shop: { id: "gid://shopify/Shop/1", bundleOffers } } })
      }
      if (query.includes("mutation SetBundleOffers")) {
        state.storefrontCopy = JSON.parse(variables.metafields[0].value)
        return Response.json({ data: { metafieldsSet: { userErrors: [] } } })
      }
    }
    return new Response(null, { status: 404 })
  })
  return { state, fetch }
}

let shopify: ReturnType<typeof fakeShopify>

beforeEach(() => {
  env = { TOKENS: memoryStore(), SHOPIFY_CLIENT_ID: clientId, SHOPIFY_CLIENT_SECRET: secret }
  shopify = fakeShopify()
  vi.stubGlobal("fetch", shopify.fetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const connect = (token: string | null) =>
  handle(
    new Request("https://sync.example/connect", {
      method: "POST",
      headers: token === null ? {} : { authorization: `Bearer ${token}` }
    }),
    env
  )

/** A Shopify event as it arrives in the queue: the EventBridge event, with the webhook's headers as metadata. */
const eventMessage = (topic: string, eventShop = shop) =>
  JSON.stringify({
    version: "0",
    id: "4fd0f0e8-0000-0000-0000-000000000000",
    "detail-type": "shopifyWebhook",
    source: "aws.partner/shopify.com/459324915713/merchant-kit",
    detail: {
      payload: { admin_graphql_api_id: "gid://shopify/DiscountAutomaticNode/1" },
      metadata: {
        "Content-Type": "application/json",
        "X-Shopify-Topic": topic,
        "X-Shopify-Shop-Domain": eventShop,
        "X-Shopify-API-Version": "2026-10",
        "X-Shopify-Webhook-Id": "b54557e4-0000-0000-0000-000000000000"
      }
    }
  })

const event = (topic: string) => receiveEvent(env, eventMessage(topic))

const copiedTitles = () =>
  Array.isArray(shopify.state.storefrontCopy) ? shopify.state.storefrontCopy.map((offer) => offer.title) : undefined

describe("connecting a shop", () => {
  it("lets the admin's extensions call it", async () => {
    const response = await handle(new Request("https://sync.example/connect", { method: "OPTIONS" }), env)
    expect(response.headers.get("access-control-allow-origin")).toBe("https://extensions.shopifycdn.com")
    expect(response.headers.get("access-control-allow-headers")).toBe("authorization")
  })

  it("swaps the admin's ID token for the shop's offline token", async () => {
    expect((await connect(idToken())).status).toBe(204)
    expect(shopify.state.tokenRequests).toEqual(["urn:ietf:params:oauth:grant-type:token-exchange"])
    expect(await connect(idToken())).toHaveProperty("status", 204)
    expect(shopify.state.tokenRequests).toHaveLength(1)
  })

  it.each([
    ["no token", null],
    ["a token signed with another secret", idToken({}, "other-secret")],
    ["an expired token", idToken({ exp: Math.floor(Date.now() / 1000) - 60 })],
    ["a token for another app", idToken({ aud: "other-app" })],
    ["a token whose shop and issuer disagree", idToken({ iss: "https://other.myshopify.com/admin" })],
    [
      "a token for a domain that isn't a shop",
      idToken({ dest: "https://example.com", iss: "https://example.com/admin" })
    ]
  ])("refuses %s", async (_name, token) => {
    expect((await connect(token)).status).toBe(401)
    expect(shopify.state.tokenRequests).toEqual([])
  })
})

describe("events", () => {
  it("rebuilds the storefront copy when a discount changes", async () => {
    await connect(idToken())
    await event("discounts/update")
    expect(copiedTitles()).toEqual(["Small parts"])
    shopify.state.discountTitle = "Small parts sale"
    await event("discounts/delete")
    expect(copiedTitles()).toEqual(["Small parts sale"])
  })

  it("renews an expired access token first", async () => {
    await connect(idToken())
    vi.useFakeTimers({ now: Date.now() + 2 * hour, toFake: ["Date"] })
    await event("discounts/create")
    expect(shopify.state.tokenRequests.at(-1)).toBe("refresh_token")
    expect(copiedTitles()).toEqual(["Small parts"])
  })

  it("leaves a shop that never connected alone", async () => {
    await event("discounts/update")
    expect(shopify.fetch).not.toHaveBeenCalled()
  })

  it("fails when the rebuild fails, so the event stays in the queue", async () => {
    await connect(idToken())
    shopify.state.accessTokens.clear()
    await expect(event("discounts/update")).rejects.toThrow(`The discounts/update event for ${shop} failed`)
  })

  it.each(["app/uninstalled", "shop/redact"])("forgets the shop on %s", async (topic) => {
    await connect(idToken())
    await event(topic)
    await event("discounts/update")
    expect(shopify.state.storefrontCopy).toBeUndefined()
  })

  it.each(["customers/data_request", "customers/redact"])(
    "needs nothing for %s, as it keeps no customer data",
    async (topic) => {
      await event(topic)
      expect(shopify.fetch).not.toHaveBeenCalled()
    }
  )

  it.each([
    ["a message that isn't JSON", "not json"],
    ["an event without Shopify's metadata", JSON.stringify({ detail: { payload: {} } })],
    ["an event for a domain that isn't a shop", eventMessage("discounts/update", "example.com")]
  ])("drops %s", async (_name, body) => {
    await connect(idToken())
    await expect(receiveEvent(env, body)).resolves.toBeUndefined()
    expect(shopify.state.storefrontCopy).toBeUndefined()
  })
})

/** A queue holding messages; each read takes up to 10 of them, as SQS does. */
function memoryQueue(bodies: string[]) {
  const waiting: QueueMessage[] = bodies.map((body, index) => ({ body, handle: `handle-${index}` }))
  const removed: string[] = []
  return {
    removed,
    waiting,
    async receive() {
      return waiting.splice(0, 10)
    },
    async remove(handle: string) {
      removed.push(handle)
    }
  }
}

/** Handles a message by doing nothing with it, as a Worker that handled it would. */
const handled = () => Promise.resolve()

describe("reading the queue", () => {
  it("removes each message once it's handled", async () => {
    const queue = memoryQueue(["a", "b"])
    expect(await readQueue(queue, handled)).toBe(2)
    expect(queue.removed).toEqual(["handle-0", "handle-1"])
  })

  it("leaves a message that fails in the queue and handles the rest", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue()
    const queue = memoryQueue(["a", "fails", "c"])
    await readQueue(queue, async (body) => {
      if (body === "fails") {
        throw new Error("Shopify is down")
      }
    })
    expect(queue.removed).toEqual(["handle-0", "handle-2"])
    expect(logged).toHaveBeenCalledOnce()
  })

  it("reads a burst in batches, up to 100 messages a run", async () => {
    const queue = memoryQueue(Array.from({ length: 105 }, (_, index) => String(index)))
    expect(await readQueue(queue, handled)).toBe(100)
    expect(queue.waiting).toHaveLength(5)
  })
})

describe("the daily run", () => {
  it("rebuilds every connected shop's copy with a renewed token", async () => {
    await connect(idToken())
    vi.useFakeTimers({ now: Date.now() + 25 * hour, toFake: ["Date"] })
    const pending: Promise<unknown>[] = []
    worker.scheduled({ cron: "17 9 * * *" }, env, { waitUntil: (promise) => pending.push(promise) })
    await Promise.all(pending)
    expect(shopify.state.tokenRequests.at(-1)).toBe("refresh_token")
    expect(copiedTitles()).toEqual(["Small parts"])
  })
})
