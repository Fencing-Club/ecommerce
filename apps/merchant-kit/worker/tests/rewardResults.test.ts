import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { handle } from "../src/index"
import { adminCall, eventCall, idToken, otherShop, shop, testEnv } from "./fakes"

const day = 24 * 60 * 60 * 1000
const orderId = "gid://shopify/Order/9100"
const freeRateId = "gid://shopify/DeliveryMethodDefinition/9"
const giftVariant = "gid://shopify/ProductVariant/11"
const profileId = "gid://shopify/DeliveryProfile/1"
const sale = "gid://shopify/Collection/9"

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
  freeShipping: {
    on: true,
    startsAt: null,
    endsAt: null,
    customers: null,
    rateIds: [freeRateId],
    profileVersions: { [profileId]: 3 }
  }
}

const money = (amount: number) => ({ shopMoney: { amount: amount.toFixed(2) } })

/** A price in the store's currency and the one the customer paid in. */
type Price = { store: number; customer: number }

const moneyBag = ({ store, customer }: Price) => ({
  ...money(store),
  presentmentMoney: { amount: customer.toFixed(2) }
})

type Rate = { id: string; name: string; price: number | null; conditions?: unknown[] }

/** A ShopifyQL result as the Admin API answers it: one row of values by column name. */
const report = (row: Record<string, string>) => ({ tableData: { rows: [row] }, parseErrors: [] })

/**
 * A shop's Admin API with one order and one shipping profile. The order ships to Washington with the free rate: two
 * $210 jackets and a free Point Protectors line for the $175 tier. The United States zone has the free rate over $375
 * and Standard. Shopify's reports have the store's sales.
 */
