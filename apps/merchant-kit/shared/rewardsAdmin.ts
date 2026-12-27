import { type AdminQuery, assertNoUserErrors, request } from "./adminApi"
import { canonicalJson } from "./canonicalJson"
import {
  discountConfig,
  type FreeShippingSettings,
  type GiftSettings,
  type GiftStock,
  inStock,
  type OfferedGifts,
  parseRewardsSettings,
  type RewardsSettings,
  type StorefrontCollection,
  type StorefrontRewards,
  type Tier,
  tiersHaveDates,
  toStorefrontRewards,
  validationConfig,
  validExclusionTags,
  withinDates
} from "./rewards"
import { fetchGiftProducts, fetchCollections, productGiftIds, type GiftProduct } from "./rewardsCatalog"
import { maxRuleTags, parseValidationConfig } from "./rewardsCheckout"
import { shippingRecovery, methodBindings, type FreeShippingSave, type ShippingJournal } from "./rewardsJournal"
import { marketClaims, marketDrift, marketPlan, readMarkets, writeMarkets } from "./rewardsMarkets"
import { fetchZones, readProfiles, updateProfiles } from "./rewardsProfiles"
import {
  freeShippingZones,
  planActive,
  planFreeShipping,
  ratesFingerprint,
  savedRateIds,
  zoneKey,
  isFreeRate,
  type Zone
} from "./rewardsShipping"
import {
  readShippingModel,
  shippingRead,
  shippingIssue,
  type ShippingIssue,
  marketAccess,
  shippingModel,
  type ShippingModel,
  requireMarkets,
  requireProfiles,
  FreeShippingChangedError
} from "./shippingModel"

/**
 * Rewards in the Admin API: reading the store's rewards, saving them, and rebuilding the storefront copy. The Rewards
 * page and the sync Worker share it. See docs/rewards.md.
 */

export const rewardsSettingsMetafield = { namespace: "$app", key: "rewards-settings" } as const
export const storefrontRewardsMetafield = { namespace: "$app", key: "storefront-rewards" } as const

/** The key of each Rewards function's settings, on its discount, validation or delivery customization. */
const configurationKey = "rewards-configuration"

/** What checkout and the admin call each Rewards function's owner. Shoppers see the discount's at checkout. */
const titles = { discount: "Rewards", validation: "Rewards checkout rule", delivery: "Rewards free shipping rule" }

export type RewardsShop = {
  id: string
  currency: string
  timeZone: string
  /** The other currencies the store sells in, which tiers can have amounts of their own in. */
  otherCurrencies: string[]
}

/** The Rewards discount, validation and delivery customization, when they exist, with the functions' settings. */
export type RewardsCheckout = {
  discount: { id: string; status: "ACTIVE" | "EXPIRED" | "SCHEDULED"; startsAt: string; config: unknown } | null
  validation: { id: string; enabled: boolean; config: unknown } | null
  delivery: { id: string; enabled: boolean } | null
}

/** Reads the custom gifts' stock: the Worker from its database, the page through the Worker. */
export type ReadStock = () => Promise<GiftStock>

export type RewardsState = {
  digest?: string | null
  variantRefs?: { compareDigest: string; jsonValue: unknown } | null
  copyDigest?: string | null
  shop: RewardsShop
  settings: RewardsSettings
  /** The storefront copy as the store has it now. */
  copy: unknown
  checkout: RewardsCheckout
  pendingShipping?: ShippingJournal
  model?: ShippingModel
  access?: { read: boolean; write: boolean }
  drift?: boolean
  shippingIssue?: ShippingIssue
  shippingBlocked?: boolean
  shippingDigest?: string | null
  zones: Zone[]
  /** Each product gift's variant, by its global ID, while it exists. */
  products: Map<string, GiftProduct>
  /** The collections that decide what counts toward tiers, by global ID, while they exist. */
  collections: Map<string, StorefrontCollection>
  stock: GiftStock
}

/** What writing checkout's gift settings needs. */
export type GiftsCheckoutState = Pick<RewardsState, "shop" | "settings" | "checkout" | "products" | "stock">

const shopQuery = `#graphql
  query RewardsShop {
    shop {
      id
      currencyCode
      ianaTimezone
      enabledPresentmentCurrencies
      shippingSave:metafield(namespace:"$app",key:"rewards-shipping-save"){compareDigest jsonValue}
      settings: metafield(namespace: "$app", key: "rewards-settings") {
        compareDigest
        jsonValue
      }
      variantRefs: metafield(namespace:"$app",key:"rewards-variants"){ compareDigest jsonValue }
      copy: metafield(namespace: "$app", key: "storefront-rewards") {
        compareDigest
        jsonValue
      }
    }
    validations(first: 25) {
      nodes {
        id
        enabled
        rewards: metafield(namespace: "$app", key: "rewards-configuration") {
          id
          jsonValue
        }
      }
    }
    deliveryCustomizations(first: 25) {
      nodes {
        id
        enabled
        rewards: metafield(namespace: "$app", key: "rewards-configuration") {
          id
        }
      }
    }
  }
`

type Owned = { id: string; enabled: boolean; rewards: { id: string; jsonValue?: unknown } | null }

