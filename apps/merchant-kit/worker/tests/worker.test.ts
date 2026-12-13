import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import worker, { dailyCron, type Env, everyMinute, handle, receiveEvent } from "../src/index"
import { type QueueMessage, readQueue } from "../src/queue"
import { testDatabase } from "./database"
import {
  adminCall,
  adminFiles,
  clientId,
  eventMessage,
  fakeRateLimit,
  hour,
  memoryChecks,
  memoryStore,
  secret,
  shop,
  idToken as signedIdToken
} from "./fakes"

let env: Env & { TOKENS: ReturnType<typeof memoryStore> }

/** An admin ID token as Shopify signs it, for the shop, valid for a minute from now. */
const idToken = (claims: Record<string, unknown> = {}, signingSecret = secret) =>
  signedIdToken(shop, claims, signingSecret)

/**
 * The live storefront's pages, as a visitor fetches them. A store behind a password sends each to /password, and
 * `busy` counts the requests Shopify answers with 429 before it answers again.
 */
type Storefront = { password: boolean; home: string; product: string; busy: number }

function storefrontPage(storefront: Storefront, url: string) {
  const { pathname } = new URL(url)
  const served = (body: BodyInit, finalUrl: string, status = 200) =>
    Object.defineProperty(new Response(body, { status }), "url", { value: finalUrl })
  if (storefront.busy > 0) {
    storefront.busy -= 1
    return Object.defineProperty(new Response(null, { status: 429, headers: { "retry-after": "0" } }), "url", {
      value: url
    })
  }
  if (storefront.password) {
    return served("<form>Enter store password</form>", `https://${shop}/password`)
  }
  if (pathname === "/") {
    return served(storefront.home, url)
  }
  if (pathname === "/products.json") {
    return served(JSON.stringify({ products: [{ handle: "mask" }] }), url)
  }
  return pathname === "/products/mask" ? served(storefront.product, url) : served("", url, 404)
}

const embedScript =
  '<script>Shopify.theme = {"name":"Dawn","role":"main"};</script>' +
  '<script type="application/ld+json" id="merchant-kit-structured-data">{"@type":"OnlineStore","name":"Shop"}</script>'

const orderId = "gid://shopify/Order/8438"

/** Rewards settings with one tier, whose custom gift is Club Socks. */
const rewardsSettings = (addCustomGiftsToOrders: boolean) => ({
  gifts: {
    on: true,
    startsAt: null,
    endsAt: null,
    customers: null,
    oncePerCustomer: false,
    addCustomGiftsToOrders,
    tiers: [
      {
        id: "t1",
        minimum: 175,
        gifts: [
          {
            id: "g1",
            type: "custom",
            name: "Club Socks",
            imageId: null,
            image: null,
            description: "One pair",
            count: 1,
            value: 12,
            cost: 4,
            on: true
          }
        ]
      }
    ]
  },
  freeShipping: { on: false, startsAt: null, endsAt: null, customers: null, rateIds: [] }
})

type OrderLine = { title: string; variant: { id: string } | null; price?: unknown }

/** The free rate Rewards manages: $0 over $375 in a United States zone. */
const freeRateId = "gid://shopify/DeliveryMethodDefinition/9"

/**
 * A shop on Shopify with one Bundle and save offer, a United States shipping zone with a free rate over $375, its
 * token endpoint, the storefront copies the Worker writes, and an order whose shopper chose Club Socks. The order's
 * lines come one per page, so reading them pages through.
 */
