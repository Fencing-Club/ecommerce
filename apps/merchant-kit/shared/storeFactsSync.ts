import { type AdminQuery, assertNoUserErrors, request } from "./adminApi"
import {
  emptyStoreFacts,
  type Money,
  parseStoreFacts,
  type Rate,
  type StoreFacts,
  storeFactsMetafield,
  type Zone
} from "./storeFacts"

/**
 * What Shopify holds about shipping and the store's location that Liquid can't read. Every sync takes it fresh and
 * keeps what staff entered, so a change in Shopify's settings reaches search engines without anyone opening the app.
 */
export type ShopifyFacts = {
  fulfillmentDays?: number
  zones: Omit<Zone, "transit">[]
  location?: { latitude: number; longitude: number }
}

type DeliveryCondition = {
  field: "TOTAL_PRICE" | "TOTAL_WEIGHT"
  operator: "GREATER_THAN_OR_EQUAL_TO" | "LESS_THAN_OR_EQUAL_TO"
  conditionCriteria: { __typename: string; amount?: string; currencyCode?: string }
}

export type DeliveryMethod = {
  id: string
  name: string
  active: boolean
  rateProvider: { __typename: string; price?: Money }
  methodConditions: DeliveryCondition[]
}

export type DeliveryZone = {
  zone: {
    id: string
    name: string
    countries: { code: { countryCode: string | null; restOfWorld: boolean } }[]
  }
  methodDefinitions: { nodes: DeliveryMethod[] }
}

type Sources = {
  shop: {
    id: string
    shopAddress: { latitude: number | null; longitude: number | null }
    storeFacts: { jsonValue: unknown } | null
  }
  deliveryPromiseSettings: { processingTime: string | null }
  deliveryProfiles: {
    nodes: { default: boolean; profileLocationGroups: { locationGroupZones: { nodes: DeliveryZone[] } }[] }[]
  }
}

// The page sizes keep the query's cost under Shopify's limit of 1,000 points for one query, with room to spare.
const sourcesQuery = `#graphql
  query StoreFactsSources {
    shop {
      id
      shopAddress {
        latitude
        longitude
      }
      storeFacts: metafield(namespace: "$app", key: "store_facts") {
        jsonValue
      }
    }
    deliveryPromiseSettings {
      processingTime
    }
    deliveryProfiles(first: 10, merchantOwnedOnly: true) {
      nodes {
        default
        profileLocationGroups {
          locationGroupZones(first: 25) {
            nodes {
              zone {
                id
                name
                countries {
                  code {
                    countryCode
                    restOfWorld
                  }
                }
              }
              methodDefinitions(first: 25) {
                nodes {
                  id
                  name
                  active
                  rateProvider {
                    __typename
                    ... on DeliveryRateDefinition {
                      price {
                        amount
                        currencyCode
                      }
                    }
                  }
                  methodConditions {
                    field
                    operator
                    conditionCriteria {
                      __typename
                      ... on MoneyV2 {
                        amount
                        currencyCode
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`

/** JSON with every object's keys in order, so two values compare equal however their keys were written. */
const canonicalJson = (value: unknown) =>
  JSON.stringify(value, (_key, item: unknown) =>
    typeof item === "object" && item !== null && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
      : item
  )

type SetFacts = { metafieldsSet: { userErrors: { message: string }[] } }

const setFactsMutation = `#graphql
  mutation SetStoreFacts($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      userErrors {
        message
      }
    }
  }
`

/** Shopify gives fulfillment time as an ISO 8601 duration in business days, such as `P2D`. */
export function fulfillmentDays(processingTime: string | null): number | undefined {
  const days = processingTime?.match(/^P(\d+)D$/)?.[1]
  return days === undefined ? undefined : Number(days)
}

/** A method's flat rate and the order totals it covers, or undefined for a rate a carrier calculates or by weight. */
function flatRate(method: DeliveryMethod): Rate | undefined {
  const { price } = method.rateProvider
  if (!price || method.methodConditions.some(({ field }) => field !== "TOTAL_PRICE")) {
    return undefined
  }
  const bound = (operator: DeliveryCondition["operator"]): Money | undefined => {
    const { amount, currencyCode } =
      method.methodConditions.find((condition) => condition.operator === operator)?.conditionCriteria ?? {}
    return amount && currencyCode && Number(amount) > 0 ? { amount, currencyCode } : undefined
  }
  const minOrder = bound("GREATER_THAN_OR_EQUAL_TO")
  const maxOrder = bound("LESS_THAN_OR_EQUAL_TO")
  return {
    amount: price.amount,
    currencyCode: price.currencyCode,
    ...(minOrder ? { minOrder } : {}),
    ...(maxOrder ? { maxOrder } : {})
  }
}

const orderRange = (rate: Rate) => `${rate.minOrder?.amount ?? ""}-${rate.maxOrder?.amount ?? ""}`

