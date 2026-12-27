import { type AdminQuery, assertNoUserErrors, request, numericId } from "./adminApi"
import { canonicalJson } from "./canonicalJson"
import { type MarketShipping, withinDates } from "./rewards"
import { type Zone, nextShippingPage, zoneKey } from "./rewardsShipping"
import {
  FreeShippingChangedError,
  requireMarkets,
  shippingRead,
  shippingRequest,
  ShippingReadError
} from "./shippingModel"
import { activeOrigins, coversOrigins } from "./shippingOrigins"

const batchSize = 10
const groupFields = (extra = "") =>
  `(first:2){pageInfo{hasNextPage endCursor} nodes{id conditions{collectionsCount{count precision} originLocationsCount{count precision} ${extra}}}}`
const groups = groupFields()
const flatGroups = groupFields(
  "originLocations(first:50) @include(if:$origins){nodes{id} pageInfo{hasNextPage endCursor}}"
)
const fields = `
 id name status type conditions{conditionTypes}
 parentMarkets(first:2,after:$parents){nodes{id} pageInfo{hasNextPage endCursor}}
 delivery{shipping{isEnabled optionDefinitions(first:2,after:$options){pageInfo{hasNextPage endCursor}
 nodes{__typename id currency isActive freeDeliveryMinimumValue{amount currencyCode}
 ... on DeliveryFlatRateOptionDefinition{name flat:rateGroups${flatGroups}}
 ... on DeliveryValueBasedOptionDefinition{name value:rateGroups${groups}}
 ... on DeliveryWeightBasedOptionDefinition{name weight:rateGroups${groups}}
 ... on DeliveryCarrierCalculatedOptionDefinition{carrier:rateGroups${groups}}
 }}}}
`
const list = `#graphql
query RewardsMarkets($after:String,$parents:String,$options:String,$origins:Boolean!){
 marketRelationshipsStatus{version}
 markets(first:${batchSize},after:$after){nodes{${fields}} pageInfo{hasNextPage endCursor}}
}`
const affected = `#graphql
query RewardsMarketOwners($ids:[ID!]!,$parents:String,$options:String,$origins:Boolean!){
 marketRelationshipsStatus{version}
 nodes(ids:$ids){... on Market{${fields}}}
}`
const detail = `#graphql
query RewardsMarket($id:ID!,$parents:String,$options:String,$origins:Boolean!){
 marketRelationshipsStatus{version}
 market(id:$id){${fields}}
}`
const update = `#graphql
mutation RewardsMarketUpdate($id:ID!,$input:MarketUpdateInput!){
 marketUpdate(id:$id,input:$input){market{id} userErrors{field message}}
}`
type Connection<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }
type Version = { marketRelationshipsStatus: { version: string } }
type Count = { count: number; precision: string }
type Groups = Connection<{
  id: string
  conditions: {
    collectionsCount: Count | null
    originLocationsCount: Count
    originLocations?: Connection<{ id: string }>
  }
}>
type Option = {
  id: string
  name?: string
  currency: string
  isActive: boolean
  __typename: string
  freeDeliveryMinimumValue: { amount: string; currencyCode: string } | null
  flat?: Groups
  value?: Groups
  weight?: Groups
  carrier?: Groups
}
type Market = {
  id: string
  name: string
  status: string
  type: string
  conditions: { conditionTypes: string[] } | null
  parentMarkets: Connection<{ id: string }>
  delivery: { shipping: { isEnabled: boolean; optionDefinitions: Connection<Option> } | null }
}
type Entry = {
  id: string
  name: string
  parents: string[]
  options: Option[] | null
  regional: boolean
  enabled: boolean
}
function check(value: unknown): asserts value {
  if (!value) {
    throw new FreeShippingChangedError()
  }
}
const kinds = new Map([
  ["DeliveryFlatRateOptionDefinition", "flatRate"],
  ["DeliveryValueBasedOptionDefinition", "valueBased"],
  ["DeliveryWeightBasedOptionDefinition", "weightBased"],
  ["DeliveryCarrierCalculatedOptionDefinition", "carrierCalculated"]
])

function complete(value: unknown): asserts value {
  if (!value) {
    throw new ShippingReadError("incomplete")
  }
}