function fakeShopify() {
  const state = {
    createdAt: new Date(Date.now() - day - 30 * 60 * 1000).toISOString(),
    subtotal: 420,
    /** The order's subtotal after discounts and refunds, and the jackets and $100 masks left after refunds. */
    currentSubtotal: 420,
    jacketsLeft: 2,
    /** Masks are in the Sale collection. The order has none unless a test adds them. */
    masksLeft: 0,
    /** The currency the customer paid in, and a jacket's and a mask's price in the store's currency and in it. */
    currency: "USD",
    jacket: { store: 210, customer: 210 },
    mask: { store: 100, customer: 100 },
    /** The $175 tier's own amounts in other currencies. */
    tierAmounts: {} as Record<string, number>,
    /** What counts toward gift tiers, in the Rewards settings. */
    counting: null as { mode: "except" | "only"; collectionIds: string[] } | null,
    /** Times the Worker asked which collections the order's products are in. */
    collectionReads: 0,
    refunds: [] as { id: string }[],
    cancelledAt: null as string | null,
    marketDrivenShipping: false as boolean | null,
    profileVersion: 3,
    shippingTitle: "Free shipping",
    shippingPrice: 0,
    giftCost: 2.4 as number | null,
    giftFree: true,
    attributes: [] as { key: string; value: string }[],
    rates: [{ id: "gid://shopify/DeliveryMethodDefinition/2", name: "Standard", price: 12 }] as Rate[],
    zoneReads: 0,
    orderReads: 0,
    /** The tags the Worker added to the order. */
    tags: [] as string[],
    /** The ShopifyQL the Worker ran, and whether the shop has granted read_reports. */
    reports: [] as string[],
    reportsGranted: true
  }
  const orderLine = (
    id: number,
    variantId: string,
    price: Price,
    discount: number,
    attributes: unknown[],
    unitCost: number | null,
    quantity = 1
  ) => ({
    id: `gid://shopify/LineItem/${id}`,
    requiresShipping: true,
    isGiftCard: false,
    quantity,
    currentQuantity: quantity,
    customAttributes: attributes,
    originalUnitPriceSet: moneyBag(price),
    totalDiscountSet: money(discount),
    variant: {
      id: variantId,
      deliveryProfile: { id: profileId },
      inventoryItem: { unitCost: unitCost === null ? null : { amount: String(unitCost) } }
    }
  })
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    if ([shop, otherShop].some((domain) => String(input) === `https://${domain}/admin/oauth/access_token`)) {
      if (String(init?.body).includes("offline-access-token")) {
        return Response.json({
          access_token: "offline",
          expires_in: 3600,
          refresh_token: "refresh",
          refresh_token_expires_in: 86400
        })
      }
      return Response.json({ access_token: "online", associated_user_scope: "read_orders,read_reports" })
    }
    if (
      [shop, otherShop].some((domain) => String(input) === `https://${domain}/admin/api/2026-10/graphql.json`) &&
      String(init?.body).includes("query InstalledApp")
    ) {
      return Response.json({ data: { currentAppInstallation: { id: "installed" } } })
    }
    if (String(input) !== `https://${shop}/admin/api/2026-10/graphql.json`) {
      return new Response(null, { status: 404 })
    }
    const { query, variables } = JSON.parse(String(init?.body))
    if (query.includes("query ShippingModel")) {
      return Response.json({ data: { shop: { features: { marketDrivenShipping: state.marketDrivenShipping } } } })
    }
    const tiers = rewardsSettings.gifts.tiers.map((tier) => ({ ...tier, amounts: state.tierAmounts }))
    const settings = { ...rewardsSettings, gifts: { ...rewardsSettings.gifts, tiers, counting: state.counting } }
    const shopData = {
      currencyCode: "USD",
      rewardsSettings: { updatedAt: "2020-01-01T00:00:00Z", jsonValue: settings }
    }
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
    if (query.includes("query RewardsCountedLines") && variables.id === orderId) {
      state.collectionReads += 1
      // Each alias asks whether the line's product is in the collection its variable names: only masks are in Sale.
      const inCollections = (collections: string[]) =>
        Object.fromEntries(
          Object.keys(variables)
            .filter((name) => /^c\d+$/.test(name))
            .map((name) => [name, collections.includes(variables[name])])
        )
      const nodes = [
        { id: "gid://shopify/LineItem/1", product: inCollections([]) },
        { id: "gid://shopify/LineItem/2", product: inCollections([]) },
        ...(state.masksLeft > 0 ? [{ id: "gid://shopify/LineItem/3", product: inCollections([sale]) }] : [])
      ]
      return Response.json({
        data: { order: { lineItems: { pageInfo: { hasNextPage: false, endCursor: null }, nodes } } }
      })
    }
    if (query.includes("query RewardsOrder(") && variables.id === orderId) {
      if (state.marketDrivenShipping !== false && variables.profiles) {
        throw new Error("Profile access")
      }
      state.orderReads += 1
      const lines = [
        orderLine(1, "gid://shopify/ProductVariant/5", state.jacket, 0, [], 80, state.jacketsLeft),
        orderLine(
          2,
          giftVariant,
          { store: 9, customer: 9 },
          state.giftFree ? 9 : 0,
          [{ key: "_mk_rewards", value: "t1:g1" }],
          state.giftCost
        ),
        ...(state.masksLeft > 0
          ? [orderLine(3, "gid://shopify/ProductVariant/7", state.mask, 0, [], 30, state.masksLeft)]
          : [])
      ]
      return Response.json({
        data: {
          shop: shopData,
          order: {
            createdAt: state.createdAt,
            cancelledAt: state.cancelledAt,
            presentmentCurrencyCode: state.currency,
            subtotalPriceSet: money(state.subtotal),
            currentSubtotalPriceSet: money(state.currentSubtotal),
            refunds: state.refunds,
            totalWeight: "1800",
            customAttributes: state.attributes,
            shippingAddress: { countryCodeV2: "US", provinceCode: "WA" },
            shippingLines: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                { title: state.shippingTitle, carrierIdentifier: null, originalPriceSet: money(state.shippingPrice) }
              ]
            },
            lineItems: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: lines }
          }
        }
      })
    }
    if (query.includes("mutation RewardsBelowTierTag") && variables.id === orderId) {
      state.tags.push(...variables.tags)
      return Response.json({ data: { tagsAdd: { userErrors: [] } } })
    }
    if (query.includes("query RewardsStoreSales")) {
      if (!state.reportsGranted) {
        return Response.json({ errors: [{ message: "Access denied for shopifyqlQuery field." }] })
      }
      state.reports.push(variables.period, variables.before)
      return Response.json({
        data: {
          period: report({ average_order_value: "156.20", orders: "211", net_sales: "13000.00" }),
          before: report({ average_order_value: "144.10", orders: "540" })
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
          pageInfo: { hasNextPage: false, endCursor: null },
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
            version: state.profileVersion,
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
  it.each([true, null])("keeps gifts and skips unsupported shipping costs for model %j", async (model) => {
    shopify.state.marketDrivenShipping = model
    await orderEvent("orders/create")
    expect((await results(30)).rows).toEqual([{ reward: "tier", minimum: 175, orders: 1, sales: 420, cost: 2.4 }])
    expect(shopify.state.zoneReads).toBe(0)
  })
  it("withholds ambiguous same-name rates and changed profiles", async () => {
    shopify.state.giftFree = false
    shopify.state.rates.push({ id: "foreign", name: "Free shipping", price: 10 })
    await orderEvent("orders/create")
    expect((await results(30)).rewarded).toBe(false)
    shopify.state.rates.pop()
    shopify.state.profileVersion++
    await orderEvent("orders/create")
    expect((await results(30)).rewarded).toBe(false)
  })
  it("retains the initial gift cost when an order event arrives again after a cost edit", async () => {
    await orderEvent("orders/create")
    const original = await results(30)
    shopify.state.giftCost = 24
    await orderEvent("orders/create")
    expect(await results(30)).toEqual(original)
  })
  it("records free shipping and the tier's gift, each at its cost, and Results add them up", async () => {
    await orderEvent("orders/create")
    expect(await results(30)).toEqual({
      rewarded: true,
      rows: [
        { reward: "free-shipping", minimum: null, orders: 1, sales: 420, cost: 12 },
        { reward: "tier", minimum: 175, orders: 1, sales: 420, cost: 2.4 }
      ],
      unknown: { orders: 0, reasons: [] },
      belowTier: 0,
      store: {
        period: { averageOrderValue: 156.2, orders: 211, netSales: 13000 },
        beforeRewards: { averageOrderValue: 144.1, orders: 540 }
      }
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
    Object.assign(shopify.state, { subtotal: 450, currentSubtotal: 450 })
    await orderEvent("orders/create")
    expect((await results(30)).rows[0]).toMatchObject({ orders: 1, sales: 450 })
  })

  it("keeps nothing for an order without a reward, and reads no shipping profile for paid shipping", async () => {
    shopify.state.shippingTitle = "Standard"
    shopify.state.shippingPrice = 12
    shopify.state.giftFree = false
    await orderEvent("orders/create")
    expect(await results(30)).toMatchObject({ rewarded: false, rows: [], unknown: { orders: 0, reasons: [] } })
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

describe("refunds", () => {
  const refund = () => eventCall(env, "refunds/create", { order_id: 9100 })

  it("keeps the sales after a refund, and tags the order when that took it below free shipping's minimum", async () => {
    await orderEvent("orders/create")
    Object.assign(shopify.state, { refunds: [{ id: "gid://shopify/Refund/1" }], currentSubtotal: 210, jacketsLeft: 1 })
    await refund()
    const { rows, belowTier } = await results(30)
    expect(rows.map((row: { sales: number }) => row.sales)).toEqual([210, 210])
    expect(belowTier).toBe(1)
    expect(shopify.state.tags).toEqual(["Below rewards tier"])
  })

  it("keeps an order refunded in full in the results, below every reward it got", async () => {
    await orderEvent("orders/create")
    Object.assign(shopify.state, { refunds: [{ id: "gid://shopify/Refund/1" }], currentSubtotal: 0, jacketsLeft: 0 })
    await refund()
    expect(await results(30)).toMatchObject({
      rows: [
        { reward: "free-shipping", orders: 1, sales: 0, cost: 12 },
        { reward: "tier", orders: 1, sales: 0, cost: 2.4 }
      ],
      belowTier: 1
    })
  })

  it("leaves an order untagged while what's left still reaches every reward it got", async () => {
    Object.assign(shopify.state, { subtotal: 630, currentSubtotal: 630, jacketsLeft: 3 })
    await orderEvent("orders/create")
    Object.assign(shopify.state, { refunds: [{ id: "gid://shopify/Refund/1" }], currentSubtotal: 420, jacketsLeft: 2 })
    await refund()
    expect(await results(30)).toMatchObject({ rows: [{ sales: 420 }, { sales: 420 }], belowTier: 0 })
    expect(shopify.state.tags).toEqual([])
  })

  it("counts a gift's tier by the subtotal before discounts, not by sales", async () => {
    // With a $300 code, a jacket's refund leaves $60 in sales, but the tier counts the other jacket's $210.
    shopify.state.shippingTitle = "Standard"
    shopify.state.shippingPrice = 12
    shopify.state.currentSubtotal = 120
    await orderEvent("orders/create")
    Object.assign(shopify.state, { refunds: [{ id: "gid://shopify/Refund/1" }], currentSubtotal: 60, jacketsLeft: 1 })
    await refund()
    expect((await results(30)).belowTier).toBe(0)
    Object.assign(shopify.state, { currentSubtotal: 0, jacketsLeft: 0 })
    await refund()
    expect((await results(30)).belowTier).toBe(1)
    expect(shopify.state.tags).toEqual(["Below rewards tier"])
  })

  it("leaves out of a gift's tier the products the counting rule left out when the order came in", async () => {
    // Checkout counted the $210 jacket but not the two Sale masks, $200 in all. Refunding the jacket leaves $0 counted.
    Object.assign(shopify.state, { counting: { mode: "except", collectionIds: [sale] }, jacketsLeft: 1, masksLeft: 2 })
    Object.assign(shopify.state, { subtotal: 410, currentSubtotal: 410, shippingTitle: "Standard", shippingPrice: 12 })
    await orderEvent("orders/create")
    // Staff count every product by the time the refund comes in, which doesn't change what the order counted.
    Object.assign(shopify.state, { counting: null, refunds: [{ id: "gid://shopify/Refund/1" }] })
    Object.assign(shopify.state, { currentSubtotal: 200, jacketsLeft: 0 })
    await refund()
    expect((await results(30)).belowTier).toBe(1)
    expect(shopify.state.tags).toEqual(["Below rewards tier"])
    expect(shopify.state.collectionReads).toBe(1)
  })

  it("counts only the collections' products toward a gift's tier when only they count", async () => {
    // Checkout counted the two Sale masks, $200 in all, not the jacket. Refunding a mask leaves $100 counted.
    Object.assign(shopify.state, { counting: { mode: "only", collectionIds: [sale] }, jacketsLeft: 1, masksLeft: 2 })
    Object.assign(shopify.state, { subtotal: 410, currentSubtotal: 410, shippingTitle: "Standard", shippingPrice: 12 })
    await orderEvent("orders/create")
    Object.assign(shopify.state, { refunds: [{ id: "gid://shopify/Refund/1" }], currentSubtotal: 310, masksLeft: 1 })
    await refund()
    expect((await results(30)).belowTier).toBe(1)
  })

  it("leaves an order untagged while the products that count still reach its tier", async () => {
    Object.assign(shopify.state, { counting: { mode: "except", collectionIds: [sale] }, jacketsLeft: 1, masksLeft: 2 })
    Object.assign(shopify.state, { subtotal: 410, currentSubtotal: 410, shippingTitle: "Standard", shippingPrice: 12 })
    await orderEvent("orders/create")
    Object.assign(shopify.state, { refunds: [{ id: "gid://shopify/Refund/1" }], currentSubtotal: 310, masksLeft: 1 })
    await refund()
    expect((await results(30)).belowTier).toBe(0)
    expect(shopify.state.tags).toEqual([])
  })

  describe("in another currency", () => {
    /**
     * An order paid in Canadian dollars with a jacket and a mask, which reached the $175 tier. A refund of the mask
     * leaves the jacket.
     */
    const order = async (jacket: Price, mask: Price, tierAmounts: Record<string, number>) => {
      Object.assign(shopify.state, { currency: "CAD", jacket, mask, tierAmounts, jacketsLeft: 1, masksLeft: 1 })
      const subtotal = jacket.store + mask.store
      Object.assign(shopify.state, {
        subtotal,
        currentSubtotal: subtotal,
        shippingTitle: "Standard",
        shippingPrice: 12
      })
      await orderEvent("orders/create")
      Object.assign(shopify.state, { refunds: [{ id: "gid://shopify/Refund/1" }], currentSubtotal: jacket.store })
      Object.assign(shopify.state, { masksLeft: 0 })
      await refund()
    }

    it("leaves an order untagged while what's left reaches the tier's own amount in its currency", async () => {
      // CA$235 reached a CA$230 tier, and the refund leaves CA$232, though that's $170 in the store's currency.
      await order({ store: 170, customer: 232 }, { store: 2.2, customer: 3 }, { CAD: 230 })
      expect((await results(30)).belowTier).toBe(0)
      expect(shopify.state.tags).toEqual([])
    })

    it("tags an order when a refund leaves it below the tier's own amount in its currency", async () => {
      // The refund leaves CA$225, under CA$230, though that's $180 in the store's currency.
      await order({ store: 180, customer: 225 }, { store: 8, customer: 10 }, { CAD: 230 })
      expect((await results(30)).belowTier).toBe(1)
      expect(shopify.state.tags).toEqual(["Below rewards tier"])
    })

    it("measures a tier with no amount of its own in the order's currency in the store's currency", async () => {
      // The refund leaves CA$232, or $170, under the tier's $175.
      await order({ store: 170, customer: 232 }, { store: 2.2, customer: 3 }, {})
      expect((await results(30)).belowTier).toBe(1)
      expect(shopify.state.tags).toEqual(["Below rewards tier"])
    })
  })

  it("reads no collections while every product counts", async () => {
    await orderEvent("orders/create")
    Object.assign(shopify.state, { refunds: [{ id: "gid://shopify/Refund/1" }], currentSubtotal: 210, jacketsLeft: 1 })
    await refund()
    expect(shopify.state.collectionReads).toBe(0)
  })

  it("keeps the refund when the queue delivers the order's event again", async () => {
    await orderEvent("orders/create")
    Object.assign(shopify.state, { refunds: [{ id: "gid://shopify/Refund/1" }], currentSubtotal: 210, jacketsLeft: 1 })
    await refund()
    await orderEvent("orders/create")
    expect(await results(30)).toMatchObject({ rows: [{ sales: 210 }, { sales: 210 }], belowTier: 1 })
  })

  it("reads nothing for an order no reward was recorded for", async () => {
    await refund()
    expect(shopify.state.orderReads).toBe(0)
    expect(shopify.state.tags).toEqual([])
  })

  it("drops an order that was cancelled by the time its refund comes in", async () => {
    await orderEvent("orders/create")
    shopify.state.cancelledAt = new Date().toISOString()
    await refund()
    expect((await results(30)).rows).toEqual([])
    expect(shopify.state.tags).toEqual([])
  })
})

describe("the store's sales", () => {
  it("reads the period and the 90 days before the first recorded order from Shopify's reports", async () => {
    await orderEvent("orders/create")
    await results(30)
    expect(shopify.state.reports).toEqual([
      "FROM sales SHOW average_order_value, orders, net_sales SINCE -720h UNTIL now",
      "FROM sales SHOW average_order_value, orders SINCE -2185h UNTIL -25h"
    ])
  })

  it("leaves them out when Shopify's reports can't be read, and still answers the rest", async () => {
    const warned = vi.spyOn(console, "warn").mockReturnValue()
    shopify.state.reportsGranted = false
    await orderEvent("orders/create")
    const { rows, store } = await results(30)
    expect(rows).toHaveLength(2)
    expect(store).toBeNull()
    expect(warned).toHaveBeenCalledOnce()
  })
})

describe("the results API", () => {
  it("counts only the period's orders, while knowing the shop has had one", async () => {
    shopify.state.createdAt = new Date(Date.now() - 10 * day).toISOString()
    await orderEvent("orders/create")
    expect(await results(7)).toEqual({
      rewarded: true,
      rows: [],
      unknown: { orders: 0, reasons: [] },
      belowTier: 0,
      store: null
    })
    expect(shopify.state.reports).toEqual([])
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
    expect(await (await page(`id_token=${idToken()}`)).text()).not.toContain("rewards-has-orders")
    await orderEvent("orders/create")
    expect(await (await page(`id_token=${idToken()}`)).text()).toContain(
      '<meta name="rewards-has-orders" content="true">'
    )
    expect(await (await page("id_token=forged")).text()).not.toContain("rewards-has-orders")
  })
})