type ShopData = {
  shop: {
    id: string
    currencyCode: string
    ianaTimezone: string
    enabledPresentmentCurrencies: string[]
    shippingSave?: { compareDigest: string; jsonValue: ShippingJournal } | null
    settings: { jsonValue: unknown; compareDigest: string } | null
    variantRefs: RewardsState["variantRefs"]
    copy: { jsonValue: unknown; compareDigest: string } | null
  }
  validations: { nodes: Owned[] }
  deliveryCustomizations: { nodes: Owned[] }
}

const discountsQuery = `#graphql
  query RewardsDiscount($after: String) {
    discountNodes(first: 100, after: $after, query: "method:automatic AND type:app") {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        id
        rewards: metafield(namespace: "$app", key: "rewards-configuration") {
          id
          jsonValue
        }
        discount {
          ... on DiscountAutomaticApp {
            status
            startsAt
          }
        }
      }
    }
  }
`

type DiscountsData = {
  discountNodes: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null }
    nodes: {
      id: string
      rewards: { id: string; jsonValue: unknown } | null
      discount: { status?: "ACTIVE" | "EXPIRED" | "SCHEDULED"; startsAt?: string }
    }[]
  }
}

/** The Rewards discount: the app's automatic discount that carries the Rewards settings. */
async function fetchDiscount(query: AdminQuery): Promise<RewardsCheckout["discount"]> {
  let after: string | null = null
  do {
    const { discountNodes }: DiscountsData = await request<DiscountsData>(query, discountsQuery, { after })
    const found = discountNodes.nodes.find(({ rewards }) => rewards)
    if (found?.discount.status && found.discount.startsAt) {
      const { status, startsAt } = found.discount
      return { id: found.id, status, startsAt, config: found.rewards?.jsonValue ?? null }
    }
    after = discountNodes.pageInfo.hasNextPage ? discountNodes.pageInfo.endCursor : null
  } while (after)
  return null
}

/** The app's validation or delivery customization: the one carrying its Rewards settings. */
function owned(nodes: Owned[]) {
  const node = nodes.find(({ rewards }) => rewards)
  return node ? { id: node.id, enabled: node.enabled, config: node.rewards?.jsonValue ?? null } : null
}

const rewardsShop = (shop: ShopData["shop"]): RewardsShop => ({
  id: shop.id,
  currency: shop.currencyCode,
  timeZone: shop.ianaTimezone,
  otherCurrencies: shop.enabledPresentmentCurrencies.filter((currency) => currency !== shop.currencyCode)
})

/** Reads everything the Rewards page and the storefront copy need. */
export async function fetchRewards(query: AdminQuery, readStock: ReadStock): Promise<RewardsState> {
  const [{ shop, validations, deliveryCustomizations }, discount, feature, stock] = await Promise.all([
    request<ShopData>(query, shopQuery),
    fetchDiscount(query),
    readShippingModel(query),
    readStock()
  ])
  const settings = parseRewardsSettings(shop.settings?.jsonValue)
  const model = feature.value ?? "unknown"
  const grants = model === "markets" ? await shippingRead("access", () => marketAccess(query)) : undefined
  const access = grants?.value
  let rates
  if (model === "profiles") {
    rates = await shippingRead("profiles", () => readProfiles(query))
  } else if (access?.read) {
    rates = await shippingRead("markets", () => readMarkets(query, shop.currencyCode))
  }
  const zones = rates?.value
  const issue =
    feature.issue ??
    grants?.issue ??
    rates?.issue ??
    (access && (!access.read || !access.write) ? shippingIssue("access", "access") : undefined)
  const pending = shop.shippingSave?.jsonValue.pending ? shop.shippingSave.jsonValue : undefined
  const canRecover = zones && pending && (pending.market ? model === "markets" && access?.write : model === "profiles")
  const delivery = owned(deliveryCustomizations.nodes)
  const drift = Boolean(
    model === "markets" && zones && access?.write && !pending && marketDrift(zones, settings.freeShipping.market)
  )
  const [products, collections] = await Promise.all([
    fetchGiftProducts(query, productGiftIds(settings.gifts)),
    fetchCollections(query, settings.gifts.counting?.collectionIds ?? [])
  ])
  return {
    shop: rewardsShop(shop),
    digest: shop.settings?.compareDigest ?? null,
    variantRefs: shop.variantRefs,
    copyDigest: shop.copy?.compareDigest ?? null,
    settings,
    copy: shop.copy?.jsonValue ?? null,
    checkout: {
      discount,
      validation: owned(validations.nodes),
      delivery: delivery && { id: delivery.id, enabled: delivery.enabled }
    },
    model,
    access,
    shippingIssue: issue ?? (drift ? shippingIssue("markets", "changed") : undefined),
    pendingShipping: canRecover ? pending : undefined,
    drift,
    shippingBlocked: drift || !zones || Boolean(pending) || (model === "markets" && !access?.write),
    shippingDigest: shop.shippingSave?.compareDigest ?? null,
    zones: zones ?? [],
    products,
    collections,
    stock
  }
}

/**
 * The gifts checkout gives for a tier: those that are on, for a product, whose product still exists, and for a custom
 * gift, with stock left when it's tracked.
 */
