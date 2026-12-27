import { expect, it } from "vitest"
import type { AdminQuery } from "../shared/adminApi"
import { shippingTier } from "../shared/shippingRates"
import { emptyStoreFacts, type StoreFacts } from "../shared/storeFacts"
import { profilePrices } from "../shared/storeFactsProfiles"
import { completeFacts, shippingZones, syncStoreFacts, type DeliveryZone } from "../shared/storeFactsSync"

const amount = (value: string, currencyCode = "EUR") => ({ currencyCode, amount: value })
const weight = (value: number, unit = "GRAMS") => ({ value, unit })
const page = <T>(...nodes: T[]) => ({ nodes, pageInfo: { hasNextPage: false, endCursor: null as string | null } })
const minimum = amount("75")
const offer = {
  id: "standard",
  isActive: true,
  currency: "EUR",
  freeDeliveryMinimumValue: null,
  weight: page({
    conditions: { collectionsCount: null, originLocations: page({ id: "a" }) },
    rates: page({
      minWeight: weight(50),
      maxWeight: weight(3, "KILOGRAMS"),
      price: amount("7"),
      transitTimeMinSeconds: 86400,
      transitTimeMaxSeconds: 172800
    })
  })
}
const market = {
  id: "gid://shopify/Market/42",
  name: "France",
  type: "REGION",
  status: "ACTIVE",
  conditions: {
    conditionTypes: ["REGION"],
    regionsCondition: { regions: page({ __typename: "MarketRegionCountry", code: "FR" }) }
  }
}
const previous = {
  ...emptyStoreFacts,
  shipping: {
    zones: [
      {
        id: "old",
        name: "Previous",
        countries: ["FR"],
        checkoutRates: false,
        rates: [amount("8")],
        transit: { min: 2, max: 5 }
      }
    ]
  }
}
function setup() {
  const scopes = page({ handle: "read_markets" }, { handle: "read_locations" })
  const group = structuredClone(offer)
  const checkout = page<{ functionId: string; enabled: boolean }>()
  const config = { isEnabled: true, optionDefinitions: page(group) }
  const version = { version: "1" }
  const location = {
    id: "a",
    isActive: true,
    fulfillsOnlineOrders: true,
    inventoryLevels: { nodes: [{ id: "inventory" }] }
  }
  const locations = page(location, { ...location, id: "unused", inventoryLevels: { nodes: [] } })
  const catalog = page(structuredClone(market))
  const writes: StoreFacts[] = []
  const query: AdminQuery = async (document, options) => {
    const features = { marketDrivenShipping: true }
    if (document.includes("ShippingModel")) {
      return Response.json({ data: { shop: { features } } }).json()
    }
    if (document.includes("StoreFactsSources")) {
      return Response.json({
        data: {
          shop: {
            features,
            shopAddress: { latitude: null, longitude: null },
            storeFacts: { jsonValue: previous, compareDigest: "original" }
          },
          deliveryPromiseSettings: { processingTime: "P1D" },
          currentAppInstallation: { accessScopes: scopes.nodes },
          deliveryCustomizations: checkout,
          shopifyFunctions: page()
        }
      }).json()
    }
    if (document.includes("StoreFactsOrigins")) {
      return Response.json({ data: { locations } }).json()
    }
    if (document.includes("StoreFactsMarkets")) {
      return Response.json({ data: { marketRelationshipsStatus: { version: "1" }, markets: catalog } }).json()
    }
    if (document.includes("StoreFactsRates")) {
      return Response.json({
        data: { marketRelationshipsStatus: version, market: { ...market, delivery: { shipping: config } } }
      }).json()
    }
    if (!document.includes("SetStoreFacts")) {
      throw new Error("Unexpected write")
    }
    const values = options?.variables?.metafields
    if (!Array.isArray(values) || typeof values[0]?.value !== "string") {
      throw new Error("Missing facts")
    }
    const [item] = values
    writes.push(JSON.parse(item.value))
    return Response.json({ data: { metafieldsSet: { userErrors: [] } } }).json()
  }
  return { query, writes, locations, group, scopes, checkout, config, version, catalog }
}
it("reads the current regional market, keeps the merchant's matching transit and verifies public origins", async () => {
  const { query, writes } = setup()
  const result = await syncStoreFacts(query)
  expect(completeFacts(writes[0])).toEqual(result)
  expect(result.shipping?.zones).toEqual([
    {
      id: market.id,
      name: market.name,
      marketId: "42",
      verified: true,
      countries: ["FR"],
      checkoutRates: false,
      rates: [
        { ...amount("7"), weight: { unitCode: "KGM", minValue: 0.05, maxValue: 3 }, transit: { min: 1, max: 2 } }
      ],
      transit: { min: 2, max: 5 }
    }
  ])
})
it("never trusts a location count, a partial group or a disabled method", async () => {
  for (const kind of ["different", "new", "partial", "disabled", "carrier", "empty", "bounded", "regions"]) {
    const { query, locations, group, config, catalog } = setup()
    const [entry] = group.weight.nodes
    if (kind === "different") {
      locations.nodes[0].id = "b"
    }
    if (kind === "new") {
      locations.nodes[1].inventoryLevels.nodes.push({ id: "now-assigned" })
    }
    if (kind === "partial") {
      entry.conditions.originLocations.pageInfo.hasNextPage = true
    }
    if (kind === "disabled") {
      config.isEnabled = false
    }
    if (kind === "empty") {
      group.isActive = false
    }
    if (kind === "carrier") {
      group.weight.nodes = []
    }
    if (kind === "bounded") {
      entry.rates.pageInfo.hasNextPage = true
    }
    if (kind === "regions") {
      catalog.nodes[0].conditions.regionsCondition.regions.pageInfo.hasNextPage = true
    }
    expect((await syncStoreFacts(query)).shipping?.zones[0]?.rates).toEqual([])
  }
})
function continuedOption(changed = false) {
  let continuation: unknown
  const { query, group, locations } = setup()
  const entry = group.weight.nodes[0]
  const extra = { ...locations.nodes[0], id: "b" }
  locations.nodes.push(extra)
  entry.conditions.originLocations.pageInfo = { hasNextPage: true, endCursor: "origin2" }
  entry.rates.pageInfo = { hasNextPage: true, endCursor: "tier2" }
  const read: AdminQuery = async (doc, opts) => {
    if (opts?.variables?.tier) {
      continuation = opts.variables
      entry.conditions.originLocations = page({ id: "b" })
      entry.rates = page({ ...entry.rates.nodes[0], minWeight: weight(4000), maxWeight: weight(5000) })
      if (changed) {
        group.id = "replacement"
      }
    }
    return query(doc, opts)
  }
  return { read, variables: () => continuation }
}
it("continues origin and rate windows on the matching option", async () => {
  const { read, variables } = continuedOption()
  expect((await syncStoreFacts(read)).shipping?.zones[0]?.rates).toHaveLength(2)
  expect(variables()).toMatchObject({ tier: "tier2", origin: "origin2", size: 1, after: null })
})
it("rejects a replacement mid-read", async () => {
  await expect(syncStoreFacts(continuedOption(true).read)).rejects.toThrow("Incomplete Shopify")
})

