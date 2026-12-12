import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { handle } from "../src/index"
import { adminCall, eventCall, idToken, otherShop, shop, testEnv } from "./fakes"

const day = 24 * 60 * 60 * 1000
const orderId = "gid://shopify/Order/9100"
const freeRateId = "gid://shopify/DeliveryMethodDefinition/9"
const giftVariant = "gid://shopify/ProductVariant/11"
const profileId = "gid://shopify/DeliveryProfile/1"

/** Rewards with free shipping managing the free rate, and a $175 tier with a product gift and a custom gift. */
const rewardsSettings = {
  gifts: {
    on: true,
    startsAt: null,
    endsAt: null,
    customers: null,
    oncePerCustomer: false,
    addCustomGiftsToOrders: false,
    tiers: [
      {
        id: "t1",
        minimum: 175,
        gifts: [
          {
            id: "g1",
            type: "product",
            productId: "gid://shopify/Product/1",
            variantId: giftVariant,
            name: "Point Protectors",
            description: "Three in a pack",
            count: 3,
            on: true
          },
          {
            id: "g2",
            type: "custom",
            name: "Sticker Pack",
            imageId: null,
            image: null,
            description: "Five stickers",
            count: 5,
            value: null,
            cost: null,
            on: true
          }
        ]
      }
    ]
  },
  freeShipping: { on: true, startsAt: null, endsAt: null, customers: null, rateIds: [freeRateId] }
}

const money = (amount: number) => ({ shopMoney: { amount: amount.toFixed(2) } })

type Rate = { id: string; name: string; price: number | null; conditions?: unknown[] }

/**
 * A shop's Admin API with one order and one shipping profile. The order ships to Washington with the free rate and
 * has a free Point Protectors line for the $175 tier. The United States zone has the free rate over $375 and Standard.
 */
function fakeShopify() {
  const state = {
    createdAt: new Date(Date.now() - day).toISOString(),
    subtotal: 420,
    shippingTitle: "Free shipping",
    shippingPrice: 0,
    giftCost: 2.4 as number | null,
    giftFree: true,
    attributes: [] as { key: string; value: string }[],
    rates: [{ id: "gid://shopify/DeliveryMethodDefinition/2", name: "Standard", price: 12 }] as Rate[],
    zoneReads: 0
  }
  const orderLine = (
    variantId: string,
    price: number,
    discount: number,
    attributes: unknown[],
    unitCost: number | null
  ) => ({
    requiresShipping: true,
    customAttributes: attributes,
    originalUnitPriceSet: money(price),
    totalDiscountSet: money(discount),
    variant: {
      id: variantId,
      deliveryProfile: { id: profileId },
      inventoryItem: { unitCost: unitCost === null ? null : { amount: String(unitCost) } }
    }
  })
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    if (String(input) !== `https://${shop}/admin/api/2026-10/graphql.json`) {
      return new Response(null, { status: 404 })
    }
    const { query, variables } = JSON.parse(String(init?.body))
    const shopData = { currencyCode: "USD", rewardsSettings: { jsonValue: rewardsSettings } }
    if (query.includes("query VacationOrderCheck(")) {
      // A store that isn't away, so its orders get no vacation email.
      return Response.json({ data: { shop: { ianaTimezone: "UTC", vacation: null }, order: null } })
    }
    if (query.includes("query OrderGifts")) {
      const lineItems = { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] }
      return Response.json({
        data: { shop: shopData, order: { presentmentCurrencyCode: "USD", customAttributes: [], lineItems } }
      })
    }
    if (query.includes("query RewardsOrder") && variables.id === orderId) {
      const lines = [
        orderLine("gid://shopify/ProductVariant/5", 420, 0, [], 80),
        orderLine(giftVariant, 9, state.giftFree ? 9 : 0, [{ key: "_reward", value: "t1" }], state.giftCost)
      ]
      return Response.json({
        data: {
          shop: shopData,
          order: {
            createdAt: state.createdAt,
            cancelledAt: null,
            subtotalPriceSet: money(state.subtotal),
            totalWeight: "1800",
            customAttributes: state.attributes,
            shippingAddress: { countryCodeV2: "US", provinceCode: "WA" },
            shippingLines: {
              nodes: [
                { title: state.shippingTitle, carrierIdentifier: null, originalPriceSet: money(state.shippingPrice) }
              ]
            },
            lineItems: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: lines }
          }
        }
      })
    }
    if (query.includes("query RewardsResultZones") && variables.id === profileId) {
      state.zoneReads += 1
      const rates = [
        {
          id: freeRateId,
          name: "Free shipping",
          price: 0,
          conditions: [
            { field: "TOTAL_PRICE", operator: "GREATER_THAN_OR_EQUAL_TO", conditionCriteria: { amount: "375.0" } }
          ]
        },
        ...state.rates
      ]
      const zone = {
        zone: {
          id: "gid://shopify/DeliveryZone/1",
          countries: [{ code: { countryCode: "US", restOfWorld: false }, provinces: [] }]
        },
        methodDefinitions: {
          nodes: rates.map(({ id, name, price, conditions }) => ({
            id,
            name,
            active: true,
            rateProvider:
              price === null ? { id: "gid://shopify/DeliveryParticipant/1" } : { price: { amount: String(price) } },
            methodConditions: conditions ?? []
          }))
        }
      }
      return Response.json({
        data: {
          deliveryProfile: {
            profileLocationGroups: [
              { locationGroupZones: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [zone] } }
            ]
          }
        }
      })
    }
    return new Response(null, { status: 404 })
  })
  return { state, fetch }
}