function metadata(market: Market) {
  const { name, status, type, conditions, delivery } = market
  complete(name && status && type && (conditions === null || Array.isArray(conditions.conditionTypes)))
  const config = delivery.shipping
  complete(config === null || typeof config?.isEnabled === "boolean")
  return canonicalJson([name, status, type, conditions, config?.isEnabled])
}

async function readMarket(query: AdminQuery, first: Market, version: string, origins: boolean): Promise<Entry> {
  const { id } = first
  const snapshot = metadata(first)
  const parentsSeen = new Set<string>(),
    optionsSeen = new Set<string>()
  const parentIds: string[] = [],
    choices: Option[] = []
  let parents: string | null = null,
    options: string | null = null
  let market = first
  for (;;) {
    if (market === first || parents) {
      parentIds.push(...market.parentMarkets.nodes.map((p) => p.id))
      parents = nextShippingPage(market.parentMarkets.pageInfo, parentsSeen)
    }
    const config = market.delivery.shipping
    if (config && (market === first || options)) {
      choices.push(...config.optionDefinitions.nodes)
      options = nextShippingPage(config.optionDefinitions.pageInfo, optionsSeen)
    }
    if (!parents && !options) {
      break
    }
    const page: Version & { market: Market } = await shippingRequest(query, detail, { id, parents, options, origins })
    market = page.market
    complete(market && page.marketRelationshipsStatus.version)
    check(page.marketRelationshipsStatus.version === version && market.id === id && metadata(market) === snapshot)
  }
  complete(new Set(parentIds).size === parentIds.length && parentIds.every((parent) => parent && parent !== id))
  const conditions = first.conditions?.conditionTypes
  return {
    id,
    name: first.name,
    parents: parentIds.sort(),
    options: first.delivery.shipping === null ? null : choices,
    regional: first.type === "REGION" && conditions?.length === 1 && conditions[0] === "REGION",
    enabled: first.status === "ACTIVE" && first.delivery.shipping?.isEnabled !== false
  }
}

async function readGraph(query: AdminQuery) {
  // Location access is optional. Preserve threshold management when a public claim cannot be verified.
  const origins =
    (await shippingRead("markets", () => activeOrigins(query, { checkRules: true }))).value ?? new Set<string>()
  const entries = new Map<string, Entry>(),
    seen = new Set<string>()
  let paged = false
  let after: string | null = null,
    version = ""
  do {
    const page: Version & { markets: Connection<Market> } = await shippingRequest(query, list, {
      after,
      origins: origins.size > 0
    })
    version ||= page.marketRelationshipsStatus.version
    complete(version && page.marketRelationshipsStatus.version)
    check(version === page.marketRelationshipsStatus.version)
    for (const market of page.markets.nodes) {
      const { id } = market
      complete(/^gid:\/\/shopify\/Market\/\d+$/.test(id) && !entries.has(id))
      paged ||=
        market.parentMarkets.pageInfo.hasNextPage || !!market.delivery.shipping?.optionDefinitions.pageInfo.hasNextPage
      entries.set(id, await readMarket(query, market, version, origins.size > 0))
    }
    after = nextShippingPage(page.markets.pageInfo, seen)
    paged ||= after !== null
  } while (after)
  return { entries, version, paged, origins }
}

type Graph = { entries: Map<string, Entry>; version: string; paged: boolean; origins: ReadonlySet<string> }

export async function readMarkets(query: AdminQuery, currency: string) {
  return marketZones(await readGraph(query), currency)
}

