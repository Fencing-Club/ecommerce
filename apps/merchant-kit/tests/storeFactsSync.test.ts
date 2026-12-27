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
  it("excludes conditional rates even when a free rate is cheaper", () => {
    const zones = shippingZones([
      zone(
        "Domestic",
        ["US", "PR"],
        [
          method("Standard", "8.0", [atMost("74.99")]),
          method("Express", "20.0", [atMost("74.99")]),
          method("Free", "0.0", [atLeast("75.0")]),
          method("Public", "12.0")
        ]
      )
    ])
    expect(zones).toEqual([
      {
        id: "Domestic",
        name: "Domestic",
        countries: ["US", "PR"],
        rates: [usd("12.0")],
        checkoutRates: true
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
function fakeAdmin(stored: unknown, specialty = false) {
  const writes: unknown[] = []
  const query: AdminQuery = async <Data>(document: string, options?: { variables?: Record<string, unknown> }) => {
    if (document.includes("query ShippingModel")) {
      return Response.json({ data: { shop: { features: { marketDrivenShipping: false } } } }).json()
    }
    if (document.includes("query StoreFactsSources")) {
      return {
        data: {
          shop: {
            id: "gid://shopify/Shop/1",
            name: "Sample",
            url: "https://sample.test",
            contactEmail: "owner@sample.test",
            ianaTimezone: "UTC",
            features: { marketDrivenShipping: false },
            currencyCode: "USD",
            rewards: null,
            shopAddress: { latitude: 47.75, longitude: -122.16 },
            storeFacts: stored === undefined ? null : { jsonValue: stored, compareDigest: "digest" }
          },
          deliveryPromiseSettings: { processingTime: "P2D" },
          deliveryProfiles: {
            nodes: [
              ...(specialty
                ? [
                    {
                      default: false,
                      profileLocationGroups: [
                        { locationGroupZones: { nodes: [zone("Custom", ["GB"], [method("Flat", "9.0")])] } }
                      ]
                    }
                  ]
                : []),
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
    expect(metafields[0]).toMatchObject({ compareDigest: stored === undefined ? null : "digest" })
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
    await syncStoreFacts(admin.query, { entered, original: synced })
    expect(admin.writes).toEqual([entered])
  })

  it("refuses stale edits and leaves unsupported or incomplete stored settings untouched", async () => {
    for (const stored of [
      { ...synced, version: 2 },
      { ...synced, contacts: [{}] },
      { ...synced, shipping: { ...synced.shipping, cutoff: "16:00" } }
    ]) {
      const admin = fakeAdmin(stored)
      await expect(
        syncStoreFacts(admin.query, { entered: { ...synced, shipping: undefined }, original: synced })
      ).rejects.toThrow(/stored facts|facts changed/)
      expect(admin.writes).toEqual([])
    }
  })
  it("allows a retry of an already applied edit without a second write", async () => {
    const admin = fakeAdmin(synced)
    await expect(syncStoreFacts(admin.query, { entered: synced, original: emptyStoreFacts })).resolves.toEqual(synced)
    expect(admin.writes).toEqual([])
  })
})

it("never promotes a specialty profile or provincial exception to a national price", async () => {
  const admin = fakeAdmin(undefined, true)
  const facts = await syncStoreFacts(admin.query)
  expect(facts.shipping?.zones[0]).toMatchObject({ rates: [], withheld: true })
  const canada = zone("Ontario", ["CA"], [method("Standard", "5")])
  const country = canada.zone.countries[0]
  if (!country) {
    throw new Error("Missing country")
  }
  country.provinces = [{ code: "ON" }]
  expect(shippingZones([canada])[0]).toMatchObject({ regions: ["CA-ON"], withheld: true, rates: [] })
})
it("reads independent method, zone and profile pages without advertising a restricted price", async () => {
  const owned = method("members", "0")
  const first = zone(
    "North",
    ["US"],
    Array.from({ length: 25 }, (_, n) => method("Member" + n, "0"))
  )
  first.methodDefinitions.pageInfo = { hasNextPage: true, endCursor: "methods" }
  const profile = (entry: DeliveryZone, more: boolean) => ({
    id: "a",
    default: true,
    profileLocationGroups: [
      {
        locationGroup: { id: "g" },
        locationGroupZones: { nodes: [entry], pageInfo: { hasNextPage: more, endCursor: "south" } }
      }
    ]
  })
  const calls: string[] = []
  const query: AdminQuery = async <Data>(doc: string, options?: { variables?: Record<string, unknown> }) => {
    const vars = options?.variables
    calls.push(String(vars?.after ?? vars?.method ?? vars?.zone ?? "root"))
    if (doc.includes("SetStoreFacts")) {
      return { data: { metafieldsSet: { userErrors: [] } } as Data }
    }
    if (doc.includes("StoreFactsGroup")) {
      return {
        data: {
          deliveryProfile: vars?.method
            ? profile(zone("North", ["US"], [method("Paid", "7")]), true)
            : profile(zone("South", ["MX"], [owned]), false)
        } as Data
      }
    }
    return {
      data: {
        shop: {
          id: "a",
          features: { marketDrivenShipping: false },
          currencyCode: "USD",
          shopAddress: { latitude: null, longitude: null },
          storeFacts: null,
          rewards: null
        },
        deliveryPromiseSettings: { processingTime: null },
        deliveryProfiles: {
          nodes: vars?.after ? [] : [profile(first, true)],
          pageInfo: { hasNextPage: !vars?.after, endCursor: "profiles" }
        }
      } as Data
    }
  }
  const updated = await syncStoreFacts(query)
  expect(updated.shipping?.zones).toMatchObject([{ rates: [usd("7")] }, { rates: [], withheld: true }])
  expect(calls).toContain("profiles")
  expect(calls).toContain("methods")
  expect(calls).toContain("south")
})

it("requires the exact reviewed identity, withdraws on change and preserves the saved policy", async () => {
  const review = {
    name: "Sample",
    url: "https://sample.test",
    email: "owner@sample.test",
    phone: "",
    currency: "USD",
    timeZone: "UTC",
    address: []
  }
  const entered = {
    ...synced,
    returns: { window: "none" as const, countries: ["US"], methods: [], fee: "customer" as const, refunds: [] }
  }
  const approved = await syncStoreFacts(fakeAdmin(synced).query, { original: synced, entered, review })
  expect(approved.publication?.identity).toEqual(review)
  await expect(
    syncStoreFacts(fakeAdmin(synced).query, {
      original: synced,
      entered,
      review: { ...review, email: "other@sample.test" }
    })
  ).rejects.toThrow(/latest store details/)
  // Saving with the confirmation cleared must remove even an old approval in the draft.
  const beforeDisable = fakeAdmin(approved)
  const paused = await syncStoreFacts(beforeDisable.query, { original: approved, entered: approved })
  expect(beforeDisable.writes).toHaveLength(1)
  expect(paused).toEqual(entered)
  // A theme returning to service cannot renew a withdrawn approval.
  const restored = await syncStoreFacts(fakeAdmin(paused).query, undefined, async () => "clear")
  expect(restored.publication).toBeUndefined()
  expect(restored.returns).toEqual(entered.returns)
  const conflict = await syncStoreFacts(fakeAdmin(approved).query, undefined, async () => "conflict")
  expect(conflict.publication).toBeUndefined()
  expect(conflict.returns).toEqual(entered.returns)
  const stale = { ...approved, publication: { identity: review, checkedOn: "2026-01-01" } }
  const unavailable = await syncStoreFacts(fakeAdmin(stale).query, undefined, async () => "unknown")
  expect(unavailable.publication?.checkedOn).toBe(stale.publication.checkedOn)
  const clear = await syncStoreFacts(fakeAdmin(stale).query, undefined, async () => "clear")
  expect(clear.publication?.checkedOn).toBe(new Date().toISOString().slice(0, 10))
  const changed = await syncStoreFacts(fakeAdmin(approved, true).query)
  expect(changed.publication).toBeUndefined()
  expect(changed.returns).toEqual(entered.returns)
})
