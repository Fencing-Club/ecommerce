import { describe, expect, it } from "vitest"
import type { AdminQuery } from "../shared/adminApi"
import { emptyStoreFacts, type StoreFacts } from "../shared/storeFacts"
import {
  type DeliveryMethod,
  type DeliveryZone,
  fulfillmentDays,
  shippingZones,
  syncStoreFacts,
  withShopifyFacts
} from "../shared/storeFactsSync"

const usd = (amount: string) => ({ amount, currencyCode: "USD" })

const method = (
  name: string,
  amount: string | null,
  conditions: DeliveryMethod["methodConditions"] = []
): DeliveryMethod => ({
  id: `gid://shopify/DeliveryMethodDefinition/${name}`,
  name,
  active: true,
  rateProvider:
    amount === null
      ? { __typename: "DeliveryParticipant" }
      : { __typename: "DeliveryRateDefinition", price: usd(amount) },
  methodConditions: conditions
})

const atLeast = (amount: string) => ({
  field: "TOTAL_PRICE" as const,
  operator: "GREATER_THAN_OR_EQUAL_TO" as const,
  conditionCriteria: { __typename: "MoneyV2", ...usd(amount) }
})

const atMost = (amount: string) => ({
  field: "TOTAL_PRICE" as const,
  operator: "LESS_THAN_OR_EQUAL_TO" as const,
  conditionCriteria: { __typename: "MoneyV2", ...usd(amount) }
})

const zone = (id: string, countries: (string | null)[], methods: DeliveryMethod[]): DeliveryZone => ({
  zone: {
    id,
    name: id,
    countries: countries.map((countryCode) => ({ code: { countryCode, restOfWorld: countryCode === null } }))
  },
  methodDefinitions: { nodes: methods }
})

describe("shippingZones", () => {
  it("keeps the cheapest flat rate for each range of order totals", () => {
    const zones = shippingZones([
      zone(
        "Domestic",
        ["US", "PR"],
        [
          method("Standard", "8.0", [atMost("74.99")]),
          method("Express", "20.0", [atMost("74.99")]),
          method("Free", "0.0", [atLeast("75.0")])
        ]
      )
    ])
    expect(zones).toEqual([
      {
        id: "Domestic",
        name: "Domestic",
        countries: ["US", "PR"],
        rates: [
          { ...usd("8.0"), maxOrder: usd("74.99") },
          { ...usd("0.0"), minOrder: usd("75.0") }
        ],
        checkoutRates: false
      }
    ])
  })

  it("notes rates worked out at checkout without listing them, and leaves out inactive ones", () => {
    const [canada] = shippingZones([
      zone("Canada", ["CA"], [method("Carrier", null), { ...method("Old", "1.0"), active: false }])
    ])
    expect(canada).toMatchObject({ rates: [], checkoutRates: true })
  })

  it("keeps a zone whose rates all go by weight", () => {
    const byWeight = method("Heavy", "50.0", [
      { field: "TOTAL_WEIGHT", operator: "GREATER_THAN_OR_EQUAL_TO", conditionCriteria: { __typename: "Weight" } }
    ])
    const [domestic] = shippingZones([zone("Domestic", ["US"], [byWeight])])
    expect(domestic).toMatchObject({ countries: ["US"], rates: [], checkoutRates: true })
  })

  it("leaves out the rest of the world and zones with nothing to say", () => {
    expect(shippingZones([zone("World", [null], [method("Flat", "30.0")]), zone("Empty", ["MX"], [])])).toEqual([])
  })
})

describe("fulfillmentDays", () => {
  it("reads Shopify's business days", () => {
    expect(fulfillmentDays("P2D")).toBe(2)
    expect(fulfillmentDays(null)).toBeUndefined()
    expect(fulfillmentDays("PT4H")).toBeUndefined()
  })
})

const domestic = { id: "zone-1", name: "Domestic", countries: ["US"], rates: [usd("8.0")], checkoutRates: false }

describe("withShopifyFacts", () => {
  it("takes Shopify's values and keeps what staff entered", () => {
    const stored: StoreFacts = {
      ...emptyStoreFacts,
      shipping: {
        cutoff: "13:00",
        days: ["Monday"],
        fulfillmentDays: 5,
        zones: [
          { ...domestic, rates: [usd("6.0")], transit: { min: 2, max: 4 } },
          {
            id: "zone-gone",
            name: "Gone",
            countries: ["MX"],
            rates: [],
            checkoutRates: true,
            transit: { min: 5, max: 9 }
          }
        ]
      },
      location: { latitude: 1, longitude: 2 }
    }
    expect(withShopifyFacts(stored, { fulfillmentDays: 1, zones: [domestic] })).toEqual({
      ...emptyStoreFacts,
      shipping: {
        cutoff: "13:00",
        days: ["Monday"],
        fulfillmentDays: 1,
        zones: [{ ...domestic, transit: { min: 2, max: 4 } }]
      }
    })
  })

  it("leaves shipping out when neither Shopify nor staff say anything about it", () => {
    expect(withShopifyFacts(emptyStoreFacts, { zones: [] })).toEqual(emptyStoreFacts)
  })
})

/** The Admin API with a store's sources, recording each write of the facts. */
function fakeAdmin(stored: unknown) {
  const writes: unknown[] = []
  const query: AdminQuery = async <Data>(document: string, options?: { variables?: Record<string, unknown> }) => {
    if (document.includes("query StoreFactsSources")) {
      return {
        data: {
          shop: {
            id: "gid://shopify/Shop/1",
            shopAddress: { latitude: 47.75, longitude: -122.16 },
            storeFacts: stored === undefined ? null : { jsonValue: stored }
          },
          deliveryPromiseSettings: { processingTime: "P2D" },
          deliveryProfiles: {
            nodes: [
              {
                default: false,
                profileLocationGroups: [
                  { locationGroupZones: { nodes: [zone("Custom", ["GB"], [method("Flat", "9.0")])] } }
                ]
              },
              {
                default: true,
                profileLocationGroups: [
                  { locationGroupZones: { nodes: [zone("zone-1", ["US"], [method("Flat", "8.0")])] } }
                ]
              }
            ]
          }
        } as Data
      }
    }
    const metafields = options?.variables?.metafields as { value: string }[]
    writes.push(JSON.parse(metafields[0].value))
    return { data: { metafieldsSet: { userErrors: [] } } as Data }
  }
  return { query, writes }
}

const synced: StoreFacts = {
  ...emptyStoreFacts,
  shipping: { fulfillmentDays: 2, zones: [{ ...domestic, name: "zone-1" }] },
  location: { latitude: 47.75, longitude: -122.16 }
}

describe("syncStoreFacts", () => {
  it("writes the general profile's zones, fulfillment time and location for a new store", async () => {
    const admin = fakeAdmin(undefined)
    await expect(syncStoreFacts(admin.query)).resolves.toEqual(synced)
    expect(admin.writes).toEqual([synced])
  })

  it("doesn't write facts that didn't change", async () => {
    const admin = fakeAdmin(synced)
    await syncStoreFacts(admin.query)
    expect(admin.writes).toEqual([])
  })

  it("saves what staff entered with Shopify's latest values", async () => {
    const admin = fakeAdmin(synced)
    const entered: StoreFacts = {
      ...synced,
      closures: [{ name: "Winter break", startsOn: "2026-12-24", endsOn: "2027-01-02" }]
    }
    await syncStoreFacts(admin.query, entered)
    expect(admin.writes).toEqual([entered])
  })
})