export const offeredGifts =
  (products: ReadonlyMap<string, GiftProduct>, stock: GiftStock) =>
  (tier: Tier): OfferedGifts => ({
    variantIds: tier.gifts.flatMap((gift) =>
      gift.on &&
      gift.type === "product" &&
      products.get(gift.variantId)?.onlineStore &&
      products.get(gift.variantId)?.availableForSale
        ? [gift.variantId]
        : []
    ),
    customGifts: tier.gifts.flatMap((gift) =>
      gift.on && gift.type === "custom" && inStock(gift, stock) ? [gift.id] : []
    )
  })

/** Use saved rewards from the verified shipping model for placement checks. */
export function savedRewardsOn({ settings, zones, model, shippingBlocked }: RewardsState) {
  const { gifts, freeShipping } = settings
  if (gifts.on && gifts.tiers.length) {
    return true
  }
  if (shippingBlocked) {
    return false
  }
  if (model === "markets") {
    return Boolean(freeShipping.market?.options.length && !marketDrift(zones, freeShipping.market))
  }
  return (
    model === "profiles" &&
    freeShipping.on &&
    zones.some((z) => z.rates.some((rate) => freeShipping.rateIds.includes(rate.id)))
  )
}

const storefrontCopy = ({
  model,
  shippingBlocked,
  shop,
  settings,
  checkout,
  zones,
  products,
  collections,
  stock
}: RewardsState): StorefrontRewards => {
  const copy = toStorefrontRewards({
    settings,
    currency: shop.currency,
    freeShippingZones:
      model === "profiles" && !shippingBlocked ? freeShippingZones(zones, settings.freeShipping.rateIds) : [],
    giftsAtCheckout:
      checkout.validation?.enabled === true && checkout.discount !== null && checkout.discount.status !== "EXPIRED",
    handles: new Map([...products].filter(([, p]) => p.onlineStore).map(([id, product]) => [id, product.handle])),
    collections,
    stock
  })

  if (model && model !== "profiles") {
    copy.shippingModel = model
  }
  const market = settings.freeShipping.market
  if (model === "markets" && !shippingBlocked && market) {
    const markets = marketClaims(zones, market)
    if (Object.keys(markets).length) {
      copy.freeShipping = { startsAt: market.startsAt, endsAt: market.endsAt, customers: null, minimums: [], markets }
    }
  }
  if (copy.freeShipping) {
    copy.freeShipping.validUntil = Math.floor(Date.now() / 300000) * 300 + 900
  }
  return copy
}

const metafieldsSetMutation = `#graphql
  mutation RewardsMetafieldsSet($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      userErrors {
        code
        message
      }
    }
  }
`

type MetafieldsSetData = { metafieldsSet: { userErrors: { message: string; code: string | null }[] } }

/** Resolve only the variants that appear in the published copy. Update both metafields atomically. */
function variantReferences(state: RewardsState, copy: StorefrontRewards) {
  const ids = [
    ...new Set(
      copy.gifts?.tiers.flatMap((tier) =>
        tier.gifts.flatMap((gift) =>
          gift.type === "product" ? ["gid://shopify/ProductVariant/" + gift.variantId] : []
        )
      ) ?? []
    )
  ]
  if (canonicalJson(state.variantRefs?.jsonValue ?? []) === canonicalJson(ids)) {
    return []
  }
  return [
    {
      metafield: { namespace: "$app", key: "rewards-variants" },
      value: ids,
      compareDigest: state.variantRefs?.compareDigest ?? null
    }
  ]
}

/** Writes JSON and variant reference lists in the app's namespace. */
async function setShopJson(
  query: AdminQuery,
  shopId: string,
  entries: { metafield: { namespace: string; key: string }; value: unknown; compareDigest?: string | null }[]
) {
  const { metafieldsSet } = await request<MetafieldsSetData>(query, metafieldsSetMutation, {
    metafields: entries.map(({ metafield, value, compareDigest }) => ({
      compareDigest,
      ownerId: shopId,
      ...metafield,
      type: metafield.key === "rewards-variants" ? "list.variant_reference" : "json",
      value: JSON.stringify(value)
    }))
  })
  if (metafieldsSet.userErrors.some(({ code }) => code === "STALE_OBJECT" || code === "INVALID_COMPARE_DIGEST")) {
    throw new StaleRewardsError()
  }
  assertNoUserErrors(metafieldsSet.userErrors)
}

/**
 * Rebuilds the storefront copy and writes it when it changed. The page runs this when it opens and after each save,
 * and the sync Worker when a discount or shipping profile changes, when a custom gift runs out or comes back, and once
 * a day.
 */
export async function syncStorefrontRewards(query: AdminQuery, state: RewardsState) {
  const copy = storefrontCopy(state)
  const current = await shippingModel(query)
  if (current !== state.model) {
    copy.freeShipping = null
    if (current === "profiles") {
      delete copy.shippingModel
    } else {
      copy.shippingModel = current
    }
  } else if (copy.freeShipping) {
    if (state.model === "markets") {
      const access = (await shippingRead("access", () => marketAccess(query))).value
      if (!access?.read || !access.write) {
        copy.freeShipping = null
      }
    }
  }
  const refs = variantReferences(state, copy)
  if (refs.length || canonicalJson(state.copy) !== canonicalJson(copy)) {
    await setShopJson(query, state.shop.id, [
      { metafield: storefrontRewardsMetafield, value: copy, compareDigest: state.copyDigest },
      ...refs
    ])
  }
  return copy
}