function fakeShopify() {
  const state = {
    accessTokens: new Set<string>(),
    refreshTokens: new Set<string>(),
    issued: 0,
    tokenRequests: [] as string[],
    discountTitle: "Small parts",
    storefrontCopy: undefined as unknown,
    storeFacts: undefined as unknown,
    storefront: { password: false, home: embedScript, product: "", busy: 0 } as Storefront,
    rewardsSettings: rewardsSettings(true) as unknown,
    orderAttributes: [{ key: "Free gift at $175", value: "Club Socks" }],
    orderLines: [
      { title: "Novus Men's Fencing Jacket", variant: { id: "gid://shopify/ProductVariant/1" } }
    ] as OrderLine[],
    staged: [] as OrderLine[],
    edits: 0,
    /** Why Shopify won't edit the order: none while it will. */
    uneditableReasons: [] as string[],
    editErrors: [] as { message: string }[],
    rewardsCopy: undefined as unknown,
    /** The Rewards checkout rule's settings, once the store has the rule. */
    validationConfig: undefined as unknown,
    freeRateActive: true,
    freeRateMinimum: "375.00"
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
  const rewardsProfile = () => ({
    profileLocationGroups: [
      {
        locationGroup: { id: "gid://shopify/DeliveryLocationGroup/1" },
        locationGroupZones: {
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [
            {
              zone: {
                id: "gid://shopify/DeliveryZone/1",
                name: "United States",
                countries: [{ code: { countryCode: "US", restOfWorld: false } }]
              },
              methodDefinitions: {
                nodes: [
                  {
                    id: freeRateId,
                    name: "Free shipping",
                    active: state.freeRateActive,
                    rateProvider: { id: "gid://shopify/DeliveryRateDefinition/9", price: { amount: "0.0" } },
                    methodConditions: [
                      {
                        id: "gid://shopify/DeliveryCondition/9",
                        field: "TOTAL_PRICE",
                        operator: "GREATER_THAN_OR_EQUAL_TO",
                        conditionCriteria: { amount: state.freeRateMinimum }
                      }
                    ]
                  }
                ]
              }
            }
          ]
        }
      }
    ]
  })
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const url = String(input)
    if (url.startsWith(`https://${shop}/`) && !url.includes("/admin/")) {
      return storefrontPage(state.storefront, url)
    }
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
      if (query.includes("query StoreFactsSources")) {
        return Response.json({
          data: {
            shop: {
              id: "gid://shopify/Shop/1",
              shopAddress: { latitude: null, longitude: null },
              storeFacts: state.storeFacts === undefined ? null : { jsonValue: state.storeFacts }
            },
            deliveryPromiseSettings: { processingTime: "P1D" },
            deliveryProfiles: { nodes: [] }
          }
        })
      }
      if (query.includes("mutation SetStoreFacts")) {
        state.storeFacts = JSON.parse(variables.metafields[0].value)
        return Response.json({ data: { metafieldsSet: { userErrors: [] } } })
      }
      if (query.includes("query VacationOrderCheck(")) {
        // A store that isn't away, so its orders get no vacation email.
        return Response.json({ data: { shop: { ianaTimezone: "UTC", vacation: null }, order: null } })
      }
      if (query.includes("query OrderGifts") && variables.id === orderId) {
        const index = variables.after === null ? 0 : Number(variables.after) + 1
        const lineItems = {
          pageInfo: { hasNextPage: index + 1 < state.orderLines.length, endCursor: String(index) },
          nodes: state.orderLines.slice(index, index + 1).map(({ title, variant }) => ({ title, variant }))
        }
        return Response.json({
          data: {
            shop: { currencyCode: "USD", rewardsSettings: { jsonValue: state.rewardsSettings } },
            order: {
              presentmentCurrencyCode: "USD",
              merchantEditable: state.uneditableReasons.length === 0,
              merchantEditableErrors: state.uneditableReasons,
              customAttributes: state.orderAttributes,
              lineItems
            }
          }
        })
      }
      if (query.includes("query RewardsGiftStockOrder") && variables.id === orderId) {
        return Response.json({
          data: {
            shop: { currencyCode: "USD", rewardsSettings: { jsonValue: state.rewardsSettings } },
            order: { customAttributes: state.orderAttributes }
          }
        })
      }
      if (query.includes("query RewardsOrder") && variables.id === orderId) {
        const none = { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }
        return Response.json({
          data: {
            shop: { currencyCode: "USD", rewardsSettings: { jsonValue: state.rewardsSettings } },
            order: {
              createdAt: "2026-12-01T00:00:00Z",
              cancelledAt: null,
              presentmentCurrencyCode: "USD",
              subtotalPriceSet: { shopMoney: { amount: "180.00" } },
              currentSubtotalPriceSet: { shopMoney: { amount: "180.00" } },
              refunds: [],
              totalWeight: "0",
              customAttributes: state.orderAttributes,
              shippingAddress: null,
              shippingLines: { nodes: [] },
              lineItems: none
            }
          }
        })
      }
      if (query.includes("mutation BeginGiftEdit") && variables.id === orderId) {
        state.staged = []
        const calculatedOrder = state.editErrors.length > 0 ? null : { id: "gid://shopify/CalculatedOrder/1" }
        return Response.json({ data: { orderEditBegin: { calculatedOrder, userErrors: state.editErrors } } })
      }
      if (query.includes("mutation AddGift")) {
        state.staged.push({ title: variables.title, variant: null, price: variables.price })
        return Response.json({ data: { orderEditAddCustomItem: { userErrors: [] } } })
      }
      if (query.includes("mutation CommitGiftEdit")) {
        state.orderLines.push(...state.staged)
        state.edits += 1
        return Response.json({ data: { orderEditCommit: { userErrors: [] } } })
      }
      if (query.includes("query RewardsShop")) {
        const json = (value: unknown) => (value === null || value === undefined ? null : { jsonValue: value })
        return Response.json({
          data: {
            shop: {
              id: "gid://shopify/Shop/1",
              currencyCode: "USD",
              ianaTimezone: "America/Los_Angeles",
              enabledPresentmentCurrencies: ["USD"],
              settings: json(state.rewardsSettings),
              copy: json(state.rewardsCopy)
            },
            validations: {
              nodes:
                state.validationConfig === undefined
                  ? []
                  : [
                      {
                        id: "gid://shopify/Validation/1",
                        enabled: true,
                        rewards: { id: "gid://shopify/Metafield/1", jsonValue: state.validationConfig }
                      }
                    ]
            },
            deliveryCustomizations: { nodes: [] }
          }
        })
      }
      if (query.includes("query RewardsDiscount")) {
        return Response.json({
          data: { discountNodes: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } }
        })
      }
      if (query.includes("query RewardsProfiles")) {
        return Response.json({
          data: {
            deliveryProfiles: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [{ id: "gid://shopify/DeliveryProfile/1" }]
            }
          }
        })
      }
      if (query.includes("query RewardsZones")) {
        return Response.json({ data: { deliveryProfile: rewardsProfile() } })
      }
      if (query.includes("mutation RewardsProfileUpdate")) {
        const update = variables.profile.locationGroupsToUpdate[0].zonesToUpdate[0].methodDefinitionsToUpdate[0]
        state.freeRateActive = update.active
        return Response.json({ data: { deliveryProfileUpdate: { userErrors: [] } } })
      }
      if (query.includes("mutation RewardsValidationUpdate")) {
        state.validationConfig = JSON.parse(variables.input.metafields[0].value)
        return Response.json({ data: { validationUpdate: { userErrors: [] } } })
      }
      if (query.includes("mutation RewardsMetafieldsSet")) {
        state.rewardsCopy = JSON.parse(variables.metafields[0].value)
        return Response.json({ data: { metafieldsSet: { userErrors: [] } } })
      }
    }
    return new Response(null, { status: 404 })
  })
  return { state, fetch }
}