it("collects 68 weight tiers from three pages and rejects a repeated tier cursor", async () => {
  const { query, group } = setup()
  const entry = group.weight.nodes[0]
  const [template] = entry.rates.nodes
  const tiers = Array.from({ length: 68 }, (_, index) => ({
    ...template,
    minWeight: weight(index * 1000),
    maxWeight: weight(index * 1000 + 999)
  }))
  let repeated = false
  const read: AdminQuery = async (doc, opts) => {
    if (doc.includes("StoreFactsRates")) {
      const start = Number(opts?.variables?.tier ?? 0)
      entry.rates = page(...tiers.slice(start, start + 25))
      if (start < 50) {
        entry.rates.pageInfo = { hasNextPage: true, endCursor: repeated ? "25" : String(start + 25) }
      }
    }
    return query(doc, opts)
  }
  const rates = (await syncStoreFacts(read)).shipping?.zones[0]?.rates
  expect(rates).toHaveLength(68)
  expect(rates?.at(-1)?.weight).toMatchObject({ minValue: 67, maxValue: 67.999 })
  repeated = true
  await expect(syncStoreFacts(read)).rejects.toThrow("Invalid shipping cursor")
})

it("does not infer a carrier quote from its threshold", async () => {
  const { query, config } = setup()
  const carrier = {
    __typename: "DeliveryCarrierCalculatedOptionDefinition",
    id: "quoted",
    currency: "EUR",
    isActive: true,
    freeDeliveryMinimumValue: minimum
  }
  Object.assign(config, { optionDefinitions: page(carrier) })
  expect((await syncStoreFacts(query)).shipping?.zones[0]).toMatchObject({
    rates: [],
    withheld: true,
    reason: "carrier",
    checkoutRates: true
  })
})