/** A store limit stopped a save. The page gives each its own message. */
export class StoreLimitError extends Error {
  constructor(readonly limit: "automaticDiscounts" | "deliveryCustomizations") {
    super(limit)
  }
}

type UserError = { message: string; code?: string | null }

/** Throws a store limit's own error, or Shopify's messages. */
function assertNoErrors(userErrors: readonly UserError[], limits: Record<string, StoreLimitError["limit"]> = {}) {
  const limit = userErrors.find(({ code }) => code && limits[code])
  if (limit?.code) {
    throw new StoreLimitError(limits[limit.code])
  }
  assertNoUserErrors(userErrors)
}

const deliveryDeleteMutation = `#graphql
  mutation RewardsDeliveryDelete($id: ID!) {
    deliveryCustomizationDelete(id: $id) {
      userErrors {
        message
        code
      }
    }
  }
`

type DeliveryDeleteData = { deliveryCustomizationDelete: { userErrors: UserError[] } }
const shippingSave = { namespace: "$app", key: "rewards-shipping-save" }
async function deleteDeliveryRule(query: AdminQuery, existing: RewardsCheckout["delivery"]) {
  if (existing) {
    await requireProfiles(query)
    const { deliveryCustomizationDelete } = await request<DeliveryDeleteData>(query, deliveryDeleteMutation, {
      id: existing.id
    })
    assertNoUserErrors(deliveryCustomizationDelete.userErrors)
  }
}

/** Reserve a durable journal before touching any profile. An interrupted operation
 * requires manual reconciliation. No subsequent click can duplicate a creation. */
export async function saveFreeShipping(
  query: AdminQuery,
  state: RewardsState,
  save: FreeShippingSave,
  now = Date.now()
): Promise<FreeShippingSettings> {
  const { settings, form } = save
  const previous = state.settings.freeShipping
  if (state.model === "markets") {
    if (
      state.shippingBlocked ||
      settings.customers ||
      state.checkout.delivery ||
      ratesFingerprint(state.zones, previous.rateIds) !== save.fingerprint ||
      save.takeOver?.length ||
      save.turnOff?.length
    ) {
      throw new FreeShippingChangedError()
    }
    const selected = settings.on ? form.zones : []
    if (settings.on && !selected.length) {
      throw new FreeShippingChangedError()
    }
    const plan = marketPlan(
      state.zones,
      previous.market,
      selected,
      settings.on ? (form.minimum ?? 0) : (previous.market?.minimum ?? 0),
      { startsAt: settings.startsAt, endsAt: settings.endsAt },
      now
    )
    return commitMarket(query, state, plan)
  }
  if (
    state.shippingBlocked ||
    (settings.on && (settings.customers || previous.customers || state.checkout.delivery)) ||
    canonicalJson(settings.rateIds) !== canonicalJson(previous.rateIds)
  ) {
    throw new FreeShippingChangedError()
  }
  const zones = await fetchZones(query)
  const adopted = save.takeOver ?? []
  const rateIds = [...previous.rateIds, ...adopted]
  const changed = [...rateIds, ...(save.turnOff ?? [])]
  if (
    ratesFingerprint(zones, previous.rateIds) !== save.fingerprint ||
    new Set(changed).size !== changed.length ||
    (adopted.length > 0 && (previous.rateIds.length > 0 || adopted.length !== 1)) ||
    changed.some((id) => !zones.some((zone) => zone.rates.some((rate) => rate.id === id && isFreeRate(rate)))) ||
    new Set(form.zones).size !== form.zones.length ||
    form.zones.some((key) => !zones.some((zone) => zoneKey(zone) === key)) ||
    adopted.some(
      (id) => !zones.some((zone) => form.zones.includes(zoneKey(zone)) && zone.rates.some((rate) => rate.id === id))
    ) ||
    (settings.on && (!form.zones.length || !form.minimum || form.minimum <= 0 || !form.name.trim()))
  ) {
    throw new FreeShippingChangedError()
  }
  const active = settings.on && withinDates(settings, now)
  const changes = settings.on
    ? planFreeShipping(zones, { form, active, currency: state.shop.currency, rateIds, turnOff: save.turnOff })
    : planActive(zones, previous.rateIds, false)
  await requireProfiles(query)
  const journal = {
    pending: true,
    started: Date.now(),
    baseline: zones,
    save,
    digest: state.digest,
    rule: state.checkout.delivery,
    active,
    changes: [...changes]
  }
  await setShopJson(query, state.shop.id, [
    { metafield: shippingSave, value: journal, compareDigest: state.shippingDigest ?? null }
  ])
  const { shop } = await request<ShopData>(query, shopQuery)
  if (
    !shop.shippingSave?.jsonValue.pending ||
    shop.settings?.compareDigest !== (state.digest ?? undefined) ||
    shop.id !== state.shop.id
  ) {
    throw new FreeShippingChangedError()
  }
  const untouched = (list: Zone[], profiles: Set<string>) => list.filter((zone) => !profiles.has(zone.profileId))
  const written = new Set<string>()
  for (const [id, profile] of changes) {
    const fresh = await fetchZones(query)
    if (canonicalJson(untouched(zones, written)) !== canonicalJson(untouched(fresh, written))) {
      throw new FreeShippingChangedError()
    }
    await updateProfiles(query, new Map([[id, profile]]))
    written.add(id)
  }
  const versions = new Map<string, number>()
  const saved = await fetchZones(query, versions)
  const ids = settings.on ? savedRateIds(saved, form, rateIds, zones, active) : previous.rateIds
  const other = (list: Zone[]) =>
    list.map((zone) => ({
      ...zone,
      rates: zone.rates.filter((rate) => !changed.includes(rate.id) && !ids.includes(rate.id))
    }))
  if (
    canonicalJson(other(zones)) !== canonicalJson(other(saved)) ||
    saved.some((zone) =>
      zone.rates.some(
        (rate) =>
          (ids.includes(rate.id) && rate.active !== active) ||
          (save.turnOff?.includes(rate.id) && rate.active) ||
          (rateIds.includes(rate.id) && !ids.includes(rate.id))
      )
    )
  ) {
    throw new FreeShippingChangedError()
  }
  if (!settings.on) {
    if (
      state.checkout.delivery &&
      (!ids.length ||
        ids.some(
          (id) => !saved.some((zone) => zone.rates.some((rate) => rate.id === id && isFreeRate(rate) && !rate.active))
        ))
    ) {
      throw new FreeShippingChangedError()
    }
    await deleteDeliveryRule(query, state.checkout.delivery)
  }
  const profileVersions = Object.fromEntries(
    [...versions].filter(([profile]) =>
      saved.some((z) => z.profileId === profile && z.rates.some((r) => ids.includes(r.id)))
    )
  )
  const freeShipping = {
    ...settings,
    ...(previous.market ? { market: previous.market } : {}),
    customers: null,
    rateIds: ids,
    bindings: methodBindings(saved, ids),
    profileVersions
  }
  const settingsAfter = { ...state.settings, freeShipping }
  await requireProfiles(query)
  const published = storefrontCopy({ ...state, settings: settingsAfter, zones: saved })
  await setShopJson(query, state.shop.id, [
    { metafield: shippingSave, value: { pending: false }, compareDigest: shop.shippingSave.compareDigest },
    { metafield: rewardsSettingsMetafield, value: settingsAfter, compareDigest: state.digest },
    {
      metafield: storefrontRewardsMetafield,
      value: published,
      compareDigest: state.copyDigest
    },
    ...variantReferences(state, published)
  ])
  return freeShipping
}