/**
 * The zones of the general shipping profile, with the cheapest flat rate for each range of order totals: the standard
 * shipping that search results show. Inactive rates are left out, and so are the rest of the world, which search
 * engines would read as every country, and a zone with nothing to say.
 */
export function shippingZones(zones: readonly DeliveryZone[]): ShopifyFacts["zones"] {
  const byId = new Map<string, ShopifyFacts["zones"][number]>()
  for (const { zone, methodDefinitions } of zones) {
    const countries = [...new Set(zone.countries.flatMap(({ code }) => (code.countryCode ? [code.countryCode] : [])))]
    if (byId.has(zone.id) || countries.length === 0 || zone.countries.some(({ code }) => code.restOfWorld)) {
      continue
    }
    const methods = methodDefinitions.nodes.filter(({ active }) => active)
    const cheapest = new Map<string, Rate>()
    for (const rate of methods.flatMap((method) => flatRate(method) ?? [])) {
      const listed = cheapest.get(orderRange(rate))
      if (!listed || Number(rate.amount) < Number(listed.amount)) {
        cheapest.set(orderRange(rate), rate)
      }
    }
    const rates = [...cheapest.values()].sort(
      (a, b) => Number(a.minOrder?.amount ?? 0) - Number(b.minOrder?.amount ?? 0)
    )
    // A carrier's rates and rates by weight depend on the order, so search engines only learn that they exist.
    const checkoutRates = methods.some((method) => !flatRate(method))
    if (rates.length > 0 || checkoutRates) {
      byId.set(zone.id, { id: zone.id, name: zone.name, countries, rates, checkoutRates })
    }
  }
  return [...byId.values()]
}

/**
 * The stored facts with Shopify's values in place of the ones stored before, keeping what staff entered: the cutoff,
 * shipping days, and each zone's transit time, matched by Shopify's zone ID.
 */
export function withShopifyFacts(facts: StoreFacts, shopify: ShopifyFacts): StoreFacts {
  const { shipping } = facts
  const transit = new Map(shipping?.zones.flatMap((zone) => (zone.transit ? [[zone.id, zone.transit] as const] : [])))
  const zones = shopify.zones.map((zone) => {
    const days = transit.get(zone.id)
    return days ? { ...zone, transit: days } : zone
  })
  const hasShipping = zones.length > 0 || shopify.fulfillmentDays !== undefined || shipping?.cutoff || shipping?.days
  return {
    version: facts.version,
    ...(facts.returns ? { returns: facts.returns } : {}),
    ...(hasShipping
      ? {
          shipping: {
            ...(shipping?.cutoff ? { cutoff: shipping.cutoff } : {}),
            ...(shipping?.days ? { days: shipping.days } : {}),
            ...(shopify.fulfillmentDays === undefined ? {} : { fulfillmentDays: shopify.fulfillmentDays }),
            zones
          }
        }
      : {}),
    closures: facts.closures,
    supportHours: facts.supportHours,
    contacts: facts.contacts,
    hours: facts.hours,
    ...(shopify.location ? { location: shopify.location } : {})
  }
}

function shopifyFacts({ shop, deliveryPromiseSettings, deliveryProfiles }: Sources): ShopifyFacts {
  const general = deliveryProfiles.nodes.find((profile) => profile.default)
  const days = fulfillmentDays(deliveryPromiseSettings.processingTime)
  const { latitude, longitude } = shop.shopAddress
  return {
    ...(days === undefined ? {} : { fulfillmentDays: days }),
    zones: shippingZones(
      general?.profileLocationGroups.flatMap(({ locationGroupZones }) => locationGroupZones.nodes) ?? []
    ),
    ...(latitude !== null && longitude !== null ? { location: { latitude, longitude } } : {})
  }
}

/**
 * Refreshes the stored store facts from Shopify and writes them when they changed. With `entered`, the facts staff
 * just saved take the place of the stored ones first. Gives the facts as stored. The Structured data page runs this
 * when it opens and when it saves, and the sync Worker once a day, so a change to shipping in Shopify reaches the
 * storefront within a day.
 */
export async function syncStoreFacts(query: AdminQuery, entered?: StoreFacts): Promise<StoreFacts> {
  const sources = await request<Sources>(query, sourcesQuery)
  const stored = sources.shop.storeFacts?.jsonValue
  const facts = withShopifyFacts(entered ?? parseStoreFacts(stored) ?? emptyStoreFacts, shopifyFacts(sources))
  if (canonicalJson(stored) === canonicalJson(facts)) {
    return facts
  }
  const { metafieldsSet } = await request<SetFacts>(query, setFactsMutation, {
    metafields: [{ ownerId: sources.shop.id, ...storeFactsMetafield, type: "json", value: JSON.stringify(facts) }]
  })
  assertNoUserErrors(metafieldsSet.userErrors)
  return facts
}