it("indexes only confirmed variants and flat destination prices across origins", async () => {
  const zone = {
    id: "one",
    name: "Local",
    countries: ["FR", "DE"],
    rates: [amount("5")],
    verified: true as const,
    checkoutRates: false
  }
  const profile = { id: "gid://shopify/DeliveryProfile/11", name: "Heavy", version: 3, groups: [[zone], [zone]] }
  const products = Array.from({ length: 68 }, (_, i) => ({ id: "gid://shopify/ProductVariant/" + (i + 1) }))
  const read: AdminQuery = async (doc, opts) => {
    expect(doc).toContain("StoreFactsMembership")
    const more = opts?.variables?.variant === "next"
    const variants = page(...(more ? products.slice(50) : products.slice(0, 50)))
    if (!more) {
      variants.pageInfo = { hasNextPage: true, endCursor: "next" }
    }
    return Response.json({
      data: {
        deliveryProfile: {
          ...profile,
          id: opts?.variables?.id,
          sellingPlanGroups: page(),
          profileItems: {
            pageInfo: page().pageInfo,
            edges: [{ cursor: "product", node: { product: { id: "p" }, variants } }]
          }
        }
      }
    }).json()
  }
  const prices = await profilePrices(read, [profile], [{ ...zone, countries: ["DE"] }])
  expect(prices?.profiles["11"]?.countries).toEqual({ FR: amount("5") })
  expect(Object.keys(prices?.byVariant ?? {})).toHaveLength(68)
  expect(prices?.byVariant["68"]).toBe("11")
  expect(prices?.byVariant["69"]).toBeUndefined()
  expect(await profilePrices(read, [profile, { ...profile, id: "12" }], [])).toBeUndefined()
  for (const changed of [
    { rates: [amount("7")] },
    { regions: ["FR-75"] },
    { rates: [{ ...amount("5"), minOrder: minimum }] },
    { withheld: true }
  ]) {
    expect(await profilePrices(read, [{ ...profile, groups: [[zone], [{ ...zone, ...changed }]] }], [])).toBeUndefined()
  }
})

it("discards the full variant index for a subscription, a changed profile or a store above its read budget", async () => {
  const zone = {
    id: "z",
    name: "National",
    countries: ["FR"],
    rates: [amount("6")],
    verified: true as const,
    checkoutRates: false
  }
  const profile = { id: "11", name: "Small parcel", version: 3, groups: [[zone]] }
  let reads = 0
  let version = 3
  let subscriptions = true
  const query: AdminQuery = async () => {
    const cursor = String(++reads)
    const variants = page({ id: cursor })
    return Response.json({
      data: {
        deliveryProfile: {
          id: profile.id,
          version,
          sellingPlanGroups: { nodes: subscriptions ? [{ id: "plan" }] : [] },
          profileItems: {
            pageInfo: { hasNextPage: true, endCursor: cursor },
            edges: [{ cursor, node: { product: { id: cursor }, variants } }]
          }
        }
      }
    }).json()
  }
  expect(await profilePrices(query, [profile], [])).toBeUndefined()
  expect(reads).toBe(1)
  subscriptions = false
  reads = 0
  expect(await profilePrices(query, [profile], [])).toBeUndefined()
  expect(reads).toBe(12)
  version++
  await expect(profilePrices(query, [profile], [])).rejects.toThrow("Shipping profile changed")
})

