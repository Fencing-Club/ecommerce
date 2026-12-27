import { describe, expect, it } from "vitest"
import {
  type CustomGift,
  deliveryConfig,
  discountConfig,
  emptyRewardsSettings,
  chosenCustomGifts,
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
import { giftsFor } from "../shared/rewardsCheckout"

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

/** A tier with no rules of its own. */
const tier = (id: string, minimum: number, tierGifts: Tier["gifts"]): Tier => ({
  id,
  minimum,
  amounts: {},
  customers: null,
  startsAt: null,
  endsAt: null,
  gifts: tierGifts
})

const gifts: GiftSettings = {
  on: true,
  startsAt: "2026-12-01T08:00:00.000Z",
  endsAt: null,
  customers: { match: "none", tags: ["Wholesale"] },
  counting: null,
  oncePerCustomer: true,
  addCustomGiftsToOrders: true,
  tiers: [tier("t2", 275, [journal]), tier("t1", 175, [protectors, socks, towel])]
}

/** A time while gifts run. */
const now = Date.parse("2026-12-10T00:00:00Z")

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
  customGifts: tier.gifts.flatMap((gift) => (gift.on && gift.type === "custom" ? [gift.id] : []))
})

describe("parseRewardsSettings", () => {
  it("keeps valid settings", () => {
    expect(parseRewardsSettings(structuredClone(settings))).toEqual(settings)
  })

  it("reads settings saved before counting, currencies and tier rules as counting everything with no tier rules", () => {
    const { counting, ...older } = gifts
    const olderTiers = older.tiers.map(({ id, minimum, gifts: tierGifts }) => ({ id, minimum, gifts: tierGifts }))
    expect(counting).toBeNull()
    expect(parseRewardsSettings({ ...settings, gifts: { ...older, tiers: olderTiers } })).toEqual(settings)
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
      { key: "mk_rewards:t1", value: "g2" },
      { key: "Gift wrap", value: "Yes" }
    ]
    expect(orderCustomGifts(gifts, "USD", attributes)).toEqual(["Club Socks [mk_rewards:g2]"])
    expect(orderCustomGifts({ ...gifts, addCustomGiftsToOrders: false }, "USD", attributes)).toEqual([])
  })

  it("leaves out a choice that isn't one of its tier's custom gifts", () => {
    const attributes = [
      { key: "Free gift at $100", value: "Club Socks" },
      { key: "mk_rewards:t1", value: "Gold Medal" },
      { key: "mk_rewards:t2", value: "Training Journal" }
    ]
    expect(orderCustomGifts(gifts, "USD", attributes)).toEqual([])
  })
})

describe("chosenCustomGifts", () => {
  it("finds the custom gifts an order chose, whether or not they go on orders", () => {
    const attributes = [{ key: "mk_rewards:t1", value: "g2" }]
    expect(chosenCustomGifts({ ...gifts, addCustomGiftsToOrders: false }, "USD", attributes)).toEqual([socks])
  })
})

