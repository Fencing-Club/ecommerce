import { type AdminQuery, assertNoUserErrors, request } from "./adminApi"
import { canonicalJson } from "./canonicalJson"
import { emptyRewardsSettings, parseRewardsSettings } from "./rewards"
import { marketPermissions, shippingModel, type ShippingModel } from "./shippingModel"
import { keepsDeliveryOptions } from "./shippingOrigins"
import { shippingTier, distinctRates, type ShippingTier, supportedShippingRegion } from "./shippingRates"
import { type ShopAddress, shopAddressDetails } from "./shopAddress"
import {
  type Money,
  type ProductRates,
  type ShippingReason,
  isEmail,
  isPhone,
  type PublicIdentity,
  emptyStoreFacts,
  parseStoreFacts,
  type StoreFacts,
  storeFactsMetafield,
  type Zone
} from "./storeFacts"
import { marketZones } from "./storeFactsMarkets"
import { profilePrices } from "./storeFactsProfiles"

/**
 * What Shopify holds about shipping and the store's location that Liquid can't read. Every sync takes it fresh and
 * keeps what staff entered, so a change in Shopify's settings reaches search engines without anyone opening the app.
 */
export type ShopifyFacts = {
  fulfillmentDays?: number
  productRates?: ProductRates
  issue?: ShippingReason
  zones: Omit<Zone, "transit">[]
  location?: { latitude: number; longitude: number }
}

type DeliveryCondition = {
  field: "TOTAL_PRICE" | "TOTAL_WEIGHT"
  operator: "GREATER_THAN_OR_EQUAL_TO" | "LESS_THAN_OR_EQUAL_TO"
  conditionCriteria: { __typename: string; amount?: string; currencyCode?: string; value?: number; unit?: string }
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
    countries: { code: { countryCode: string | null; restOfWorld: boolean }; provinces?: { code: string }[] }[]
  }
  methodDefinitions: { pageInfo?: PageInfo; nodes: DeliveryMethod[] }
}

type PageInfo = { hasNextPage: boolean; endCursor?: string | null }
type Group = { locationGroup: { id: string }; locationGroupZones: { pageInfo: PageInfo; nodes: DeliveryZone[] } }
type Profile = { id: string; name: string; version: number; default: boolean; profileLocationGroups: Group[] }
type Sources = {
  currentAppInstallation: { accessScopes: { handle: string }[] }
  shopifyFunctions: { nodes: { id: string; handle: string }[] }
  deliveryCustomizations: { pageInfo: PageInfo; nodes: { enabled: boolean; functionId: string }[] }
  shop: {
    id: string
    name: string
    url: string
    contactEmail: string
    ianaTimezone: string
    currencyCode: string
    shopAddress: ShopAddress & { latitude: number | null; longitude: number | null }
    storeFacts: { jsonValue: unknown; compareDigest: string } | null
    rewards: { jsonValue: unknown } | null
    features: { marketDrivenShipping: boolean }
  }
  deliveryPromiseSettings: { processingTime: string | null }
  deliveryProfiles: { nodes: Profile[]; pageInfo: PageInfo }
}

// The groups are a list, not a connection. A single zone window makes a method cursor unambiguous.
const deliveryFields = `
 id name default version
 profileLocationGroups {
  locationGroup { id }
  locationGroupZones(first:1, after:$zone) {
   pageInfo {hasNextPage endCursor}
   nodes {
    zone {id name countries {code {countryCode restOfWorld} provinces {code}}}
    methodDefinitions(first:25, after:$method) {
     pageInfo {hasNextPage endCursor}
     nodes { id name active rateProvider { __typename ... on DeliveryRateDefinition {price {amount currencyCode}} }
      methodConditions {field operator conditionCriteria { __typename ... on MoneyV2 {amount currencyCode} ... on Weight {value unit} }}
     }
    }
   }
  }
 }`
const sourcesQuery = `#graphql
 query StoreFactsSources($after:String,$zone:String,$method:String,$profiles:Boolean!){
  shop {
   id name url contactEmail ianaTimezone currencyCode features { marketDrivenShipping }
   shopAddress { latitude longitude formatted(withCompany:false) address1 address2 city provinceCode zip phone countryCodeV2 }
   storeFacts:metafield(namespace:"$app",key:"store_facts"){compareDigest jsonValue}
   rewards:metafield(namespace:"$app",key:"rewards-settings"){jsonValue}
  }
  currentAppInstallation{accessScopes{handle}}
  shopifyFunctions(first:50){nodes{id handle}}
  deliveryCustomizations(first:100){pageInfo{hasNextPage} nodes{functionId enabled}}
  deliveryPromiseSettings {processingTime}
  deliveryProfiles(first:1,after:$after) @include(if:$profiles){ pageInfo{hasNextPage endCursor} nodes{${deliveryFields}} }
 }`