export async function reconcileShipping(query: AdminQuery, state: RewardsState, kind: string) {
  const decision = shippingRecovery(state)
  if (!decision || decision.kind !== kind || kind === "restricted") {
    throw new FreeShippingChangedError()
  }
  await assertCurrentRewards(query, state)
  const versions = new Map<string, number>()
  const market = state.model === "markets"
  if (market) {
    await requireMarkets(query)
  }
  const current = market ? await readMarkets(query, state.shop.currency) : await fetchZones(query, versions)
  if (canonicalJson(current) !== canonicalJson(state.zones)) {
    throw new FreeShippingChangedError()
  }
  if (!market && kind !== "retry" && state.checkout.delivery) {
    await deleteDeliveryRule(query, state.checkout.delivery)
  }
  const settings = {
    ...state.settings,
    freeShipping:
      !market && kind === "finish"
        ? { ...decision.settings, profileVersions: Object.fromEntries(versions) }
        : decision.settings
  }
  if (market) {
    await requireMarkets(query)
  } else {
    await requireProfiles(query)
  }
  const published = storefrontCopy({ ...state, settings, shippingBlocked: false })
  await setShopJson(query, state.shop.id, [
    { metafield: shippingSave, value: { pending: false }, compareDigest: state.shippingDigest },
    { metafield: rewardsSettingsMetafield, value: settings, compareDigest: state.digest },
    {
      metafield: storefrontRewardsMetafield,
      value: published,
      compareDigest: state.copyDigest
    },
    ...variantReferences(state, published)
  ])
}

async function commitMarket(query: AdminQuery, state: RewardsState, plan: ReturnType<typeof marketPlan>) {
  await requireMarkets(query)
  await assertCurrentRewards(query, state)
  const currency = state.shop.currency
  const journal: ShippingJournal = {
    pending: true,
    started: Date.now(),
    baseline: state.zones,
    active: plan.target.applied,
    digest: state.digest,
    market: plan
  }
  await setShopJson(query, state.shop.id, [
    { metafield: shippingSave, value: journal, compareDigest: state.shippingDigest ?? null }
  ])
  let digest: string | undefined
  let copyDigest = state.copyDigest
  const verify = async () => {
    await requireMarkets(query)
    const { shop } = await request<ShopData>(query, shopQuery)
    if (
      !sameRewardsShop(state.shop, rewardsShop(shop)) ||
      (shop.settings?.compareDigest ?? null) !== state.digest ||
      !shop.shippingSave?.compareDigest ||
      (digest !== undefined && shop.shippingSave.compareDigest !== digest) ||
      canonicalJson(shop.shippingSave.jsonValue) !== canonicalJson(journal)
    ) {
      throw new FreeShippingChangedError()
    }
    digest = shop.shippingSave.compareDigest
    copyDigest = shop.copy?.compareDigest ?? null
  }
  await writeMarkets(query, state.zones, plan.expected, currency, verify)
  await verify()
  const freeShipping = { ...state.settings.freeShipping, market: plan.target }
  const settings = { ...state.settings, freeShipping }
  const published = storefrontCopy({ ...state, zones: plan.expected, settings })
  await setShopJson(query, state.shop.id, [
    { metafield: shippingSave, value: { pending: false }, compareDigest: digest },
    { metafield: rewardsSettingsMetafield, value: settings, compareDigest: state.digest },
    { metafield: storefrontRewardsMetafield, value: published, compareDigest: copyDigest },
    ...variantReferences(state, published)
  ])
  return freeShipping
}