describe("giftAttribute", () => {
  it("keys the slot by tier ID across currency and threshold edits", () => {
    expect(giftAttribute("t1")).toBe("mk_rewards:t1")
    expect(orderCustomGifts(gifts, "USD", [{ key: "Free gift at $175", value: "Club Socks" }])).toEqual([])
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
    expect(discountConfig(gifts, offered, now)).toEqual({
      tiers: [
        {
          id: "t1",
          minimum: 175,
          amounts: {},
          customers: null,
          products: [{ id: "g1", variantId: "gid://shopify/ProductVariant/11" }]
        },
        {
          id: "t2",
          minimum: 275,
          amounts: {},
          customers: null,
          products: [{ id: "g4", variantId: "gid://shopify/ProductVariant/21" }]
        }
      ],
      match: "none",
      customerTags: ["Wholesale"],
      limitTags: ["Rewards gift"],
      tags: ["Wholesale", "Rewards gift"],
      counting: "all",
      collectionIds: []
    })
  })

  it("has no rule or limit tags for everyone", () => {
    const config = discountConfig({ ...gifts, customers: null, oncePerCustomer: false }, offered, now)
    expect(config).toMatchObject({ match: null, customerTags: [], limitTags: [], tags: [] })
  })

  it("passes the counting collections, a tier's own amounts and customer rule, and asks about every tag once", () => {
    const club = {
      ...tier("t2", 275, [journal]),
      amounts: { CAD: 400 },
      customers: { match: "any" as const, tags: ["Club member", "Wholesale"] }
    }
    const config = discountConfig(
      {
        ...gifts,
        counting: { mode: "except", collectionIds: ["gid://shopify/Collection/9"] },
        tiers: [club, gifts.tiers[1]]
      },
      offered,
      now
    )
    expect(config).toMatchObject({
      counting: "except",
      collectionIds: ["gid://shopify/Collection/9"],
      tags: ["Wholesale", "Rewards gift", "Club member"]
    })
    expect(config.tiers[1]).toEqual({
      id: "t2",
      minimum: 275,
      amounts: { CAD: 400 },
      customers: { match: "any", tags: ["Club member", "Wholesale"] },
      products: [{ id: "g4", variantId: "gid://shopify/ProductVariant/21" }]
    })
  })

  it("offers no gifts for a tier outside its own dates", () => {
    const later = { ...tier("t2", 275, [journal]), startsAt: "2026-12-26T08:00:00Z", endsAt: "2027-01-01T08:00:00Z" }
    const config = discountConfig({ ...gifts, tiers: [later] }, offered, now)
    expect(config.tiers[0].products).toEqual([])
    expect(
      discountConfig({ ...gifts, tiers: [later] }, offered, Date.parse("2026-12-27T00:00:00Z")).tiers[0]
    ).toMatchObject({ products: [{ id: "g4", variantId: "gid://shopify/ProductVariant/21" }] })
  })
})

