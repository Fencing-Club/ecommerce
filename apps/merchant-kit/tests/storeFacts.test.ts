import { describe, expect, it } from "vitest"
import { emptyStoreFacts, parseStoreFacts, type StoreFacts } from "../shared/storeFacts"

const facts: StoreFacts = {
  version: 1,
  returns: {
    window: "days",
    days: 30,
    countries: ["US", "CA"],
    methods: ["mail"],
    fee: "flat",
    flatFee: { amount: "7.50", currencyCode: "USD" },
    defectsFree: true,
    restockingPercent: 10,
    label: "print",
    conditions: ["new"],
    refunds: ["full", "exchange"]
  },
  shipping: {
    cutoff: "13:00",
    days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    fulfillmentDays: 2,
    zones: [
      {
        id: "gid://shopify/DeliveryZone/1",
        name: "Domestic",
        countries: ["US"],
        rates: [{ amount: "0.0", currencyCode: "USD", minOrder: { amount: "75.0", currencyCode: "USD" } }],
        checkoutRates: false,
        transit: { min: 2, max: 5 }
      }
    ]
  },
  closures: [{ name: "Winter break", startsOn: "2026-12-24", endsOn: "2027-01-02", shipsOn: "2027-01-04" }],
  supportHours: [{ day: "Monday", opens: "09:00", closes: "17:00" }],
  contacts: [{ type: "sales", name: "Club orders", email: "clubs@example.com", phone: "+14255550100" }],
  hours: [{ day: "Saturday", opens: "10:00", closes: "16:00" }],
  location: { latitude: 47.75, longitude: -122.16 }
}

describe("parseStoreFacts", () => {
  it("reads every fact staff and Shopify give", () => {
    expect(parseStoreFacts(structuredClone(facts))).toEqual(facts)
  })

  it("reads nothing from another version, which this code doesn't know", () => {
    expect(parseStoreFacts({ ...facts, version: 2 })).toBeUndefined()
    expect(parseStoreFacts("facts")).toBeUndefined()
  })

  it("reads a store with no facts yet", () => {
    expect(parseStoreFacts({ version: 1 })).toEqual(emptyStoreFacts)
  })

  it.each([
    ["a finite window without days", { window: "days", days: undefined }],
    ["a window longer than a year", { days: 400 }],
    ["no countries", { countries: [] }],
    [
      "more than 50 countries",
      { countries: Array.from({ length: 51 }, (_, i) => `A${String.fromCharCode(65 + (i % 26))}`) }
    ],
    ["a flat fee of nothing", { flatFee: { amount: "0", currencyCode: "USD" } }],
    ["a restocking fee over 100%", { restockingPercent: 120 }],
    ["an unknown return method", { methods: ["drone"] }],
    ["a country twice", { countries: ["US", "US"] }]
  ])("drops a return policy with %s", (_, change) => {
    const parsed = parseStoreFacts({ ...facts, returns: { ...facts.returns, ...change } })
    expect(parsed?.returns).toBeUndefined()
    expect(parsed?.shipping).toEqual(facts.shipping)
  })

  it("keeps the days of a finite window only", () => {
    const parsed = parseStoreFacts({ ...facts, returns: { ...facts.returns, window: "unlimited" } })
    expect(parsed?.returns?.days).toBeUndefined()
  })

  it("keeps the other entries of a list when one is invalid", () => {
    const parsed = parseStoreFacts({
      ...facts,
      closures: [...facts.closures, { name: "Backwards", startsOn: "2027-02-10", endsOn: "2027-02-01" }],
      contacts: [...facts.contacts, { type: "sales", phone: "425 555 0100" }],
      hours: [...facts.hours, { day: "Sunday", opens: "16:00", closes: "10:00" }]
    })
    expect(parsed?.closures).toEqual(facts.closures)
    expect(parsed?.contacts).toEqual(facts.contacts)
    expect(parsed?.hours).toEqual(facts.hours)
  })

  it("drops a zone with no countries and a closure that ships before it ends", () => {
    const parsed = parseStoreFacts({
      ...facts,
      shipping: {
        ...facts.shipping,
        zones: [
          ...(facts.shipping?.zones ?? []),
          { id: "2", name: "None", countries: [], rates: [], checkoutRates: true }
        ]
      },
      closures: [{ name: "Inventory", startsOn: "2027-03-01", endsOn: "2027-03-03", shipsOn: "2027-03-02" }]
    })
    expect(parsed?.shipping?.zones).toEqual(facts.shipping?.zones)
    expect(parsed?.closures).toEqual([])
  })

  it("drops an impossible date", () => {
    const parsed = parseStoreFacts({
      ...facts,
      closures: [{ name: "Leap", startsOn: "2027-02-29", endsOn: "2027-03-01" }]
    })
    expect(parsed?.closures).toEqual([])
  })
})