let shopify: ReturnType<typeof fakeShopify>

beforeEach(async () => {
  env = {
    ASSETS: adminFiles,
    TOKENS: memoryStore(),
    DATA: await testDatabase(),
    SIGNUP_LIMIT: fakeRateLimit(),
    CHECKS: memoryChecks(),
    SHOPIFY_CLIENT_ID: clientId,
    SHOPIFY_CLIENT_SECRET: secret,
    RESEND_API_KEY: "resend-key",
    DEFAULT_SENDER: "noreply@mail.app.test",
    GOOGLE_CLIENT_ID: "google-client",
    GOOGLE_CLIENT_SECRET: "google-secret",
    GOOGLE_SIGN_IN_ORIGIN: "https://sign-in.test"
  }
  shopify = fakeShopify()
  vi.stubGlobal("fetch", shopify.fetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const connect = (token: string | null) =>
  handle(
    new Request("https://sync.example/connect", {
      method: "POST",
      headers: token === null ? {} : { authorization: `Bearer ${token}` }
    }),
    env
  )

/** An event as the queue delivers it, about a discount unless it's about an order. */
const event = (topic: string, eventShop = shop) => {
  const subject = topic.startsWith("orders/") ? orderId : "gid://shopify/DiscountAutomaticNode/1"
  return receiveEvent(env, eventMessage(topic, { admin_graphql_api_id: subject }, eventShop))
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

  it("connects the shop again from any admin page once Shopify stops taking its refresh token", async () => {
    await connect(idToken())
    shopify.state.refreshTokens.clear()
    vi.useFakeTimers({ now: Date.now() + 2 * hour, toFake: ["Date"] })
    await event("discounts/update")
    expect(env.TOKENS.values.size).toBe(0)
    const page = await handle(
      new Request("https://sync.example/api/sender", { headers: { authorization: `Bearer ${idToken()}` } }),
      env
    )
    expect(page.status).toBe(200)
    expect(shopify.state.tokenRequests).toEqual([
      "urn:ietf:params:oauth:grant-type:token-exchange",
      "refresh_token",
      "urn:ietf:params:oauth:grant-type:token-exchange"
    ])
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

/** Rewards settings with free shipping on, managing the free rate, between the given times. */
const freeShippingSettings = (startsAt: string | null = null, endsAt: string | null = null) => ({
  gifts: {
    on: false,
    startsAt: null,
    endsAt: null,
    customers: null,
    oncePerCustomer: false,
    addCustomGiftsToOrders: true,
    tiers: []
  },
  freeShipping: { on: true, startsAt, endsAt, customers: null, rateIds: [freeRateId] }
})

const copiedMinimums = () =>
  (shopify.state.rewardsCopy as { freeShipping: { minimums: unknown } | null } | undefined)?.freeShipping?.minimums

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

  it("rebuilds the rewards copy when a shipping profile changes", async () => {
    shopify.state.rewardsSettings = freeShippingSettings()
    await connect(idToken())
    await event("profiles/update")
    expect(copiedMinimums()).toEqual([{ minimum: 375, countries: ["US"] }])
    shopify.state.freeRateMinimum = "300.00"
    await event("profiles/update")
    expect(copiedMinimums()).toEqual([{ minimum: 300, countries: ["US"] }])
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

  it("only takes a customer's data request, as staff answer it from the Back in stock page", async () => {
    await event("customers/data_request")
    expect(shopify.fetch).not.toHaveBeenCalled()
  })

  it.each([
    ["a message that isn't JSON", "not json"],
    ["an event without Shopify's metadata", JSON.stringify({ detail: { payload: {} } })],
    ["an event for a domain that isn't a shop", eventMessage("discounts/update", {}, "example.com")]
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

  it("leaves a message that fails in the queue, logs why, and handles the rest", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue()
    const queue = memoryQueue(["a", "fails", "c"])
    const cause = new Error("Shopify is down")
    await readQueue(queue, async (body) => {
      if (body === "fails") {
        throw new Error("The event failed", { cause })
      }
    })
    expect(queue.removed).toEqual(["handle-0", "handle-2"])
    expect(logged).toHaveBeenCalledExactlyOnceWith(expect.any(String), expect.any(Error), cause)
  })

  it("reads a burst in batches, up to 100 messages a run", async () => {
    const queue = memoryQueue(Array.from({ length: 105 }, (_, index) => String(index)))
    expect(await readQueue(queue, handled)).toBe(100)
    expect(queue.waiting).toHaveLength(5)
  })
})

describe("new orders", () => {
  const customLines = () => shopify.state.orderLines.filter((line) => !line.variant)

  it("adds the custom gift the shopper chose to the order, free", async () => {
    await connect(idToken())
    await event("orders/create")
    expect(customLines()).toEqual([{ title: "Club Socks", variant: null, price: { amount: "0", currencyCode: "USD" } }])
  })

  it("adds a gift once when the queue delivers the event again", async () => {
    await connect(idToken())
    await event("orders/create")
    await event("orders/create")
    expect(customLines().map((line) => line.title)).toEqual(["Club Socks"])
    expect(shopify.state.edits).toBe(1)
  })

  it("leaves the order alone while the setting is off", async () => {
    await connect(idToken())
    shopify.state.rewardsSettings = rewardsSettings(false)
    await event("orders/create")
    expect(shopify.state.edits).toBe(0)
  })

  it("adds no gifts to an order Shopify won't edit, and logs why instead of retrying", async () => {
    const warned = vi.spyOn(console, "warn").mockReturnValue()
    await connect(idToken())
    shopify.state.uneditableReasons = ["Canceled orders can't be edited."]
    await event("orders/create")
    expect(customLines()).toEqual([])
    expect(shopify.state.edits).toBe(0)
    expect(warned).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("Canceled orders can't be edited."))
  })

  it("takes a tracked custom gift from its stock, and stops offering it once it runs out until an order is cancelled", async () => {
    await connect(idToken())
    shopify.state.validationConfig = {}
    const stock = async (count: number) => {
      const response = await adminCall(env, "/rewards/stock", { method: "PUT", body: { stock: { g1: count } } })
      expect(response.status).toBe(204)
    }
    const left = async () => (await (await adminCall(env, "/rewards/stock")).json()).stock
    const offered = () =>
      (shopify.state.validationConfig as { tiers: { customGifts: string[] }[] }).tiers[0].customGifts

    await stock(1)
    await event("orders/create")
    await event("orders/create")
    expect(await left()).toEqual({ g1: 0 })
    expect(offered()).toEqual([])

    await event("orders/cancelled")
    expect(await left()).toEqual({ g1: 1 })
    expect(offered()).toEqual(["Club Socks"])
  })

  it("leaves the event in the queue when Shopify fails to start the edit", async () => {
    await connect(idToken())
    shopify.state.editErrors = [{ message: "Something went wrong." }]
    await expect(event("orders/create")).rejects.toThrow(`The orders/create event for ${shop} failed`)
    expect(customLines()).toEqual([])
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
    worker.scheduled({ cron: dailyCron, scheduledTime: Date.now() }, env, {
      waitUntil: (promise) => pending.push(promise)
    })
    await Promise.all(pending)
    expect(shopify.state.tokenRequests.at(-1)).toBe("refresh_token")
    expect(copiedTitles()).toEqual(["Small parts"])
  })

  it("refreshes every connected shop's store facts from its shipping settings", async () => {
    await connect(idToken())
    const pending: Promise<unknown>[] = []
    worker.scheduled({ cron: dailyCron, scheduledTime: Date.now() }, env, {
      waitUntil: (promise) => pending.push(promise)
    })
    await Promise.all(pending)
    expect(shopify.state.storeFacts).toMatchObject({ version: 1, shipping: { fulfillmentDays: 1, zones: [] } })
  })
})

describe("checking the storefront", () => {
  const check = async (token: string | null = idToken()) => {
    const response = await handle(
      new Request("https://sync.example/api/storefront-check", {
        method: "POST",
        headers: token === null ? {} : { authorization: `Bearer ${token}` }
      }),
      env
    )
    return { status: response.status, body: response.status === 200 ? await response.json() : null }
  }

  it("finds the embed on and nothing else describing the store", async () => {
    expect(await check()).toEqual({
      status: 200,
      body: {
        status: "checked",
        embed: JSON.stringify({ "@type": "OnlineStore", name: "Shop" }, null, 2),
        theme: "Dawn",
        home: null,
        product: null
      }
    })
  })

  it("finds the embed off, a second store description and a product page's own return policy", async () => {
    shopify.state.storefront.home =
      '<script type="application/ld+json">{"@type":"Organization","name":"Shop",' +
      '"hasMerchantReturnPolicy":{"merchantReturnDays":14}}</script>'
    shopify.state.storefront.product =
      '<script type="application/ld+json">{"@type":"Product","offers":' +
      '{"hasMerchantReturnPolicy":{"@type":"MerchantReturnPolicy","merchantReturnDays":14}}}</script>'
    expect((await check()).body).toMatchObject({
      status: "checked",
      home: { returnDays: 14, shipping: false },
      product: { returnDays: 14, shipping: false }
    })
    expect((await check()).body).not.toHaveProperty("embed")
  })

  it("says when the store is behind a password", async () => {
    shopify.state.storefront.password = true
    expect((await check()).body).toEqual({ status: "password" })
  })

  it("tries a busy store once more before answering", async () => {
    shopify.state.storefront.busy = 1
    expect((await check()).body).toMatchObject({ status: "checked", theme: "Dawn" })
  })

  it("says when the store is still busy after the second try", async () => {
    shopify.state.storefront.busy = 2
    expect((await check()).body).toEqual({ status: "busy" })
  })

  it("refuses a request without the admin's ID token", async () => {
    expect((await check(null)).status).toBe(401)
    expect(shopify.fetch).not.toHaveBeenCalled()
  })
})

describe("free shipping's dates", () => {
  const run = async (minute = 5) => {
    const pending: Promise<unknown>[] = []
    const scheduledTime = Date.UTC(2026, 11, 12, 10, minute)
    worker.scheduled({ cron: everyMinute, scheduledTime }, env, { waitUntil: (promise) => pending.push(promise) })
    await Promise.all(pending)
  }
  const hourFromNow = (hours: number) => new Date(Date.now() + hours * hour).toISOString()

  it("turns the free rate off once its end has passed, and rebuilds the copy", async () => {
    shopify.state.rewardsSettings = freeShippingSettings(hourFromNow(-2), hourFromNow(-1))
    await connect(idToken())
    await run()
    expect(shopify.state.freeRateActive).toBe(false)
    expect(shopify.state.rewardsCopy).toBeDefined()
  })

  it("turns the free rate on once its start has come", async () => {
    shopify.state.rewardsSettings = freeShippingSettings(hourFromNow(-1), hourFromNow(1))
    shopify.state.freeRateActive = false
    await connect(idToken())
    await run()
    expect(shopify.state.freeRateActive).toBe(true)
  })

  it("waits for every fifth minute", async () => {
    shopify.state.rewardsSettings = freeShippingSettings(hourFromNow(-2), hourFromNow(-1))
    await connect(idToken())
    await run(6)
    expect(shopify.state.freeRateActive).toBe(true)
  })

  it("leaves a shop whose free shipping has no dates alone", async () => {
    shopify.state.rewardsSettings = freeShippingSettings()
    await connect(idToken())
    await run()
    expect(shopify.state.freeRateActive).toBe(true)
    expect(shopify.state.rewardsCopy).toBeUndefined()
  })
})
