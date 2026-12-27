import { type AdminQuery, numericId, request } from "./adminApi"
import { canonicalJson } from "./canonicalJson"
import { nextShippingPage } from "./rewardsShipping"
import { activeOrigins, coversOrigins } from "./shippingOrigins"
import { distinctRates, type ShippingTier, shippingTier } from "./shippingRates"
import { isCountryCode, type Money, type Rate, type ShippingReason, type Zone } from "./storeFacts"

const list = `#graphql
query StoreFactsMarkets($after:String){
 marketRelationshipsStatus{version}
 markets(first:20,after:$after){pageInfo{hasNextPage endCursor} nodes{id name status type
 conditions{conditionTypes regionsCondition{regions(first:250){pageInfo{hasNextPage} nodes{__typename ... on MarketRegionCountry{code}}}}}
 }}
}
`
const conditions =
  "conditions{collectionsCount{count precision} originLocations(first:50,after:$origin){nodes{id} pageInfo{hasNextPage endCursor}}}"
const amounts = "price{amount currencyCode} transitTimeMinSeconds transitTimeMaxSeconds"
const rateQuery = `#graphql
query StoreFactsRates($id:ID!,$after:String,$size:Int!,$origin:String,$tier:String){
 marketRelationshipsStatus{version}
 market(id:$id){id name status type conditions{conditionTypes}
 delivery{shipping{isEnabled optionDefinitions(first:$size,after:$after){pageInfo{hasNextPage endCursor} edges{cursor}
 nodes{__typename id currency isActive freeDeliveryMinimumValue{amount currencyCode}
 ... on DeliveryFlatRateOptionDefinition{flat:rateGroups(first:2){pageInfo{hasNextPage} nodes{${conditions} rate{${amounts}}}}}
 ... on DeliveryValueBasedOptionDefinition{value:rateGroups(first:2){pageInfo{hasNextPage} nodes{${conditions} rates(first:25,after:$tier){pageInfo{hasNextPage endCursor} nodes{minValue{amount currencyCode} maxValue{amount currencyCode} ${amounts}}}}}}
 ... on DeliveryWeightBasedOptionDefinition{weight:rateGroups(first:2){pageInfo{hasNextPage} nodes{${conditions} rates(first:25,after:$tier){pageInfo{hasNextPage endCursor} nodes{minWeight{value unit} maxWeight{value unit} ${amounts}}}}}}
 }}}}}
}
`

type Window<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean } }
type Connection<T> = Window<T> & { pageInfo: { endCursor: string | null } }
type Version = { marketRelationshipsStatus: { version: string } }
type Region = { __typename: string; code?: string }
type Market = {
  id: string
  name: string
  type: string
  status: string
  conditions: { conditionTypes: string[]; regionsCondition?: { regions: Window<Region> } | null } | null
}
type Group = {
  conditions: { collectionsCount: unknown; originLocations: Connection<{ id: string }> }
  rate?: ShippingTier
  rates?: Connection<ShippingTier>
}
type Option = {
  __typename: string
  id: string
  currency: string
  isActive: boolean
  freeDeliveryMinimumValue: Money | null
  flat?: Window<Group>
  value?: Window<Group>
  weight?: Window<Group>
}
type Details = Version & {
  market: Market & {
    delivery: {
      shipping: { isEnabled: boolean; optionDefinitions: Connection<Option> & { edges: { cursor: string }[] } } | null
    }
  }
}

function requireComplete(condition: unknown): asserts condition {
  if (!condition) {
    throw new Error("Incomplete Shopify shipping settings")
  }
}

function singleGroup(option: Option) {
  const groups = option.flat ?? option.value ?? option.weight
  if (!groups || groups.pageInfo.hasNextPage !== false || groups.nodes.length !== 1) {
    return
  }
  const [group] = groups.nodes
  return group?.conditions.collectionsCount === null ? group : undefined
}

// Nested cursors belong to one option. Pin that option on every continuation, even when
// the initial read batched it with siblings that have different rate groups.
async function completeGroup(
  option: Option,
  read: (origin: string | null, tier: string | null) => Promise<Option | undefined>
) {
  const group = singleGroup(option)
  if (!group) {
    return
  }
  const locations = group.conditions.originLocations
  const ranges = group.rates
  const origins = new Set<string>()
  const tiers = new Set<string>()
  while (locations.pageInfo.hasNextPage || ranges?.pageInfo.hasNextPage) {
    if (
      (locations.pageInfo.hasNextPage && !locations.pageInfo.endCursor) ||
      (ranges?.pageInfo.hasNextPage && !ranges.pageInfo.endCursor)
    ) {
      return
    }
    const origin = nextShippingPage(locations.pageInfo, origins)
    const tier = ranges ? nextShippingPage(ranges.pageInfo, tiers) : null
    const next = await read(origin, tier)
    if (!next) {
      return
    }
    requireComplete(
      next.id === option.id &&
        next.__typename === option.__typename &&
        next.isActive &&
        next.currency === option.currency &&
        canonicalJson(next.freeDeliveryMinimumValue) === canonicalJson(option.freeDeliveryMinimumValue)
    )
    const more = singleGroup(next)
    requireComplete(more && canonicalJson(more.rate ?? null) === canonicalJson(group.rate ?? null))
    if (origin) {
      const extra = more.conditions.originLocations
      requireComplete(extra.nodes.length)
      locations.nodes.push(...extra.nodes)
      locations.pageInfo = extra.pageInfo
    }
    if (tier && ranges) {
      requireComplete(more.rates?.nodes.length)
      ranges.nodes.push(...more.rates.nodes)
      ranges.pageInfo = more.rates.pageInfo
    }
  }
  return group
}