const discountCreateMutation = `#graphql
  mutation RewardsDiscountCreate($input: DiscountAutomaticAppInput!) {
    discountAutomaticAppCreate(automaticAppDiscount: $input) {
      userErrors {
        message
        code
      }
    }
  }
`

const discountUpdateMutation = `#graphql
  mutation RewardsDiscountUpdate($id: ID!, $input: DiscountAutomaticAppInput!) {
    discountAutomaticAppUpdate(id: $id, automaticAppDiscount: $input) {
      userErrors {
        message
        code
      }
    }
  }
`

const discountDeactivateMutation = `#graphql
  mutation RewardsDiscountDeactivate($id: ID!) {
    discountAutomaticDeactivate(id: $id) {
      userErrors {
        message
        code
      }
    }
  }
`

const discountDeleteMutation = `#graphql
  mutation RewardsDiscountDelete($id: ID!) {
    discountAutomaticDelete(id: $id) {
      userErrors {
        message
        code
      }
    }
  }
`

type DiscountData<Name extends string> = Record<Name, { userErrors: UserError[] }>

const discountLimits = { MAX_APP_DISCOUNTS: "automaticDiscounts", EXCEEDED_MAX: "automaticDiscounts" } as const

const validationCreateMutation = `#graphql
  mutation RewardsValidationCreate($input: ValidationCreateInput!) {
    validationCreate(validation: $input) {
      userErrors {
        message
        code
      }
    }
  }
`

const validationUpdateMutation = `#graphql
  mutation RewardsValidationUpdate($id: ID!, $input: ValidationUpdateInput!) {
    validationUpdate(id: $id, validation: $input) {
      userErrors {
        message
        code
      }
    }
  }
`

const validationDeleteMutation = `#graphql
  mutation RewardsValidationDelete($id: ID!) {
    validationDelete(id: $id) {
      userErrors {
        message
        code
      }
    }
  }
`

const configMetafield = (config: unknown) => [
  { namespace: "$app", key: configurationKey, type: "json", value: JSON.stringify(config) }
]

/** Runs a mutation whose payload has user errors, and throws with them. */
async function mutate<Name extends string>(
  query: AdminQuery,
  document: string,
  name: Name,
  variables: Record<string, unknown>,
  limits: Record<string, StoreLimitError["limit"]> = {}
) {
  const data = await request<DiscountData<Name>>(query, document, variables)
  assertNoErrors(data[name].userErrors, limits)
}

/**
 * Saves gifts to checkout: the Rewards discount and the checkout rule, from the gift settings. Both exist while a
 * tier does. Turning gifts off deactivates the discount, and the checkout rule then stops any gift left in a cart.
 */
export async function saveGifts(query: AdminQuery, state: RewardsState, gifts: GiftSettings, now = Date.now()) {
  const identifiers = [
    gifts.tiers.map((tier) => tier.id),
    gifts.tiers.flatMap((tier) => tier.gifts.map((gift) => gift.id))
  ]
  if (
    identifiers.some(
      (ids) =>
        new Set(ids).size !== ids.length ||
        ids.some((id) => typeof id !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(id))
    )
  ) {
    throw new RangeError("Invalid gift identifiers")
  }
  if (gifts.exclusionTags !== undefined && !validExclusionTags(gifts.exclusionTags)) {
    throw new RangeError("Invalid gift recipient tags")
  }
  const { discount, validation } = state.checkout
  if (gifts.tiers.length === 0) {
    if (discount) {
      await mutate(query, discountDeleteMutation, "discountAutomaticDelete", { id: discount.id })
    }
    if (validation) {
      await mutate(query, validationDeleteMutation, "validationDelete", { id: validation.id })
    }
    return
  }
  const { checkRule, discountRule } = giftsCheckoutConfigs({ ...state, settings: { ...state.settings, gifts } }, now)
  if (!fitsCheckout(state, gifts, now)) {
    throw new RangeError("Rewards checkout settings are too large")
  }
  if (validation) {
    await mutate(query, validationUpdateMutation, "validationUpdate", {
      id: validation.id,
      input: { enable: true, metafields: configMetafield(checkRule) }
    })
  } else {
    await mutate(query, validationCreateMutation, "validationCreate", {
      input: {
        functionHandle: "rewards-validation",
        title: titles.validation,
        enable: true,
        blockOnFailure: false,
        metafields: configMetafield(checkRule)
      }
    })
  }
  const input = {
    title: titles.discount,
    combinesWith: { productDiscounts: true, orderDiscounts: true, shippingDiscounts: true },
    discountClasses: ["PRODUCT"],
    metafields: configMetafield(discountRule)
  }
  if (!gifts.on) {
    if (discount) {
      await mutate(query, discountUpdateMutation, "discountAutomaticAppUpdate", { id: discount.id, input })
      if (discount.status !== "EXPIRED") {
        await mutate(query, discountDeactivateMutation, "discountAutomaticDeactivate", { id: discount.id })
      }
    }
    return
  }
  const dates = { startsAt: gifts.startsAt ?? new Date(now).toISOString(), endsAt: gifts.endsAt }
  if (discount) {
    await mutate(
      query,
      discountUpdateMutation,
      "discountAutomaticAppUpdate",
      { id: discount.id, input: { ...input, ...dates } },
      discountLimits
    )
  } else {
    await mutate(
      query,
      discountCreateMutation,
      "discountAutomaticAppCreate",
      { input: { ...input, ...dates, functionHandle: "rewards-discount" } },
      discountLimits
    )
  }
}