let env: Awaited<ReturnType<typeof testEnv>>
let shopify: ReturnType<typeof fakeShopify>

beforeEach(async () => {
  env = await testEnv()
  shopify = fakeShopify()
  vi.stubGlobal("fetch", shopify.fetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const orderEvent = (topic: string, forShop = shop) => eventCall(env, topic, { admin_graphql_api_id: orderId }, forShop)

const results = async (days: number, forShop = shop) => {
  const response = await adminCall(env, `/rewards/results?days=${days}`, {}, forShop)
  return response.json()
}

describe("recording rewarded orders", () => {
  it("records free shipping and the tier's gift, each at its cost, and Results add them up", async () => {
    await orderEvent("orders/create")
    expect(await results(30)).toEqual({
      rewarded: true,
      rows: [
        { reward: "free-shipping", minimum: null, orders: 1, sales: 420, cost: 12 },
        { reward: "tier", minimum: 175, orders: 1, sales: 420, cost: 2.4 }
      ],
      unknown: { orders: 0, reasons: [] }
    })
  })

  it("counts an order once for each reason its cost is unknown", async () => {
    shopify.state.rates = [
      ...shopify.state.rates,
      { id: "gid://shopify/DeliveryMethodDefinition/3", name: "UPS", price: null }
    ]
    shopify.state.giftCost = null
    await orderEvent("orders/create")
    const { rows, unknown } = await results(30)
    expect(rows.map((row: { cost: unknown }) => row.cost)).toEqual([null, null])
    expect(unknown).toEqual({
      orders: 1,
      reasons: [
        { reason: "carrier-shipping", orders: 1 },
        { reason: "gift-without-cost", orders: 1 }
      ]
    })
  })

  it("records an order once when the queue delivers the event again", async () => {
    await orderEvent("orders/create")
    shopify.state.subtotal = 450
    await orderEvent("orders/create")
    expect((await results(30)).rows[0]).toMatchObject({ orders: 1, sales: 450 })
  })

  it("keeps nothing for an order without a reward, and reads no shipping profile for paid shipping", async () => {
    shopify.state.shippingTitle = "Standard"
    shopify.state.shippingPrice = 12
    shopify.state.giftFree = false
    await orderEvent("orders/create")
    expect(await results(30)).toEqual({ rewarded: false, rows: [], unknown: { orders: 0, reasons: [] } })
    expect(shopify.state.zoneReads).toBe(0)
  })

  it("drops an order when it's cancelled", async () => {
    await orderEvent("orders/create")
    await orderEvent("orders/cancelled")
    expect((await results(30)).rows).toEqual([])
  })

  it("drops a customer's orders when Shopify redacts the customer", async () => {
    await orderEvent("orders/create")
    await eventCall(env, "customers/redact", {
      shop_domain: shop,
      customer: { id: 1, email: "buyer@example.com", phone: null },
      orders_to_redact: [9100]
    })
    expect((await results(30)).rows).toEqual([])
  })

  it("erases the shop's results when Shopify redacts the shop", async () => {
    await orderEvent("orders/create")
    await eventCall(env, "shop/redact", { shop_domain: shop })
    expect((await results(30)).rewarded).toBe(false)
  })
})

describe("the results API", () => {
  it("counts only the period's orders, while knowing the shop has had one", async () => {
    shopify.state.createdAt = new Date(Date.now() - 10 * day).toISOString()
    await orderEvent("orders/create")
    expect(await results(7)).toEqual({ rewarded: true, rows: [], unknown: { orders: 0, reasons: [] } })
    expect((await results(30)).rows).toHaveLength(2)
  })

  it("answers each shop with its own orders", async () => {
    await orderEvent("orders/create")
    expect((await results(30, otherShop)).rewarded).toBe(false)
  })

  it("refuses a period the page doesn't offer", async () => {
    const response = await adminCall(env, "/rewards/results?days=365")
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: "invalid-period" })
  })
})

describe("serving the page", () => {
  const page = (query: string) => {
    env.ASSETS = {
      fetch: async () => new Response("<html><head></head></html>", { headers: { "content-type": "text/html" } })
    }
    return handle(new Request(`https://worker.test/rewards?shop=${shop}&${query}`), env)
  }

  it("marks the page for a shop that has had a rewarded order, from the ID token in its address", async () => {
    expect(await (await page(`id_token=${idToken()}`)).text()).not.toContain("merchant-kit-rewarded-orders")
    await orderEvent("orders/create")
    expect(await (await page(`id_token=${idToken()}`)).text()).toContain(
      '<meta name="merchant-kit-rewarded-orders" content="true">'
    )
    expect(await (await page("id_token=forged")).text()).not.toContain("merchant-kit-rewarded-orders")
  })
})
