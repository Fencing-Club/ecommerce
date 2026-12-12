import { describe, expect, it } from "vitest"
import type { GiftSettings } from "../shared/rewards"
import {
  belowTier,
  destinationZone,
  freeShippingCost,
  freeShippingMinimum,
  giftSubtotal,
  gotFreeShipping,
  orderGiftRewards,
  type ResultLine,
  type ResultRate,
  resultRows,
  type ResultZone,
  unknownReasons
} from "../shared/rewardsResults"

const gifts: GiftSettings = {
  on: true,
  startsAt: null,
  endsAt: null,
  customers: null,
  counting: null,
  oncePerCustomer: false,
  addCustomGiftsToOrders: true,
  tiers: [
    {
      id: "t2",
      minimum: 275,
      amounts: {},
      customers: null,
      startsAt: null,
      endsAt: null,
      gifts: [
        {
          id: "g2",
          type: "custom",
          name: "Club Socks",
          imageId: null,
          image: null,
          description: "One pair",
          count: 1,
          value: 12,
          cost: 4.5,
          on: true
        },
        {
          id: "g3",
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
    },
    {
      id: "t1",
      minimum: 175,
      amounts: { CAD: 230 },
      customers: null,
      startsAt: null,
      endsAt: null,
      gifts: [
        {
          id: "g1",
          type: "product",
          productId: "gid://shopify/Product/1",
          variantId: "gid://shopify/ProductVariant/11",
          name: "Point Protectors",
          description: "Three in a pack",
          count: 3,
          on: true
        }
      ]
    }
  ]
}

const giftLine: ResultLine = { reward: "t1", variantId: "gid://shopify/ProductVariant/11", unitCost: 2.4, free: true }
const jacket: ResultLine = { reward: null, variantId: "gid://shopify/ProductVariant/5", unitCost: 80, free: false }

describe("orderGiftRewards", () => {
  const usd = { store: "USD", order: "USD" }

  it("finds a free gift line for its tier and a custom gift chosen for another, each at its cost", () => {
    const attributes = [{ key: "Free gift at $275", value: "Club Socks" }]
    expect(orderGiftRewards(gifts, usd, attributes, [jacket, giftLine])).toEqual([
      { tierId: "t1", minimum: 175, presentmentMinimum: null, cost: { amount: 2.4 } },
      { tierId: "t2", minimum: 275, presentmentMinimum: null, cost: { amount: 4.5 } }
    ])
  })

  it("keeps a tier's own amount in the order's currency, when it has one", () => {
    const attributes = [{ key: "Free gift at $275", value: "Club Socks" }]
    const rewards = orderGiftRewards(gifts, { store: "USD", order: "CAD" }, attributes, [giftLine])
    expect(rewards.map(({ minimum, presentmentMinimum }) => ({ minimum, presentmentMinimum }))).toEqual([
      { minimum: 175, presentmentMinimum: 230 },
      { minimum: 275, presentmentMinimum: null }
    ])
  })

  it("says a gift's cost is unknown when it has no cost per item or entered cost", () => {
    const attributes = [{ key: "Free gift at $275", value: "Sticker Pack" }]
    const unpriced = { ...giftLine, unitCost: null }
    expect(orderGiftRewards(gifts, usd, attributes, [unpriced]).map(({ cost }) => cost)).toEqual([
      { unknown: "gift-without-cost" },
      { unknown: "gift-without-cost" }
    ])
  })

  it("leaves out a line that was paid for, names another variant, or names no tier, and a choice that isn't a gift", () => {
    const lines = [
      { ...giftLine, free: false },
      { ...giftLine, variantId: jacket.variantId },
      { ...giftLine, reward: "t9" }
    ]
    const attributes = [{ key: "Free gift at $275", value: "Free Jacket" }]
    expect(orderGiftRewards(gifts, usd, attributes, lines)).toEqual([])
  })
})

describe("gotFreeShipping", () => {
  const names = new Set(["Free shipping"])

  it("is a $0 shipping line named for the free rate", () => {
    expect(gotFreeShipping([{ title: "Free shipping", carrier: false, price: 0 }], names)).toBe(true)
  })

  it("isn't another rate, a carrier's rate of that name, or a paid one", () => {
    expect(gotFreeShipping([{ title: "Local pickup", carrier: false, price: 0 }], names)).toBe(false)
    expect(gotFreeShipping([{ title: "Free shipping", carrier: true, price: 0 }], names)).toBe(false)
    expect(gotFreeShipping([{ title: "Free shipping", carrier: false, price: 9 }], names)).toBe(false)
  })
})

const free: ResultRate = {
  id: "free",
  name: "Free shipping",
  active: true,
  price: 0,
  conditions: [{ on: "price", bound: "atLeast", value: 375 }]
}
const rate = (name: string, price: number | null, conditions: ResultRate["conditions"] = []): ResultRate => ({
  id: `${name}-${price}`,
  name,
  active: true,
  price,
  conditions
})
const zone = (rates: ResultRate[], countries = [{ code: "US", provinces: [] as string[] }]): ResultZone => ({
  countries,
  rates: [free, ...rates]
})
const managed = new Set(["free"])
const order = { subtotal: 420, weight: 1800 }

describe("freeShippingCost", () => {
  it("is the cheapest other rate the order could have picked", () => {
    const rates = [
      rate("Express", 32),
      rate("Standard", 12),
      rate("Economy", 7, [{ on: "weight", bound: "atMost", value: 1000 }])
    ]
    expect(freeShippingCost([zone(rates)], managed, order)).toEqual({ amount: 12 })
  })

  it("leaves out rates that are off", () => {
    const rates = [{ ...rate("Standard", 12), active: false }, rate("Express", 32)]
    expect(freeShippingCost([zone(rates)], managed, order)).toEqual({ amount: 32 })
  })

  it("takes the paid rate that goes highest when the paid rates stop below the order's total", () => {
    const rates = [
      rate("Standard", 6, [{ on: "price", bound: "atMost", value: 99.99 }]),
      rate("Standard", 10, [
        { on: "price", bound: "atLeast", value: 100 },
        { on: "price", bound: "atMost", value: 374.99 }
      ]),
      rate("Express", 25, [{ on: "price", bound: "atMost", value: 374.99 }])
    ]
    expect(freeShippingCost([zone(rates)], managed, order)).toEqual({ amount: 10 })
  })

  it("can't price a zone with a carrier-calculated rate", () => {
    expect(freeShippingCost([zone([rate("Standard", 12), rate("UPS", null)])], managed, order)).toEqual({
      unknown: "carrier-shipping"
    })
  })

  it("can't price a zone with no other rate for the order", () => {
    const heavy = rate("Standard", 12, [{ on: "weight", bound: "atMost", value: 1000 }])
    expect(freeShippingCost([zone([heavy])], managed, order)).toEqual({ unknown: "no-other-rate" })
    expect(freeShippingCost([], managed, order)).toEqual({ unknown: "no-other-rate" })
  })

  it("adds a rate's prices together across shipping profiles, for names every profile has", () => {
    const general = zone([rate("Standard", 12), rate("Express", 30)])
    const blades = zone([rate("Express", 15), rate("Oversize", 5)])
    expect(freeShippingCost([general, blades], managed, order)).toEqual({ amount: 45 })
  })
})

describe("freeShippingMinimum", () => {
  it("is the order total the free rate starts at", () => {
    expect(freeShippingMinimum([zone([rate("Standard", 12)])], managed)).toBe(375)
  })

  it("takes the highest when the order's profiles start it at different totals", () => {
    const blades = {
      countries: [],
      rates: [{ ...free, conditions: [{ on: "price" as const, bound: "atLeast" as const, value: 500 }] }]
    }
    expect(freeShippingMinimum([zone([]), blades], managed)).toBe(500)
  })

  it("is unknown when the free rate has no minimum total", () => {
    const anyWeight = { countries: [], rates: [{ ...free, conditions: [] }] }
    expect(freeShippingMinimum([anyWeight], managed)).toBeNull()
  })
})

describe("destinationZone", () => {
  const contiguous = zone([rate("Standard", 12)], [{ code: "US", provinces: ["CA", "WA"] }])
  const remote = { countries: [{ code: "US", provinces: ["AK", "HI"] }], rates: [rate("Standard", 30)] }
  const world = { countries: [{ code: "*", provinces: [] }], rates: [rate("International", 45)] }

  it("finds the zone with the order's country and province", () => {
    const zones = [remote, contiguous, world]
    expect(destinationZone(zones, { country: "US", province: "HI" }, managed)).toBe(remote)
    expect(destinationZone(zones, { country: "US", province: "WA" }, managed)).toBe(contiguous)
  })

  it("prefers the zone with the free rate when only the country is known", () => {
    expect(destinationZone([remote, contiguous], { country: "US", province: null }, managed)).toBe(contiguous)
  })

  it("falls back to Rest of world", () => {
    expect(destinationZone([contiguous, world], { country: "FR", province: null }, managed)).toBe(world)
  })
})

describe("resultRows", () => {
  it("puts free shipping first and the tiers by amount, to the cent, with no cost when none is known", () => {
    const rows = resultRows([
      { minimum: 275, orders: 41, sales: 13120.004, cost: null, priced: 0 },
      { minimum: null, orders: 64, sales: 27840, cost: 1152.0000001, priced: 62 },
      { minimum: 175, orders: 112, sales: 25760, cost: 896, priced: 112 }
    ])
    expect(rows).toEqual([
      { reward: "free-shipping", minimum: null, orders: 64, sales: 27840, cost: 1152 },
      { reward: "tier", minimum: 175, orders: 112, sales: 25760, cost: 896 },
      { reward: "tier", minimum: 275, orders: 41, sales: 13120, cost: null }
    ])
  })
})

describe("unknownReasons", () => {
  it("lists the reasons with orders in the page's order", () => {
    expect(
      unknownReasons([
        { reason: "gift-without-cost", orders: 1 },
        { reason: "no-other-rate", orders: 0 },
        { reason: "carrier-shipping", orders: 2 }
      ])
    ).toEqual([
      { reason: "carrier-shipping", orders: 2 },
      { reason: "gift-without-cost", orders: 1 }
    ])
  })
})

describe("giftSubtotal", () => {
  it("adds up the lines left at their price before discounts, leaving out gifts, gift cards and uncounted products", () => {
    expect(
      giftSubtotal([
        { reward: null, giftCard: false, counted: true, unitPrice: 210, quantity: 2 },
        { reward: null, giftCard: false, counted: true, unitPrice: 35.5, quantity: 0 },
        { reward: "t1", giftCard: false, counted: true, unitPrice: 18, quantity: 1 },
        { reward: null, giftCard: true, counted: true, unitPrice: 50, quantity: 1 },
        { reward: null, giftCard: false, counted: false, unitPrice: 100, quantity: 2 }
      ])
    ).toBe(420)
  })
})

describe("belowTier", () => {
  const tier = { tierMinimum: 175, presentmentMinimum: null, shippingMinimum: null }
  const freeShipping = { tierMinimum: null, presentmentMinimum: null, shippingMinimum: 375 }
  const refunded = { sales: 300, giftSubtotal: 330, presentmentGiftSubtotal: 330, refunded: true }

  it("is an order refunds took below free shipping's minimum, counted after discounts", () => {
    expect(belowTier(refunded, [tier, freeShipping])).toBe(true)
  })

  it("counts a gift's tier by its own subtotal, before discounts", () => {
    expect(belowTier(refunded, [tier])).toBe(false)
    expect(belowTier({ ...refunded, giftSubtotal: 174.99 }, [tier])).toBe(true)
  })

  it("isn't an order with no refund, or a reward whose amount isn't known", () => {
    expect(belowTier({ ...refunded, refunded: false }, [freeShipping])).toBe(false)
    expect(belowTier({ ...refunded, giftSubtotal: null }, [tier])).toBe(false)
    expect(belowTier(refunded, [{ ...freeShipping, shippingMinimum: null }])).toBe(false)
  })

  it("counts a tier with its own amount in the order's currency in that currency, as checkout did", () => {
    // A CA$230 tier, at $175 in the store's currency. What's left counts CA$232, or $170 at today's rate.
    const cad = { ...refunded, giftSubtotal: 170, presentmentGiftSubtotal: 232 }
    const ownAmount = { ...tier, presentmentMinimum: 230 }
    expect(belowTier(cad, [ownAmount])).toBe(false)
    expect(belowTier({ ...cad, giftSubtotal: 180, presentmentGiftSubtotal: 225 }, [ownAmount])).toBe(true)
    expect(belowTier(cad, [tier])).toBe(true)
  })

  it("is an order still at the amount, to the cent", () => {
    expect(belowTier({ ...refunded, sales: 374.999 }, [freeShipping])).toBe(false)
  })
})
