import { describe, expect, it } from "vitest"
import { freeShippingMinimum, returnDays, storeValuesFor, type ValueShopper } from "../shared/trustSignalValues"

const now = new Date("2026-12-12T18:00:00Z")
const shopper = (changes: Partial<ValueShopper> = {}): ValueShopper => ({ country: "US", tags: [], now, ...changes })

const rewards = (changes: Record<string, unknown> = {}) => ({
  freeShipping: {
    startsAt: null,
    endsAt: null,
    customers: null,
    minimums: [
      { minimum: 375, countries: ["US"] },
      { minimum: 500, countries: ["CA", "MX"] }
    ],
    ...changes
  }
})

const facts = (returns: Record<string, unknown>) => ({ version: 1, returns })

describe("freeShippingMinimum", () => {
  it("uses the minimum whose zone lists the shopper's country", () => {
    expect(freeShippingMinimum(rewards(), shopper())).toBe(375)
    expect(freeShippingMinimum(rewards(), shopper({ country: "MX" }))).toBe(500)
  })

  it("falls back to Rest of world, and is missing where no zone reaches", () => {
    expect(freeShippingMinimum(rewards(), shopper({ country: "GB" }))).toBeUndefined()
    const withRest = rewards({
      minimums: [
        { minimum: 375, countries: ["US"] },
        { minimum: 600, countries: ["*"] }
      ]
    })
    expect(freeShippingMinimum(withRest, shopper({ country: "GB" }))).toBe(600)
  })

  it("is missing while free shipping is off or outside its dates", () => {
    expect(freeShippingMinimum({ freeShipping: null }, shopper())).toBeUndefined()
    expect(freeShippingMinimum(rewards({ startsAt: "2026-12-20T08:00:00Z" }), shopper())).toBeUndefined()
    expect(freeShippingMinimum(rewards({ endsAt: "2026-12-01T08:00:00Z" }), shopper())).toBeUndefined()
  })

  it("follows the customer rule", () => {
    const members = rewards({ customers: { match: "any", tags: ["club"] } })
    expect(freeShippingMinimum(members, shopper())).toBeUndefined()
    expect(freeShippingMinimum(members, shopper({ tags: ["club"] }))).toBe(375)
    const notWholesale = rewards({ customers: { match: "none", tags: ["wholesale"] } })
    expect(freeShippingMinimum(notWholesale, shopper())).toBe(375)
    expect(freeShippingMinimum(notWholesale, shopper({ tags: ["wholesale"] }))).toBeUndefined()
  })
})

describe("returnDays", () => {
  it("gives the window in days where returns run for a set time", () => {
    expect(returnDays(facts({ window: "days", days: 30, countries: ["US"] }), "US")).toBe(30)
    expect(returnDays(facts({ window: "days", days: 30, countries: ["US"] }), "CA")).toBeUndefined()
    expect(returnDays(facts({ window: "unlimited", days: null, countries: ["US"] }), "US")).toBeUndefined()
    expect(returnDays({ version: 2, returns: { window: "days", days: 30, countries: ["US"] } }, "US")).toBeUndefined()
  })
})

describe("storeValuesFor", () => {
  const sources = {
    rewards: rewards(),
    facts: facts({ window: "days", days: 30, countries: ["US"] }),
    shopEmail: "help@fencing.club",
    shopPhone: " ",
    shopper: shopper(),
    currency: "USD",
    shopCurrency: "USD",
    locale: "en-US"
  }

  it("gives every value the shopper has", () => {
    expect(storeValuesFor(sources)).toEqual({
      free_shipping_minimum: "$375",
      return_days: "30",
      support_email: "help@fencing.club"
    })
  })

  it("leaves out the minimum for a shopper paying in another currency", () => {
    expect(storeValuesFor({ ...sources, currency: "CAD" })).not.toHaveProperty("free_shipping_minimum")
  })
})
it("suppresses ambiguous, restricted or unknown shipping destinations", () => {
  const zone = { minimum: 100, countries: ["US"] }
  for (const minimums of [
    [zone, zone],
    [{ ...zone, methods: ["Express"] }],
    [{ ...zone, provinces: ["WA"] }],
    [{ ...zone, profileId: "special" }]
  ]) {
    expect(freeShippingMinimum(rewards({ minimums }), shopper())).toBeUndefined()
  }
  expect(
    freeShippingMinimum(rewards({ minimums: [{ ...zone, countries: ["*"] }] }), shopper({ country: "" }))
  ).toBeUndefined()
})