/** The discount's and the checkout rule's settings for the gift settings, the products and the stock, now. */
function giftsCheckoutConfigs({ shop, settings, products, stock }: GiftsCheckoutState, now: number) {
  const offered = offeredGifts(products, stock)
  return {
    checkRule: validationConfig(settings.gifts, offered, shop, now),
    discountRule: discountConfig(settings.gifts, offered, now)
  }
}

/** Budget for all tiers, including gifts that can become available on the next stock or schedule change. */
export function fitsCheckout(state: GiftsCheckoutState, gifts: GiftSettings, now = Date.now()) {
  const all = { ...gifts, on: true, tiers: gifts.tiers.map((tier) => ({ ...tier, startsAt: null, endsAt: null })) }
  const configs = giftsCheckoutConfigs({ ...state, stock: new Map(), settings: { ...state.settings, gifts: all } }, now)
  return Object.values(configs).every(
    (config) => config.tags.length <= maxRuleTags && new TextEncoder().encode(JSON.stringify(config)).length <= 10000
  )
}

/**
 * Writes the discount's and the checkout rule's settings again when they changed: when a tier's dates start or end,
 * or a custom gift runs out or comes back. Only the page makes or removes them, so this leaves alone a store without
 * them. Gives whether it wrote either.
 */
export async function syncGiftsCheckout(query: AdminQuery, state: GiftsCheckoutState, now = Date.now()) {
  const { discount, validation } = state.checkout
  if (state.settings.gifts.tiers.length === 0) {
    return false
  }
  const { checkRule, discountRule } = giftsCheckoutConfigs(state, now)
  let wrote = false
  if (validation && canonicalJson(validation.config) !== canonicalJson(checkRule)) {
    await mutate(query, validationUpdateMutation, "validationUpdate", {
      id: validation.id,
      input: { enable: true, metafields: configMetafield(checkRule) }
    })
    wrote = true
  }
  if (discount && canonicalJson(discount.config) !== canonicalJson(discountRule)) {
    await mutate(query, discountUpdateMutation, "discountAutomaticAppUpdate", {
      id: discount.id,
      input: { metafields: configMetafield(discountRule) }
    })
    wrote = true
  }
  return wrote
}

/**
 * Keeps checkout in step with each tier's own dates, which functions can't check: the sync Worker runs this every
 * five minutes. It also writes settings left in a shape the functions no longer read, as after an update to them.
 * Gives whether it wrote any.
 */
export async function syncGiftDates(query: AdminQuery, readStock: ReadStock, now = Date.now()) {
  const { shop, validations } = await request<ShopData>(query, shopQuery)
  const settings = parseRewardsSettings(shop.settings?.jsonValue)
  const validation = owned(validations.nodes)
  const current = validation === null || parseValidationConfig(validation.config) !== null
  if (settings.gifts.tiers.length === 0 || (current && !tiersHaveDates(settings.gifts))) {
    return false
  }
  const [discount, products, stock] = await Promise.all([
    fetchDiscount(query),
    fetchGiftProducts(query, productGiftIds(settings.gifts)),
    readStock()
  ])
  const checkout = { discount, validation, delivery: null }
  return syncGiftsCheckout(query, { shop: rewardsShop(shop), settings, checkout, products, stock }, now)
}

/** Turns the Rewards checkout rule back on after someone turned it off in Settings > Checkout. */
export async function enableCheckoutRule(query: AdminQuery, validation: NonNullable<RewardsCheckout["validation"]>) {
  await mutate(query, validationUpdateMutation, "validationUpdate", { id: validation.id, input: { enable: true } })
}

/** Writes the Rewards settings. */
export const saveRewardsSettings = (query: AdminQuery, state: RewardsState, settings: RewardsSettings) =>
  setShopJson(query, state.shop.id, [
    { metafield: rewardsSettingsMetafield, value: settings, compareDigest: state.digest }
  ])

export class StaleRewardsError extends Error {}

/** A draft belongs to one shop, time zone and set of currencies, even after its own save changes the digest. */
export function sameRewardsShop(before: RewardsShop, after: RewardsShop) {
  return (
    before.id === after.id &&
    before.currency === after.currency &&
    before.timeZone === after.timeZone &&
    canonicalJson(before.otherCurrencies.toSorted()) === canonicalJson(after.otherCurrencies.toSorted())
  )
}

