import { describe, expect, it } from "vitest"
import {
  type CustomGift,
  deliveryConfig,
  discountConfig,
  emptyRewardsSettings,
  type GiftSettings,
  giftAttribute,
  localTime,
  type OfferedGifts,
  orderCustomGifts,
  parseRewardsSettings,
  type ProductGift,
  type RewardsSettings,
  type Tier,
  toStorefrontRewards,
  validationConfig,
  withinDates
} from "../shared/rewards"

const protectors: ProductGift = {
  id: "g1",
  type: "product",
  productId: "gid://shopify/Product/1",
  variantId: "gid://shopify/ProductVariant/11",
  name: "Point Protectors",
  description: "Three in a pack",
  count: 3,
  on: true
}

const socks: CustomGift = {
  id: "g2",
  type: "custom",
  name: "Club Socks",
  imageId: null,
  image: "https://cdn.shopify.com/club-socks.jpg",
  description: "One pair",
  count: 2,
  value: 12,
  cost: 4,
  on: true
}

const towel: CustomGift = { ...socks, id: "g3", name: "Training Towel", count: 1, on: false }

const journal: ProductGift = {
  ...protectors,
  id: "g4",
  productId: "gid://shopify/Product/2",
  variantId: "gid://shopify/ProductVariant/21",
  name: "Training Journal",
  count: 1
}

const gifts: GiftSettings = {
  on: true,
  startsAt: "2026-12-01T08:00:00.000Z",
  endsAt: null,
  customers: { match: "none", tags: ["Wholesale"] },
  oncePerCustomer: true,
  addCustomGiftsToOrders: true,
  tiers: [
    { id: "t2", minimum: 275, gifts: [journal] },
    { id: "t1", minimum: 175, gifts: [protectors, socks, towel] }
  ]
}

const settings: RewardsSettings = {
  gifts,
  freeShipping: {
    on: true,
    startsAt: null,
    endsAt: null,
    customers: null,
    rateIds: ["gid://shopify/DeliveryMethodDefinition/1"]
  }
}

/** Gifts that are on, as the page works them out from the products. */
const offered = (tier: Tier): OfferedGifts => ({
  variantIds: tier.gifts.flatMap((gift) => (gift.on && gift.type === "product" ? [gift.variantId] : [])),
  customGifts: tier.gifts.flatMap((gift) => (gift.on && gift.type === "custom" ? [gift.name] : []))
})

describe("parseRewardsSettings", () => {
  it("keeps valid settings", () => {
    expect(parseRewardsSettings(structuredClone(settings))).toEqual(settings)
  })

  it("reads missing or broken settings as nothing set up", () => {
    expect(parseRewardsSettings(null)).toEqual(emptyRewardsSettings)
    expect(parseRewardsSettings({ gifts: { ...gifts, tiers: [{ id: "t1", minimum: "175" }] } })).toEqual(
      emptyRewardsSettings
    )
    expect(parseRewardsSettings({ ...settings, freeShipping: { on: "yes" } })).toEqual({
      ...settings,
      freeShipping: emptyRewardsSettings.freeShipping
    })
  })
})

describe("orderCustomGifts", () => {
  it("names the custom gift the shopper chose for each tier", () => {
    const attributes = [
      { key: "Free gift at $175", value: "Club Socks" },
      { key: "Gift wrap", value: "Yes" }
    ]
    expect(orderCustomGifts(gifts, "USD", attributes)).toEqual(["Club Socks"])
    expect(orderCustomGifts({ ...gifts, addCustomGiftsToOrders: false }, "USD", attributes)).toEqual([])
  })

  it("leaves out a choice that isn't one of its tier's custom gifts", () => {
    const attributes = [
      { key: "Free gift at $100", value: "Club Socks" },
      { key: "Free gift at $175", value: "Gold Medal" },
      { key: "Free gift at $275", value: "Training Journal" }
    ]
    expect(orderCustomGifts(gifts, "USD", attributes)).toEqual([])
  })
})

describe("giftAttribute", () => {
  it("names a tier's cart attribute for its amount", () => {
    expect(giftAttribute(175, "USD")).toBe("Free gift at $175")
    expect(giftAttribute(12.5, "USD")).toBe("Free gift at $12.50")
    expect(giftAttribute(175, "CAD")).toBe("Free gift at CA$175")
  })
})

describe("withinDates", () => {
  it("runs from the start until the end", () => {
    const dates = { startsAt: "2026-12-01T00:00:00Z", endsAt: "2027-01-01T00:00:00Z" }
    expect(withinDates(dates, Date.parse("2026-11-30T23:59:59Z"))).toBe(false)
    expect(withinDates(dates, Date.parse("2026-12-01T00:00:00Z"))).toBe(true)
    expect(withinDates(dates, Date.parse("2027-01-01T00:00:00Z"))).toBe(false)
    expect(withinDates({ startsAt: null, endsAt: null }, 0)).toBe(true)
  })
})

describe("discountConfig", () => {
  it("lists each tier's product gifts that are on, lowest first, with the customer rule and the limit tag", () => {
    expect(discountConfig(gifts, offered)).toEqual({
      tiers: [
        { id: "t1", minimum: 175, variantIds: ["gid://shopify/ProductVariant/11"] },
        { id: "t2", minimum: 275, variantIds: ["gid://shopify/ProductVariant/21"] }
      ],
      match: "none",
      customerTags: ["Wholesale"],
      limitTags: ["Rewards gift"]
    })
  })

  it("has no rule or limit tags for everyone", () => {
    const config = discountConfig({ ...gifts, customers: null, oncePerCustomer: false }, offered)
    expect(config).toMatchObject({ match: null, customerTags: [], limitTags: [] })
  })
})