const groupQuery = `#graphql
 query StoreFactsGroup($id:ID!,$zone:String,$method:String){
  deliveryProfile(id:$id){${deliveryFields}}
 }`

function advance(page: PageInfo | undefined, seen: Set<string>) {
  if (!page?.hasNextPage) {
    return null
  }
  const cursor = page.endCursor
  if (!cursor || seen.has(cursor)) {
    throw new Error("Incomplete shipping connection")
  }
  seen.add(cursor)
  return cursor
}

async function readDelivery(query: AdminQuery, first: Sources) {
  const seen = new Set<string>()
  let result = first
  const profiles: Profile[] = []
  for (;;) {
    profiles.push(...result.deliveryProfiles.nodes)
    const after = advance(result.deliveryProfiles.pageInfo, seen)
    if (!after) {
      break
    }
    result = await request<Sources>(query, sourcesQuery, { after, profiles: true })
    if (
      result.shop.features?.marketDrivenShipping !== false ||
      result.shop.id !== first.shop.id ||
      result.shop.storeFacts?.compareDigest !== first.shop.storeFacts?.compareDigest
    ) {
      throw new FactsChangedError("Shipping changed")
    }
  }
  for (const profile of profiles) {
    for (const group of profile.profileLocationGroups) {
      let zone: string | null = null
      const pageCursors = new Set<string>()
      const all: DeliveryZone[] = []
      const read = async (method: string | null) => {
        const data = await request<{ deliveryProfile: Profile | null }>(query, groupQuery, {
          id: profile.id,
          zone,
          method
        })
        const next = data.deliveryProfile?.profileLocationGroups.find(
          (g) => g.locationGroup.id === group.locationGroup.id
        )
        if (!next || data.deliveryProfile?.id !== profile.id || data.deliveryProfile.version !== profile.version) {
          throw new FactsChangedError("Location group changed")
        }
        return next.locationGroupZones
      }
      let page = group.locationGroupZones
      for (;;) {
        for (const entry of page.nodes) {
          const cursors = new Set<string>()
          let method = advance(entry.methodDefinitions.pageInfo, cursors)
          while (method) {
            const next = (await read(method)).nodes.find((v) => v.zone.id === entry.zone.id)
            if (!next) {
              throw new FactsChangedError("Shipping zone changed")
            }
            entry.methodDefinitions.nodes.push(...next.methodDefinitions.nodes)
            method = advance(next.methodDefinitions.pageInfo, cursors)
          }
          all.push(entry)
        }
        zone = advance(page.pageInfo, pageCursors)
        if (!zone) {
          break
        }
        page = await read(null)
      }
      group.locationGroupZones.nodes = all
    }
  }
  return profiles
}

export function publicIdentity(
  shop: {
    name: string
    url: string
    email: string
    timeZone: string
    currencyCode: string
    address: { phone?: string | undefined; countryCode?: string | undefined; lines: string[]; postal?: string[] }
  },
  visits: boolean
): PublicIdentity {
  let phone = shop.address.phone?.replace(/[ ().-]/g, "") ?? ""
  if (["CA", "US"].includes(shop.address.countryCode ?? "") && /^1?\d{10}$/.test(phone)) {
    phone = (phone.length === 10 ? "+1" : "+") + phone
  }
  return {
    name: shop.name,
    url: shop.url.replace(/\/$/, ""),
    email: isEmail(shop.email) ? shop.email : "",
    phone: isPhone(phone) ? phone : "",
    timeZone: shop.timeZone,
    currency: shop.currencyCode,
    address: visits ? (shop.address.postal ?? shop.address.lines) : []
  }
}

type SetFacts = { metafieldsSet: { userErrors: { message: string; code?: string }[] } }