/** Check before updating a rate, stock or function. Shopify rechecks the digest on the final settings write. */
export async function assertCurrentRewards(query: AdminQuery, state: RewardsState) {
  const { shop } = await request<ShopData>(query, shopQuery)
  if (!sameRewardsShop(state.shop, rewardsShop(shop)) || (shop.settings?.compareDigest ?? null) !== state.digest) {
    throw new StaleRewardsError()
  }
}

/**
 * Keeps free shipping's rates in step with its dates: active inside them, inactive outside. The sync Worker runs this
 * every five minutes. Gives whether it changed any rate.
 */
export async function syncFreeShippingDates(query: AdminQuery, now = Date.now(), readStock?: ReadStock) {
  const { shop } = await request<ShopData>(query, shopQuery)
  const { freeShipping } = parseRewardsSettings(shop.settings?.jsonValue)
  const copy = shop.copy?.jsonValue
  const claim = copy && typeof copy === "object" && "freeShipping" in copy ? copy.freeShipping : null
  const market = freeShipping.market
  const model = await shippingModel(query)
  const previousModel = copy && typeof copy === "object" && "shippingModel" in copy ? copy.shippingModel : "profiles"
  const switched = previousModel !== model
  if (!claim && !freeShipping.on && !market?.options.length) {
    return switched
  }
  const published = claim && typeof claim === "object" && "markets" in claim ? "markets" : "profiles"
  const until = claim && typeof claim === "object" && "validUntil" in claim ? Number(claim.validUntil) : 0
  const refresh = switched || Boolean(claim && (published !== model || !(until > now / 1000 + 300)))
  if (shop.shippingSave?.jsonValue.pending || model === "unknown") {
    return switched || Boolean(claim)
  }
  if (model === "markets") {
    if (!market?.options.length) {
      return switched || Boolean(claim)
    }
    const access = (await shippingRead("access", () => marketAccess(query))).value
    if (!access?.read || !access.write) {
      return switched || Boolean(claim)
    }
    const active = withinDates(market, now)
    if (active === market.applied) {
      return refresh || (!claim && active)
    }
    if (!readStock) {
      throw new FreeShippingChangedError()
    }
    const state = await fetchRewards(query, readStock)
    if (
      state.model !== model ||
      state.shippingBlocked ||
      state.checkout.delivery ||
      state.digest !== (shop.settings?.compareDigest ?? null)
    ) {
      throw new FreeShippingChangedError()
    }
    const selected = state.zones.filter((z) => market.options.some((o) => o.id === z.id)).map(zoneKey)
    const plan = marketPlan(
      state.zones,
      market,
      selected,
      market.minimum,
      { startsAt: market.startsAt, endsAt: market.endsAt },
      now
    )
    await commitMarket(query, state, plan)
    return false
  }
  if (!freeShipping.on) {
    return switched || Boolean(claim)
  }
  if (freeShipping.customers || (freeShipping.startsAt === null && freeShipping.endsAt === null)) {
    return refresh || !claim
  }
  const zones = await fetchZones(query)
  if (
    freeShipping.rateIds.some(
      (id) => !zones.some((zone) => zone.rates.some((rate) => rate.id === id && isFreeRate(rate)))
    )
  ) {
    throw new FreeShippingChangedError()
  }
  if (
    !freeShipping.bindings ||
    canonicalJson(freeShipping.bindings) !== canonicalJson(methodBindings(zones, freeShipping.rateIds))
  ) {
    throw new FreeShippingChangedError()
  }
  const active = withinDates(freeShipping, now)
  const changes = planActive(zones, freeShipping.rateIds, active)
  if (!changes.size) {
    return refresh || (!claim && active)
  }
  await requireProfiles(query)
  await setShopJson(query, shop.id, [
    {
      metafield: shippingSave,
      value: {
        pending: true,
        started: Date.now(),
        baseline: zones,
        active,
        changes: [...changes],
        digest: shop.settings?.compareDigest
      },
      compareDigest: shop.shippingSave?.compareDigest ?? null
    }
  ])
  const locked = await request<ShopData>(query, shopQuery)
  if (
    !locked.shop.shippingSave?.jsonValue.pending ||
    locked.shop.settings?.compareDigest !== shop.settings?.compareDigest
  ) {
    throw new FreeShippingChangedError()
  }
  for (const [id, profile] of changes) {
    const latest = await fetchZones(query)
    if (
      canonicalJson(zones.filter((z) => z.profileId === id)) !== canonicalJson(latest.filter((z) => z.profileId === id))
    ) {
      throw new FreeShippingChangedError()
    }
    await updateProfiles(query, new Map([[id, profile]]))
  }
  const saved = await fetchZones(query)
  if (
    canonicalJson(freeShipping.bindings) !== canonicalJson(methodBindings(saved, freeShipping.rateIds)) ||
    saved.some((zone) => zone.rates.some((rate) => freeShipping.rateIds.includes(rate.id) && rate.active !== active))
  ) {
    throw new FreeShippingChangedError()
  }
  await requireProfiles(query)
  await setShopJson(query, shop.id, [
    { metafield: shippingSave, value: { pending: false }, compareDigest: locked.shop.shippingSave.compareDigest }
  ])
  return true
}