describe("validationConfig", () => {
  const store = { currency: "USD", timeZone: "America/Los_Angeles" }

  it("names each tier's cart attribute and gives the dates in the store's time zone", () => {
    const config = validationConfig(gifts, offered, store)
    expect(config.tiers).toEqual([
      {
        id: "t1",
        minimum: 175,
        variantIds: ["gid://shopify/ProductVariant/11"],
        customGifts: ["Club Socks"],
        attribute: "Free gift at $175"
      },
      {
        id: "t2",
        minimum: 275,
        variantIds: ["gid://shopify/ProductVariant/21"],
        customGifts: [],
        attribute: "Free gift at $275"
      }
    ])
    expect(config).toMatchObject({
      attribute1: "Free gift at $175",
      attribute2: "Free gift at $275",
      attribute3: null,
      attribute10: null,
      startsAt: "2026-12-01T00:00:00",
      endsAt: "2999-12-31T23:59:59"
    })
  })

  it("lists every tier with no gifts while gifts are off, so a gift left in a cart is stopped", () => {
    const config = validationConfig({ ...gifts, on: false }, offered, store)
    expect(config.tiers.map(({ variantIds, customGifts }) => [...variantIds, ...customGifts])).toEqual([[], []])
    expect(config.attribute1).toBe("Free gift at $175")
  })
})

describe("deliveryConfig", () => {
  it("is null for everyone, and names the rate with the rule otherwise", () => {
    expect(deliveryConfig(settings.freeShipping, "Free shipping")).toBeNull()
    const rule = { ...settings.freeShipping, customers: { match: "any" as const, tags: ["VIP"] } }
    expect(deliveryConfig(rule, "Free shipping")).toEqual({
      rateName: "Free shipping",
      match: "any",
      customerTags: ["VIP"]
    })
  })
})

describe("localTime", () => {
  it("gives a UTC time as the store's local date and time", () => {
    expect(localTime("2026-07-01T07:30:00Z", "America/Los_Angeles")).toBe("2026-07-01T00:30:00")
    expect(localTime("2026-12-31T23:00:00Z", "Europe/Paris")).toBe("2027-01-01T00:00:00")
  })
})

describe("toStorefrontRewards", () => {
  const sources = {
    settings,
    currency: "USD",
    freeShippingZones: [
      { minimum: 375, countries: ["US"] },
      { minimum: 500, countries: ["CA"] },
      { minimum: 375, countries: ["PR"] }
    ],
    giftsAtCheckout: true,
    handles: new Map([
      ["gid://shopify/ProductVariant/11", "point-protectors"],
      ["gid://shopify/ProductVariant/21", "training-journal"]
    ])
  }

  it("copies the rewards the storefront shows: gifts that are on, and minimums with their countries", () => {
    expect(toStorefrontRewards(sources)).toEqual({
      freeShipping: {
        startsAt: null,
        endsAt: null,
        customers: null,
        minimums: [
          { minimum: 375, countries: ["PR", "US"] },
          { minimum: 500, countries: ["CA"] }
        ]
      },
      gifts: {
        startsAt: "2026-12-01T08:00:00.000Z",
        endsAt: null,
        customers: { match: "none", tags: ["Wholesale"] },
        oncePerCustomer: true,
        tiers: [
          {
            id: "t1",
            minimum: 175,
            attribute: "Free gift at $175",
            gifts: [
              {
                id: "g1",
                type: "product",
                handle: "point-protectors",
                variantId: "11",
                description: "Three in a pack",
                count: 3
              },
              {
                id: "g2",
                type: "custom",
                name: "Club Socks",
                image: "https://cdn.shopify.com/club-socks.jpg",
                description: "One pair",
                count: 2,
                value: 12
              }
            ]
          },
          {
            id: "t2",
            minimum: 275,
            attribute: "Free gift at $275",
            gifts: [
              {
                id: "g4",
                type: "product",
                handle: "training-journal",
                variantId: "21",
                description: "Three in a pack",
                count: 1
              }
            ]
          }
        ]
      }
    })
  })

  it("leaves out a deleted product's gift, and a tier left with none", () => {
    const copy = toStorefrontRewards({
      ...sources,
      handles: new Map([["gid://shopify/ProductVariant/11", "point-protectors"]])
    })
    expect(copy.gifts?.tiers.map(({ id }) => id)).toEqual(["t1"])
  })

  it("promises no reward that's off or that checkout can't give", () => {
    expect(toStorefrontRewards({ ...sources, giftsAtCheckout: false }).gifts).toBeNull()
    expect(
      toStorefrontRewards({ ...sources, settings: { ...settings, gifts: { ...gifts, on: false } } }).gifts
    ).toBeNull()
    expect(toStorefrontRewards({ ...sources, freeShippingZones: [] }).freeShipping).toBeNull()
    const off = { ...settings, freeShipping: { ...settings.freeShipping, on: false } }
    expect(toStorefrontRewards({ ...sources, settings: off }).freeShipping).toBeNull()
  })
})