function optionRates(option: Option, group: Group | undefined, origins: Set<string>) {
  if (!group) {
    return []
  }
  if (!coversOrigins(origins, group.conditions.originLocations)) {
    return []
  }
  const ranges = group.rates?.pageInfo.hasNextPage === false ? group.rates.nodes : []
  const tiers = option.flat && group.rate ? [group.rate] : ranges
  const prices: Rate[] = []
  for (const tier of tiers) {
    if (
      (option.weight && (tier.minWeight === undefined || tier.maxWeight === undefined)) ||
      (option.value && (tier.minValue === undefined || tier.maxValue === undefined)) ||
      option.freeDeliveryMinimumValue === undefined
    ) {
      return []
    }
    const rates = shippingTier(tier, option.currency, option.freeDeliveryMinimumValue)
    if (!rates.length) {
      return []
    }
    prices.push(...rates)
  }
  return prices
}

function regional(market: Market) {
  const types = market.conditions?.conditionTypes
  return market.status === "ACTIVE" && market.type === "REGION" && types?.length === 1 && types[0] === "REGION"
}

async function marketZone(
  query: AdminQuery,
  market: Market,
  version: string,
  origins: Set<string>,
  excluded: ReadonlySet<string>
): Promise<Zone | undefined> {
  const regions = market.conditions?.regionsCondition?.regions
  if (
    !regions ||
    regions.pageInfo.hasNextPage !== false ||
    !regions.nodes.length ||
    regions.nodes.some((r) => r.__typename !== "MarketRegionCountry" || !isCountryCode(r.code))
  ) {
    return
  }
  const countries = regions.nodes
    .map((r) => r.code)
    .filter(isCountryCode)
    .sort()
  const { id, name } = market
  const marketId = numericId(id)
  requireComplete(/^\d+$/.test(marketId) && name && new Set(countries).size === countries.length)
  const seen = new Set<string>()
  const ids = new Set<string>()
  const eligible: Rate[] = []
  let checkoutRates = false
  let after: string | null = null
  let reason: ShippingReason = "checkout"
  do {
    const page: Details = await request(query, rateQuery, { id, after, size: 4 })
    requireComplete(
      page.marketRelationshipsStatus.version === version && page.market.id === id && regional(page.market)
    )
    const config = page.market.delivery.shipping
    if (!config?.isEnabled) {
      return { id, name, marketId, countries, rates: [], withheld: true, reason: "noDirectRate", checkoutRates: true }
    }
    for (const [index, option] of config.optionDefinitions.nodes.entries()) {
      requireComplete(option.id && !ids.has(option.id))
      ids.add(option.id)
      if (!option.isActive) {
        continue
      }
      if (excluded.has(option.id)) {
        checkoutRates = true
        continue
      }
      const group = await completeGroup(option, async (origin, tier) => {
        const previous = index ? config.optionDefinitions.edges[index - 1]?.cursor : after
        if (index && !previous) {
          return
        }
        const next: Details = await request(query, rateQuery, { id, after: previous, size: 1, origin, tier })
        requireComplete(
          next.marketRelationshipsStatus.version === version &&
            next.market.id === id &&
            regional(next.market) &&
            next.market.delivery.shipping?.isEnabled
        )
        return next.market.delivery.shipping.optionDefinitions.nodes[0]
      })
      const prices = optionRates(option, group, origins)
      if (!prices.length) {
        checkoutRates = true
        if (option.__typename === "DeliveryCarrierCalculatedOptionDefinition" && reason === "checkout") {
          reason = "carrier"
        }
        if (option.flat || option.weight || option.value) {
          reason = "coverage"
        }
      }
      eligible.push(...prices)
    }
    after = nextShippingPage(config.optionDefinitions.pageInfo, seen)
  } while (after)
  const rates = distinctRates(eligible)
  return {
    id,
    name,
    marketId,
    countries,
    checkoutRates,
    rates,
    ...(rates.length ? { verified: true } : { withheld: true, reason })
  }
}

/** Only the selected regional market's own shipping applies. Never infer inherited or customer-specific prices. */
export async function marketZones(query: AdminQuery, excluded: ReadonlySet<string>) {
  const origins = await activeOrigins(query)
  const seen = new Set<string>()
  const ids = new Set<string>()
  const zones: Zone[] = []
  let version = ""
  let after: string | null = null
  do {
    const page: Version & { markets: Connection<Market> } = await request(query, list, { after })
    version ||= page.marketRelationshipsStatus.version
    requireComplete(version && page.marketRelationshipsStatus.version === version)
    for (const market of page.markets.nodes) {
      requireComplete(market.id && !ids.has(market.id))
      ids.add(market.id)
      if (!regional(market)) {
        continue
      }
      const zone = await marketZone(query, market, version, origins, excluded)
      if (zone) {
        zones.push(zone)
      }
    }
    after = nextShippingPage(page.markets.pageInfo, seen)
  } while (after)
  return zones
}