function marketZones({ entries, version, origins }: Graph, currency: string) {
  const zones: Zone[] = []
  const ids = new Set<string>()
  const inherited = new Map<string, Entry[]>()
  const ambiguous = new Set<string>()
  for (const child of entries.values()) {
    if (child.options !== null) {
      continue
    }
    const visited = new Set<string>()
    let current: Entry | undefined = child
    while (current?.options === null) {
      check(!visited.has(current.id))
      visited.add(current.id)
      if (current.parents.length !== 1) {
        if (current.parents.length > 1) {
          // Only a market reached before an explicit shipping override can supply these options.
          const paths = [...current.parents]
          while (paths.length) {
            const key = paths.pop()
            check(key)
            if (ambiguous.has(key)) {
              continue
            }
            const ancestor = entries.get(key)
            check(ancestor)
            ambiguous.add(key)
            if (ancestor.options === null) {
              paths.push(...ancestor.parents)
            }
          }
        }
        current = undefined
        break
      }
      current = entries.get(current.parents[0])
      check(current)
    }
    if (current) {
      inherited.set(current.id, [...(inherited.get(current.id) ?? []), child])
    }
  }
  for (const owner of entries.values()) {
    if (!owner.enabled || !owner.regional || ambiguous.has(owner.id)) {
      continue
    }
    const children = (inherited.get(owner.id) ?? []).sort((a, b) => a.id.localeCompare(b.id))
    for (const option of owner.options ?? []) {
      const kind = kinds.get(option.__typename)
      complete(option.id && option.currency && typeof option.isActive === "boolean" && kind)
      check(!ids.has(option.id))
      ids.add(option.id)
      const group = option.flat ?? option.weight ?? option.value ?? option.carrier
      complete(group && Array.isArray(group.nodes))
      // A partial list is never enough to certify coverage. Leave complex groups in Shopify.
      if (
        !option.isActive ||
        option.currency !== currency ||
        nextShippingPage(group.pageInfo, new Set()) ||
        group.nodes.length !== 1
      ) {
        continue
      }
      const { conditions, id } = group.nodes[0]
      complete(id && conditions && conditions.collectionsCount !== undefined && conditions.originLocationsCount)
      const locations = conditions.originLocationsCount
      if (
        conditions.collectionsCount !== null ||
        locations.precision !== "EXACT" ||
        !Number.isSafeInteger(locations.count) ||
        locations.count < 0
      ) {
        continue
      }
      const money = option.freeDeliveryMinimumValue
      const minimum = money === null ? null : Number(money.amount)
      check(money === null || (money.currencyCode === currency && Number.isFinite(minimum) && Number(money.amount) > 0))
      const signature = JSON.stringify([
        owner.id,
        owner.name,
        option.id,
        kind,
        option.name,
        currency,
        id,
        locations.count,
        children.map((c) => [c.id, c.name, c.enabled, c.regional])
      ])
      const name = option.name || numericId(option.id)
      zones.push({
        profileId: owner.id,
        profileName: owner.name,
        locationGroupId: id,
        id: option.id,
        name,
        countries: [],
        market: {
          version,
          kind,
          signature,
          currency,
          inherited: children.map((c) => c.name),
          // A group with no origins cannot ship. A tier or carrier can have additional checkout constraints.
          universal:
            kind === "flatRate" &&
            locations.count > 0 &&
            conditions.originLocations?.nodes.length === locations.count &&
            coversOrigins(origins, conditions.originLocations) &&
            children.every((c) => c.regional)
        },
        rates: [{ name, id: option.id, minimum, active: true, price: 0, conditionId: null, rateDefinitionId: null }]
      })
    }
  }
  return zones.sort((a, b) => a.id.localeCompare(b.id))
}

export function matchesMarketOption(
  zone: Zone,
  option: MarketShipping["options"][number],
  market: MarketShipping
): boolean {
  return (
    zone.id === option.id &&
    zone.profileId === option.marketId &&
    zone.market?.signature === option.signature &&
    zone.rates[0].minimum === (market.applied ? market.minimum : option.original)
  )
}

export function marketDrift(zones: Zone[], market: MarketShipping | undefined) {
  return market?.options.some((option) => !zones.some((zone) => matchesMarketOption(zone, option, market))) ?? false
}

export function marketPlan(
  zones: Zone[],
  previous: MarketShipping | undefined,
  selected: string[],
  minimum: number,
  dates: { startsAt: string | null; endsAt: string | null },
  now: number
) {
  check(new Set(selected).size === selected.length && Number.isFinite(minimum) && minimum > 0)
  check(
    (!dates.startsAt || Number.isFinite(Date.parse(dates.startsAt))) &&
      (!dates.endsAt || Number.isFinite(Date.parse(dates.endsAt))) &&
      (!dates.startsAt || !dates.endsAt || Date.parse(dates.endsAt) > Date.parse(dates.startsAt))
  )
  const options = selected.map((key) => {
    const zone = zones.find((z) => zoneKey(z) === key)
    check(zone?.market)
    const owned = previous?.options.find((o) => o.id === zone.id)
    return {
      marketId: zone.profileId,
      id: zone.id,
      signature: zone.market.signature,
      original: owned ? owned.original : zone.rates[0].minimum
    }
  })
  const target = { ...dates, minimum, options, applied: withinDates(dates, now) }
  const expected = structuredClone(zones)
  for (const option of previous?.options ?? []) {
    const zone = expected.find((z) => z.id === option.id)
    check(zone && previous && matchesMarketOption(zone, option, previous))
    zone.rates[0].minimum = option.original
  }
  for (const option of options) {
    const zone = expected.find((z) => z.id === option.id)
    check(zone)
    zone.rates[0].minimum = target.applied ? minimum : option.original
  }
  return { target, expected }
}