it("retains staff input and explains revoked permissions and unverified checkout rules", async () => {
  for (const issue of ["locations", "markets", "customization"]) {
    const { query, scopes, checkout } = setup()
    if (issue === "customization") {
      checkout.nodes.push({ enabled: true, functionId: "unverified" })
    } else {
      scopes.nodes = scopes.nodes.filter((s) => s.handle !== "read_" + issue)
    }
    expect((await syncStoreFacts(query)).shipping).toMatchObject({
      issue,
      zones: [{ withheld: true, rates: [], transit: { min: 2, max: 5 } }]
    })
  }
})
it("stops changed markets and broken cursors before writing", async () => {
  for (const failure of ["version", "cursor"]) {
    const { query, writes, config, version } = setup()
    if (failure === "version") {
      version.version = "2"
    } else {
      config.optionDefinitions.pageInfo.hasNextPage = true
    }
    await expect(syncStoreFacts(query)).rejects.toThrow(/Incomplete Shopify shipping settings|Invalid shipping cursor/)
    expect(writes).toEqual([])
  }
})
it.each([
  ["EUR", "74.99"],
  ["JPY", "74"],
  ["KWD", "74.999"]
])("splits an inclusive %s threshold without overlapping it", (currency, max) => {
  const price = amount("7", currency)
  expect(shippingTier({ price }, currency, amount("75", currency))).toEqual([
    { ...price, maxOrder: amount(max, currency) },
    { ...amount("0", currency), minOrder: amount("75", currency) }
  ])
})
it("rejects mismatched currencies and invalid bounds instead of dropping the condition", () => {
  for (const tier of [
    { minValue: amount("1", "GBP") },
    { maxValue: minimum, minValue: minimum },
    { minWeight: weight(-1) },
    { minWeight: weight(1, "unsupported") },
    { minWeight: weight(10), maxWeight: weight(5) }
  ]) {
    expect(shippingTier({ price: amount("7"), ...tier }, "EUR")).toEqual([])
  }
  expect(shippingTier({ price: amount("7") }, "EUR", amount("0.001"))).toEqual([])
})
it("retains a profile's regional bounds, omits private offers and rejects unknown conditions", () => {
  const delivery: DeliveryZone = {
    zone: {
      id: "z",
      name: "East",
      countries: [{ code: { countryCode: "AU", restOfWorld: false }, provinces: [{ code: "NSW" }] }]
    },
    methodDefinitions: page({
      id: "rate",
      name: "Any name",
      active: true,
      rateProvider: { __typename: "DeliveryRateDefinition", price: amount("0") },
      methodConditions: [
        {
          field: "TOTAL_PRICE",
          operator: "GREATER_THAN_OR_EQUAL_TO",
          conditionCriteria: { __typename: "MoneyV2", ...minimum }
        }
      ]
    })
  }
  const read = (excluded = new Set<string>()) => shippingZones([delivery], excluded, false, "EUR", true)[0]
  expect(read()).toMatchObject({ regions: ["AU-NSW"], rates: [{ ...amount("0"), minOrder: minimum }] })
  expect(read(new Set(["rate"]))).toMatchObject({ withheld: true, rates: [] })
  delivery.methodDefinitions.nodes[0].methodConditions[0].conditionCriteria.__typename = "Unrecognized"
  expect(read()).toMatchObject({ withheld: true, rates: [] })
})