const setFactsMutation = `#graphql
  mutation SetStoreFacts($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      userErrors {
        code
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

function methodRates(method: DeliveryMethod, currency: string | undefined, verified: boolean) {
  const { price, __typename } = method.rateProvider
  if (__typename !== "DeliveryRateDefinition" || !price) {
    return []
  }
  if (!verified && (method.methodConditions.length || Number(price.amount) === 0)) {
    return []
  }
  const tier: ShippingTier = { price }
  for (const { field, operator, conditionCriteria: c } of method.methodConditions) {
    const lower = operator === "GREATER_THAN_OR_EQUAL_TO"
    if (!lower && operator !== "LESS_THAN_OR_EQUAL_TO") {
      return []
    }
    if (field === "TOTAL_PRICE" && c.__typename === "MoneyV2" && c.amount && c.currencyCode) {
      const key = lower ? "minValue" : "maxValue"
      if (tier[key]) {
        return []
      }
      tier[key] = { amount: c.amount, currencyCode: c.currencyCode }
    } else if (field === "TOTAL_WEIGHT" && c.__typename === "Weight" && c.value !== undefined && c.unit) {
      const key = lower ? "minWeight" : "maxWeight"
      if (tier[key]) {
        return []
      }
      tier[key] = { value: c.value, unit: c.unit }
    } else {
      return []
    }
  }
  return shippingTier(tier, currency ?? price.currencyCode)
}

export function shippingZones(
  zones: readonly DeliveryZone[],
  excluded: ReadonlySet<string> = new Set(),
  restricted = false,
  currency?: string,
  verified = false
): ShopifyFacts["zones"] {
  const result: ShopifyFacts["zones"] = []
  for (const { zone, methodDefinitions } of zones) {
    const countries = [...new Set(zone.countries.flatMap(({ code }) => (code.countryCode ? [code.countryCode] : [])))]
    const methods = methodDefinitions.nodes.filter((m) => m.active)
    if (!countries.length || !methods.length || result.some((z) => z.id === zone.id)) {
      continue
    }
    const regions = zone.countries.flatMap((c) => (c.provinces ?? []).map((v) => c.code.countryCode + "-" + v.code))
    const partial =
      zone.countries.some((c) => c.code.restOfWorld || !c.code.countryCode) ||
      (regions.length > 0 && (!verified || countries.length !== 1 || !regions.every(supportedShippingRegion)))
    const eligible =
      restricted || partial
        ? []
        : methods.flatMap((m) => (excluded.has(m.id) ? [] : methodRates(m, currency, verified)))
    const rates = distinctRates(eligible)
    const withheld = !rates.length || rates.some((rate) => rate.currencyCode !== rates[0]?.currencyCode)
    let reason: ShippingReason = "checkout"
    if (partial) {
      reason = "coverage"
    } else if (methods.every((m) => m.rateProvider.__typename === "DeliveryParticipant")) {
      reason = "carrier"
    }
    result.push({
      id: zone.id,
      name: zone.name,
      countries,
      rates: withheld ? [] : rates,
      checkoutRates: eligible.length < methods.length,
      ...(withheld ? { withheld: true, reason: restricted ? "profiles" : reason } : {}),
      ...(!withheld && verified ? { verified: true } : {}),
      ...(regions.length ? { regions } : {})
    })
  }
  return result
}

/** Global markup may describe a rate only if every product profile and location group offers it. */
function profileZones(profiles: Profile[], excluded: Set<string>, currency: string, verified: boolean) {
  const groups = profiles.flatMap((p) =>
    p.profileLocationGroups.map((g) => shippingZones(g.locationGroupZones.nodes, excluded, false, currency, verified))
  )
  const general = profiles.find((p) => p.default)
  if (!general && profiles.length) {
    throw new Error("Incomplete general shipping profile")
  }
  const primary = shippingZones(
    general?.profileLocationGroups.flatMap((g) => g.locationGroupZones.nodes) ?? [],
    excluded,
    false,
    currency,
    verified
  )
  if (profiles.length === 1 && groups.length === 1) {
    return primary
  }
  const signature = (zone: Omit<Zone, "transit">) =>
    canonicalJson([[...zone.countries].sort(), [...(zone.regions ?? [])].sort()])
  return primary.map((zone): Omit<Zone, "transit"> => {
    const matches = groups.map((group) => group.filter((other) => signature(other) === signature(zone)))
    const rates = profiles.some((p) => !p.profileLocationGroups.length)
      ? []
      : zone.rates.filter((rate) =>
          matches.every(
            ([other, ...rest]) => !rest.length && other?.rates.some((r) => canonicalJson(r) === canonicalJson(rate))
          )
        )
    return rates.length
      ? { ...zone, rates, checkoutRates: true }
      : { ...zone, rates: [], checkoutRates: true, withheld: true, reason: "profiles" }
  })
}

/**
 * The stored facts with Shopify's values in place of the ones stored before, keeping what staff entered: the cutoff,
 * shipping days, and each zone's transit time, matched by Shopify's zone ID.
 */
export function withShopifyFacts(facts: StoreFacts, shopify: ShopifyFacts): StoreFacts {
  const { shipping } = facts
  const transit = new Map(shipping?.zones.flatMap((zone) => (zone.transit ? [[zone.id, zone.transit] as const] : [])))
  const zones = shopify.zones.map((zone) => {
    // When Shopify changes delivery models, only a unique, identical destination can inherit staff input.
    const matches = shipping?.zones.filter(
      (old) =>
        zone.marketId &&
        !old.marketId &&
        !old.regions?.length &&
        old.countries.length === zone.countries.length &&
        old.countries.every((c) => zone.countries.includes(c))
    )
    const days = transit.get(zone.id) ?? (matches?.length === 1 ? matches[0]?.transit : undefined)
    return days ? { ...zone, transit: days } : zone
  })
  const hasShipping =
    shopify.issue ||
    shopify.productRates ||
    zones.length > 0 ||
    shopify.fulfillmentDays !== undefined ||
    shipping?.cutoff ||
    shipping?.days
  return {
    version: facts.version,
    ...(facts.returns ? { returns: facts.returns } : {}),
    ...(hasShipping
      ? {
          shipping: {
            ...(shopify.issue ? { issue: shopify.issue } : {}),
            ...(shopify.productRates ? { productRates: shopify.productRates } : {}),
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

async function shopifyFacts(
  query: AdminQuery,
  sources: Sources,
  model: ShippingModel,
  previous: Zone[]
): Promise<ShopifyFacts> {
  const { shop, deliveryPromiseSettings, deliveryCustomizations: rules, shopifyFunctions } = sources
  const days = fulfillmentDays(deliveryPromiseSettings.processingTime)
  const { latitude, longitude } = shop.shopAddress
  const result: ShopifyFacts = {
    ...(days === undefined ? {} : { fulfillmentDays: days }),
    zones: [],
    ...(latitude !== null && longitude !== null ? { location: { latitude, longitude } } : {})
  }
  const rewards = parseRewardsSettings(shop.rewards?.jsonValue).freeShipping
  const verified = keepsDeliveryOptions(rules, shopifyFunctions)
  const scopes = new Set(sources.currentAppInstallation?.accessScopes.map((s) => s.handle))
  if ((rules && !verified) || (shop.rewards && rewards === emptyRewardsSettings.freeShipping)) {
    result.issue = "customization"
  } else if (model === "profiles" && shop.features?.marketDrivenShipping === false) {
    const profiles = await readDelivery(query, sources)
    const excluded = new Set([...rewards.rateIds, ...Object.keys(rewards.bindings ?? {})])
    result.zones = profileZones(profiles, excluded, shop.currencyCode, verified)
    if (verified && profiles.length > 1 && (scopes.has("read_products") || scopes.has("write_products"))) {
      result.productRates = await profilePrices(
        query,
        profiles.map((p) => ({
          id: p.id,
          name: p.name,
          version: p.version,
          groups: p.profileLocationGroups.map((g) =>
            shippingZones(g.locationGroupZones.nodes, excluded, false, shop.currencyCode, true)
          )
        })),
        result.zones
      )
    }
  } else if (model === "markets" && shop.features?.marketDrivenShipping === true && verified) {
    if (!marketPermissions(scopes).read) {
      result.issue = "markets"
    } else if (!scopes.has("read_locations") && !scopes.has("write_locations")) {
      result.issue = "locations"
    } else {
      const excluded = new Set(rewards.market?.options.map((o) => o.id))
      result.zones = await marketZones(query, excluded)
      if (!result.zones.length) {
        result.issue = "coverage"
      }
    }
  } else if (previous.length || shop.features) {
    result.issue = "unknown"
  }
  if (result.issue) {
    result.zones = previous.map(({ id, name, countries, regions }) => ({
      id,
      name,
      countries,
      ...(regions ? { regions } : {}),
      withheld: true,
      rates: [],
      checkoutRates: true
    }))
  }
  return result
}

export class FactsChangedError extends Error {}

/** The tolerant reader can hide malformed groups. A writer must preserve every group or stop. */
export function completeFacts(value: unknown) {
  const parsed = parseStoreFacts(value)
  return parsed && canonicalJson(parsed) === canonicalJson(value) ? parsed : undefined
}

/** The original draft guards the interval before this read. Shopify's digest guards the write itself. */
export async function syncStoreFacts(
  query: AdminQuery,
  change?: { entered: StoreFacts; original: StoreFacts; review?: unknown },
  verify?: (url: string) => Promise<"clear" | "conflict" | "unknown">
): Promise<StoreFacts> {
  const model = await shippingModel(query)
  const profiles = model === "profiles"
  const sources = await request<Sources>(query, sourcesQuery, { profiles })
  const stored = sources.shop.storeFacts
  const current = stored ? completeFacts(stored.jsonValue) : emptyStoreFacts
  if (!current) {
    throw new Error("Cannot safely update stored facts")
  }
  let latest: ShopifyFacts
  try {
    latest = await shopifyFacts(query, sources, model, current.shipping?.zones ?? [])
  } catch (error) {
    if (current.publication) {
      const { publication: _withdrawn, ...retained } = current
      await writeFacts(query, sources, retained)
    }
    throw error
  }
  const facts = withShopifyFacts(change?.entered ?? current, latest)
  const { shop } = sources
  const oldReview = current.publication
  if (change?.review || (!change && oldReview)) {
    const identity = publicIdentity(
      {
        name: shop.name,
        url: shop.url,
        email: shop.contactEmail,
        timeZone: shop.ianaTimezone,
        currencyCode: shop.currencyCode,
        address: shopAddressDetails(shop.shopAddress)
      },
      facts.hours.length > 0
    )
    const { publication: previous, ...oldFacts } = current
    const today = new Date().toISOString().slice(0, 10)
    if (change) {
      if (
        canonicalJson(identity) !== canonicalJson(change.review) ||
        canonicalJson(change.entered.location) !== canonicalJson(facts.location) ||
        canonicalJson(change.entered.shipping?.zones ?? []) !== canonicalJson(facts.shipping?.zones ?? []) ||
        canonicalJson(change.entered.shipping?.productRates ?? null) !==
          canonicalJson(facts.shipping?.productRates ?? null) ||
        (facts.hours.length && (!identity.address[0] || !identity.address[5])) ||
        facts.shipping?.issue !== change.entered.shipping?.issue ||
        facts.shipping?.fulfillmentDays !== change.entered.shipping?.fulfillmentDays
      ) {
        throw new FactsChangedError("Review the latest store details")
      }
      facts.publication = { identity, checkedOn: today }
    } else if (
      previous &&
      canonicalJson(identity) === canonicalJson(previous.identity) &&
      canonicalJson(oldFacts) === canonicalJson(facts)
    ) {
      // A settings read alone cannot renew publication after a new storefront conflict.
      const result = await verify?.(identity.url)
      if (result !== "conflict") {
        facts.publication = { identity, checkedOn: result === "clear" ? today : previous.checkedOn }
      }
    }
  }
  if (canonicalJson(stored?.jsonValue) === canonicalJson(facts)) {
    return facts
  }
  if (
    change &&
    (canonicalJson(change.original) !== canonicalJson(current) ||
      change.entered.shipping?.zones.some((zone) => zone.transit && !latest.zones.some((next) => next.id === zone.id)))
  ) {
    throw new FactsChangedError("Stored facts changed")
  }
  return writeFacts(query, sources, facts)
}

async function writeFacts(query: AdminQuery, sources: Sources, facts: StoreFacts) {
  const stored = sources.shop.storeFacts
  const { metafieldsSet } = await request<SetFacts>(query, setFactsMutation, {
    metafields: [
      {
        ownerId: sources.shop.id,
        ...storeFactsMetafield,
        compareDigest: stored?.compareDigest ?? null,
        type: "json",
        value: JSON.stringify(facts)
      }
    ]
  })
  if (
    metafieldsSet.userErrors.some((error) => error.code === "STALE_OBJECT" || error.code === "INVALID_COMPARE_DIGEST")
  ) {
    throw new FactsChangedError("Stored facts changed")
  }
  assertNoUserErrors(metafieldsSet.userErrors)
  return facts
}
