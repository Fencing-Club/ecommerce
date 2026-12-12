import { createHmac } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import worker, { type Env, handle } from "../src/index"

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

/** The embedded admin's built files: a script, and the one HTML page every other path gets. */
const adminFiles = {
  async fetch(request: Request) {
    if (new URL(request.url).pathname === "/assets/main.js") {
      return new Response("export {}", { headers: { "content-type": "text/javascript" } })
    }
    return new Response("<!doctype html>", { headers: { "content-type": "text/html" } })
  }
}

beforeEach(() => {
  env = { ASSETS: adminFiles, TOKENS: memoryStore(), SHOPIFY_CLIENT_ID: clientId, SHOPIFY_CLIENT_SECRET: secret }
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

/** A webhook as Shopify sends it, signed with the app's secret unless another is given. */
const webhook = (topic: string, signingSecret = secret) => {
  const body = JSON.stringify({ admin_graphql_api_id: "gid://shopify/DiscountAutomaticNode/1" })
  return handle(
    new Request("https://sync.example/webhooks", {
      method: "POST",
      body,
      headers: {
        "x-shopify-topic": topic,
        "x-shopify-shop-domain": shop,
        "x-shopify-hmac-sha256": createHmac("sha256", signingSecret).update(body).digest("base64")
      }
    }),
    env
  )
}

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

describe("webhooks", () => {
  it("rebuilds the storefront copy when a discount changes", async () => {
    await connect(idToken())
    expect((await webhook("discounts/update")).status).toBe(200)
    expect(copiedTitles()).toEqual(["Small parts"])
    shopify.state.discountTitle = "Small parts sale"
    expect((await webhook("discounts/delete")).status).toBe(200)
    expect(copiedTitles()).toEqual(["Small parts sale"])
  })

  it("renews an expired access token first", async () => {
    await connect(idToken())
    vi.useFakeTimers({ now: Date.now() + 2 * hour, toFake: ["Date"] })
    expect((await webhook("discounts/create")).status).toBe(200)
    expect(shopify.state.tokenRequests.at(-1)).toBe("refresh_token")
    expect(copiedTitles()).toEqual(["Small parts"])
  })

  it("refuses a webhook Shopify didn't sign", async () => {
    await connect(idToken())
    expect((await webhook("discounts/update", "other-secret")).status).toBe(401)
    expect(shopify.state.storefrontCopy).toBeUndefined()
  })

  it("leaves a shop that never connected alone", async () => {
    expect((await webhook("discounts/update")).status).toBe(200)
    expect(shopify.fetch).not.toHaveBeenCalled()
  })

  it("asks Shopify to send the webhook again when the rebuild fails", async () => {
    await connect(idToken())
    shopify.state.accessTokens.clear()
    expect((await webhook("discounts/update")).status).toBe(500)
  })

  it.each(["app/uninstalled", "shop/redact"])("forgets the shop on %s", async (topic) => {
    await connect(idToken())
    expect((await webhook(topic)).status).toBe(200)
    expect((await webhook("discounts/update")).status).toBe(200)
    expect(shopify.state.storefrontCopy).toBeUndefined()
  })

  it.each(["customers/data_request", "customers/redact"])("answers %s, as it keeps no customer data", async (topic) => {
    expect((await webhook(topic)).status).toBe(200)
    expect(shopify.fetch).not.toHaveBeenCalled()
  })
})

describe("the embedded admin", () => {
  const page = (path: string) => handle(new Request(`https://sync.example${path}`), env)

  it("lets only the shop's own admin frame its pages", async () => {
    const response = await page(`/?shop=${shop}&host=abc&embedded=1`)
    expect(await response.text()).toBe("<!doctype html>")
    expect(response.headers.get("content-security-policy")).toBe(
      `frame-ancestors https://${shop} https://admin.shopify.com;`
    )
  })

  it("serves every page path the app's one page", async () => {
    const response = await page(`/back-in-stock?shop=${shop}`)
    expect(response.headers.get("content-type")).toBe("text/html")
    expect(response.headers.get("content-security-policy")).toContain(`https://${shop}`)
  })

  it("leaves out a shop param that isn't a shop", async () => {
    const response = await page("/?shop=evil.example")
    expect(response.headers.get("content-security-policy")).toBe("frame-ancestors https://admin.shopify.com;")
  })

  it("serves scripts as they are", async () => {
    const response = await page("/assets/main.js")
    expect(response.headers.get("content-security-policy")).toBeNull()
  })
})

describe("the daily run", () => {
  it("rebuilds every connected shop's copy with a renewed token", async () => {
    await connect(idToken())
    vi.useFakeTimers({ now: Date.now() + 25 * hour, toFake: ["Date"] })
    const pending: Promise<unknown>[] = []
    worker.scheduled({}, env, { waitUntil: (promise) => pending.push(promise) })
    await Promise.all(pending)
    expect(shopify.state.tokenRequests.at(-1)).toBe("refresh_token")
    expect(copiedTitles()).toEqual(["Small parts"])
  })
})