describe("validationConfig", () => {
  const store = { currency: "USD", timeZone: "America/Los_Angeles" }

  it("names each tier's cart attribute and gives the dates in the store's time zone", () => {
    const config = validationConfig(gifts, offered, store, now)
    expect(config.tiers).toEqual([
      {
        id: "t1",
        minimum: 175,
        amounts: {},
        customers: null,
        products: [{ id: "g1", variantId: "gid://shopify/ProductVariant/11" }],
        customGifts: ["g2"],
        inactiveCustom: ["g3"],
        attribute: "mk_rewards:t1"
      },
      {
        id: "t2",
        minimum: 275,
        amounts: {},
        customers: null,
        products: [{ id: "g4", variantId: "gid://shopify/ProductVariant/21" }],
        customGifts: [],
        attribute: "mk_rewards:t2"
      }
    ])
    expect(config).toMatchObject({
      attribute1: "mk_rewards:t1",
      attribute2: "mk_rewards:t2",
      attribute3: null,
      attribute10: null,
      startsAt: "2026-12-01T00:00:00",
      endsAt: "2999-12-31T23:59:59"
    })
  })

  it("lists every tier with no gifts while gifts are off, so a gift left in a cart is stopped", () => {
    const config = validationConfig({ ...gifts, on: false }, offered, store, now)
    expect(config.tiers.map(({ products, customGifts }) => [...products, ...customGifts])).toEqual([[], []])
    expect(config.attribute1).toBe("mk_rewards:t1")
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
    ]),
    collections: new Map([
      ["gid://shopify/Collection/9", { id: "gid://shopify/Collection/9", handle: "sale", title: "Sale" }]
    ]),
    stock: new Map<string, number>()
  }

  it("preserves a previously saved recipient tag", () => {
    const saved = { ...settings, gifts: { ...gifts, exclusionTag: "Club recipient" } }
    expect(parseRewardsSettings(saved).gifts.exclusionTags).toEqual(["Club recipient"])
  })

  it("uses any selected tag in both Functions and Liquid and keeps the list when disabled", () => {
    const exclusionTags = ["Club recipient", "Member gift"]
    const configured = { ...settings, gifts: { ...gifts, exclusionTags } }
    const parsed = parseRewardsSettings(configured)
    expect(parsed).toEqual(configured)
    for (const config of [
      discountConfig(parsed.gifts, offered, now),
      validationConfig(parsed.gifts, offered, { currency: "USD", timeZone: "America/Los_Angeles" }, now)
    ]) {
      expect(config.limitTags).toEqual(exclusionTags)
      expect(config.tags).not.toContain("Rewards gift")
      for (const tag of exclusionTags) {
        expect(config.tags).toContain(tag)
        expect(giftsFor(config, [{ tag, hasTag: true }])).toBe(false)
      }
      expect(giftsFor(config, [])).toBe(true)
      expect(giftsFor(config, [{ tag: "Rewards gift", hasTag: true }])).toBe(true)
    }
    expect(toStorefrontRewards({ ...sources, settings: parsed }).gifts?.exclusionTags).toEqual(exclusionTags)
    const disabled = { ...parsed.gifts, oncePerCustomer: false }
    expect(discountConfig(disabled, offered, now).limitTags).toEqual([])
    expect(
      toStorefrontRewards({ ...sources, settings: { ...parsed, gifts: disabled } }).gifts?.exclusionTags
    ).toBeUndefined()
    expect(parseRewardsSettings({ ...parsed, gifts: disabled }).gifts.exclusionTags).toEqual(exclusionTags)
  })

  it("copies the rewards the storefront shows: gifts that are on, and minimums with their countries", () => {
    expect(toStorefrontRewards(sources)).toEqual({
      customChoices: [{ id: "t1", choices: ["g2", "g3"] }],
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
        counting: null,
        tiers: [
          {
            id: "t1",
            minimum: 175,
            amounts: {},
            startsAt: null,
            endsAt: null,
            customers: null,
            attribute: "mk_rewards:t1",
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
                value: 12,
                available: true
              }
            ]
          },
          {
            id: "t2",
            minimum: 275,
            amounts: {},
            startsAt: null,
            endsAt: null,
            customers: null,
            attribute: "mk_rewards:t2",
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

  it("marks a custom gift whose stock ran out as unavailable", () => {
    const copy = toStorefrontRewards({ ...sources, stock: new Map([["g2", 0]]) })
    expect(copy.gifts?.tiers[0].gifts.find(({ id }) => id === "g2")).toMatchObject({ available: false })
    const tracked = toStorefrontRewards({ ...sources, stock: new Map([["g2", 3]]) })
    expect(tracked.gifts?.tiers[0].gifts.find(({ id }) => id === "g2")).toMatchObject({ available: true })
  })

  it("withholds offers when a counting collection cannot be verified", () => {
    const counting = {
      mode: "only" as const,
      collectionIds: ["gid://shopify/Collection/9", "gid://shopify/Collection/10"]
    }
    const copy = toStorefrontRewards({ ...sources, settings: { ...settings, gifts: { ...gifts, counting } } })
    expect(copy.gifts).toBeNull()
  })

  it("carries a tier's own amounts, dates and customer rule", () => {
    const club = {
      ...tier("t2", 275, [journal]),
      amounts: { CAD: 400 },
      customers: { match: "any" as const, tags: ["Club member"] },
      startsAt: "2026-12-01T08:00:00.000Z",
      endsAt: "2026-12-25T08:00:00.000Z"
    }
    const copy = toStorefrontRewards({ ...sources, settings: { ...settings, gifts: { ...gifts, tiers: [club] } } })
    expect(copy.gifts?.tiers[0]).toMatchObject({
      amounts: { CAD: 400 },
      customers: { match: "any", tags: ["Club member"] },
      startsAt: "2026-12-01T08:00:00.000Z",
      endsAt: "2026-12-25T08:00:00.000Z"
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