// A direct override can disappear without changing parent edges. Include the override itself,
// but only descend through inheriting markets. The graph lives for one save and one shop.
function affectedMarkets({ entries }: Graph, owners: Set<string>) {
  const children = new Map<string, string[]>()
  for (const entry of entries.values()) {
    for (const parent of entry.parents) {
      children.set(parent, [...(children.get(parent) ?? []), entry.id])
    }
  }
  const ids = new Set(owners)
  for (const id of ids) {
    if (owners.has(id) || entries.get(id)?.options === null) {
      for (const child of children.get(id) ?? []) {
        ids.add(child)
      }
    }
  }
  return [...ids]
}

async function refreshOwners(query: AdminQuery, { entries, version, origins }: Graph, keys: string[]) {
  for (let i = 0; i < keys.length; i += batchSize) {
    const batch = keys.slice(i, i + batchSize)
    const page = await shippingRequest<Version & { nodes: (Market | null)[] }>(query, affected, {
      ids: batch,
      origins: origins.size > 0
    })
    check(page.marketRelationshipsStatus.version === version && page.nodes.length === batch.length)
    for (const [index, market] of page.nodes.entries()) {
      check(market?.id === batch[index])
      const before = entries.get(market.id)
      const next = await readMarket(query, market, version, origins.size > 0)
      check(
        before &&
          canonicalJson(before.parents) === canonicalJson(next.parents) &&
          (before.options === null) === (next.options === null)
      )
      entries.set(market.id, next)
    }
  }
}

export async function writeMarkets(
  query: AdminQuery,
  baseline: Zone[],
  expected: Zone[],
  currency: string,
  verify: () => Promise<void>
) {
  const current = structuredClone(baseline)
  const changed = expected.filter((z, i) => z.rates[0].minimum !== current[i].rates[0].minimum)
  const owners = new Set(changed.map((z) => z.profileId))
  let graph: Graph | undefined
  let keys: string[] = []
  for (const id of owners) {
    const changes = changed.filter((z) => z.profileId === id)
    check(changes.length <= 250)
    const optionDefinitionsToUpdate = changes.map((z) => {
      check(z.market)
      const amount = z.rates[0].minimum
      return {
        [z.market.kind]: {
          id: z.id,
          freeDeliveryMinimumValue: amount === null ? null : { amount: String(amount), currencyCode: currency }
        }
      }
    })
    const first = !graph
    if (!graph) {
      graph = await readGraph(query)
      keys = affectedMarkets(graph, owners)
    }
    // On a multipage read the first owner may already be stale when the last page arrives.
    if (!first || graph.paged) {
      await refreshOwners(query, graph, keys)
    }
    check(canonicalJson(marketZones(graph, currency)) === canonicalJson(current))
    await verify()
    await requireMarkets(query)
    const result = await request<{
      marketUpdate: { market: { id: string } | null; userErrors: { message: string }[] }
    }>(query, update, { id, input: { delivery: { shipping: { optionDefinitionsToUpdate } } } })
    assertNoUserErrors(result.marketUpdate.userErrors)
    check(result.marketUpdate.market?.id === id)
    for (const z of changes) {
      current[current.findIndex((c) => c.id === z.id)] = z
    }
  }
  await verify()
  check(canonicalJson(await readMarkets(query, currency)) === canonicalJson(expected))
}

export function marketClaims(zones: Zone[], managed: MarketShipping) {
  const claims: Record<string, number> = {}
  if (!managed.applied) {
    return claims
  }
  for (const option of managed.options) {
    const zone = zones.find((z) => z.id === option.id)
    if (zone?.market?.universal && matchesMarketOption(zone, option, managed)) {
      claims[numericId(option.marketId)] = managed.minimum
    }
  }
  return claims
}
