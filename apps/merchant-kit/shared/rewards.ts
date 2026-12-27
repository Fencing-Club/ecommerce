import {
  attributeVariable,
  type AttributeVariables,
  type CustomerMatch,
  type GiftCheckoutRules,
  maxRuleTags,
  maxTiers,
  noEnd,
  noStart,
  rewardedTag,
  type RewardsDeliveryConfig,
  type RewardsDiscountConfig,
  type RewardsValidationConfig
} from "./rewardsCheckout"
import { isObject, isStringList } from "./valueGuards"

/**
 * Rewards: free shipping and gift tiers. The page saves these settings in the `$app` `rewards-settings` shop metafield;
 * the free shipping rates themselves live in the store's shipping profiles. Checkout reads only what each function
 * needs (`rewardsCheckout.ts`), and the storefront reads its own copy (`StorefrontRewards`). See docs/rewards.md.
 */
/** A gift is 1 to 99 items, which only changes how the storefront words it. */
export const maxGiftCount = 99

/** Who a reward is for: null for everyone, or customers with any or none of the tags. */
export type CustomerRule = { match: CustomerMatch; tags: string[] }

/** When a reward runs, as UTC times, or null for no start or no end. */
export type RewardDates = { startsAt: string | null; endsAt: string | null }

type GiftFields = {
  /** The app's own ID, which stays the same when the gift's name or amount changes. */
  id: string
  /** One line, such as what's in a set. */
  description: string
  /** How many things the gift is. */
  count: number
  /** An off gift is kept but not offered. */
  on: boolean
}

/** A product variant given free. Its name is kept so the page can still say which gift it was if it's deleted. */
export type ProductGift = GiftFields & { type: "product"; productId: string; variantId: string; name: string }

/**
 * A gift that isn't a product. The sync Worker adds it to the order as a free item, so packing slips and invoices list
 * it, unless staff turn that off. Amounts are in the store's currency. Its stock, when staff track it, lives in the
 * Worker's database rather than here, so a save never overwrites what orders took.
 */
export type CustomGift = GiftFields & {
  type: "custom"
  name: string
  /** The photo in the store's Files, and its address. */
  imageId: string | null
  image: string | null
  /** Shown struck through beside Free. */
  value: number | null
  /** What the whole gift costs the store, for results. */
  cost: number | null
}

export type Gift = ProductGift | CustomGift

/**
 * An amount the cart reaches, in the store's currency, and the gifts a shopper chooses from there. A tier can have
 * amounts of its own in other currencies, and its own dates and customer rule on top of those for all gifts.
 */
export type Tier = RewardDates & {
  id: string
  minimum: number
  /** Amounts by currency code, for currencies other than the store's. A currency without one converts. */
  amounts: Record<string, number>
  /** Who the tier is for, on top of the gifts' rule, or null for the same as all gifts. */
  customers: CustomerRule | null
  gifts: Gift[]
}

/** What counts toward tiers: null for all products, or all but, or only, products in the collections. */
export type GiftCounting = { mode: "except" | "only"; collectionIds: string[] } | null

export type GiftSettings = RewardDates & {
  on: boolean
  customers: CustomerRule | null
  counting: GiftCounting
  oncePerCustomer: boolean
  /** A match on any selected tag excludes the customer. The default is Rewards gift. */
  exclusionTags?: string[]
  /** Whether the sync Worker adds each custom gift a shopper chose to the order as a free item. On unless turned off. */
  addCustomGiftsToOrders: boolean
  /** Lowest first. */
  tiers: Tier[]
}

/** Free shipping's minimum, name and zones live in its rates; these are what rates can't hold. */
export type MarketShipping = RewardDates & {
  minimum: number
  options: { marketId: string; id: string; signature: string; original: number | null }[]
  applied: boolean
}
export type FreeShippingSettings = RewardDates & {
  market?: MarketShipping
  on: boolean
  customers: CustomerRule | null
  /** The free rates the page manages: their method definition IDs, in every zone and profile. */
  rateIds: string[]
  bindings?: Record<string, string>
  profileVersions?: Record<string, number>
}

export type RewardsSettings = { gifts: GiftSettings; freeShipping: FreeShippingSettings }

export const emptyRewardsSettings: RewardsSettings = {
  gifts: {
    on: false,
    startsAt: null,
    endsAt: null,
    customers: null,
    counting: null,
    oncePerCustomer: false,
    addCustomGiftsToOrders: true,
    tiers: []
  },
  freeShipping: { on: false, startsAt: null, endsAt: null, customers: null, rateIds: [] }
}

const isTime = (value: unknown): value is string | null =>
  value === null || (typeof value === "string" && !Number.isNaN(Date.parse(value)))

const isAmount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0

const isCustomerRule = (value: unknown): value is CustomerRule | null =>
  value === null || (isObject(value) && (value.match === "any" || value.match === "none") && isStringList(value.tags))

const isGiftFields = (value: Record<string, unknown>) =>
  typeof value.id === "string" &&
  typeof value.description === "string" &&
  typeof value.count === "number" &&
  Number.isInteger(value.count) &&
  value.count >= 1 &&
  value.count <= maxGiftCount &&
  typeof value.on === "boolean"

const isGift = (value: unknown): value is Gift => {
  if (!isObject(value) || !isGiftFields(value) || typeof value.name !== "string") {
    return false
  }
  if (value.type === "product") {
    return typeof value.productId === "string" && typeof value.variantId === "string"
  }
  return (
    value.type === "custom" &&
    (value.imageId === null || typeof value.imageId === "string") &&
    (value.image === null || typeof value.image === "string") &&
    (value.value === null || isAmount(value.value)) &&
    (value.cost === null || isAmount(value.cost))
  )
}

const isAmounts = (value: unknown): value is Record<string, number> =>
  isObject(value) && Object.values(value).every((amount) => isAmount(amount) && amount > 0)

const isDates = (value: Record<string, unknown>) => isTime(value.startsAt) && isTime(value.endsAt)

const isCounting = (value: unknown): value is GiftCounting =>
  value === null ||
  (isObject(value) && (value.mode === "except" || value.mode === "only") && isStringList(value.collectionIds))

/**
 * A tier as saved. Settings saved before tiers had currency amounts, dates and a customer rule of their own read as
 * having none, so a store's tiers survive the change.
 */
function parseTier(value: unknown): Tier | null {
  if (!isObject(value) || typeof value.id !== "string" || !isAmount(value.minimum) || !Array.isArray(value.gifts)) {
    return null
  }
  const { amounts = {}, customers = null, startsAt = null, endsAt = null } = value
  if (
    !value.gifts.every(isGift) ||
    !isAmounts(amounts) ||
    !isCustomerRule(customers) ||
    !isTime(startsAt) ||
    !isTime(endsAt)
  ) {
    return null
  }
  return { id: value.id, minimum: value.minimum, amounts, customers, startsAt, endsAt, gifts: value.gifts }
}

export function validExclusionTag(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim() === value &&
    value.length > 0 &&
    value.length <= 255 &&
    !/[,\r\n]/.test(value)
  )
}

export function validExclusionTags(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= maxRuleTags &&
    value.every(validExclusionTag) &&
    new Set(value.map((tag) => tag.toLowerCase())).size === value.length
  )
}

/** Gift settings as saved, or null when they're invalid. Settings saved before counting existed count everything. */
function parseGiftSettings(value: unknown): GiftSettings | null {
  if (!isObject(value) || !Array.isArray(value.tiers)) {
    return null
  }
  const counting = value.counting ?? null
  const tiers = value.tiers.map(parseTier)
  // Keep the tag on stores that saved a single recipient tag before the picker was introduced.
  const exclusionTags =
    value.exclusionTags ?? (validExclusionTag(value.exclusionTag) ? [value.exclusionTag] : undefined)
  if (
    typeof value.on !== "boolean" ||
    !isTime(value.startsAt) ||
    !isTime(value.endsAt) ||
    !isCustomerRule(value.customers) ||
    !isCounting(counting) ||
    typeof value.oncePerCustomer !== "boolean" ||
    typeof value.addCustomGiftsToOrders !== "boolean" ||
    !tiers.every((tier) => tier !== null)
  ) {
    return null
  }
  return {
    on: value.on,
    startsAt: value.startsAt,
    endsAt: value.endsAt,
    customers: value.customers,
    counting,
    oncePerCustomer: value.oncePerCustomer,
    ...(validExclusionTags(exclusionTags) && { exclusionTags }),
    addCustomGiftsToOrders: value.addCustomGiftsToOrders,
    tiers
  }
}

const isMarketShipping = (value: unknown): value is MarketShipping =>
  isObject(value) &&
  isDates(value) &&
  isAmount(value.minimum) &&
  value.minimum > 0 &&
  typeof value.applied === "boolean" &&
  Array.isArray(value.options) &&
  value.options.every(
    (o: unknown) =>
      isObject(o) &&
      (o.original === null || (isAmount(o.original) && o.original > 0)) &&
      typeof o.id === "string" &&
      typeof o.signature === "string" &&
      typeof o.marketId === "string"
  )
const isFreeShippingSettings = (value: unknown): value is FreeShippingSettings =>
  isObject(value) &&
  typeof value.on === "boolean" &&
  isDates(value) &&
  isCustomerRule(value.customers) &&
  (value.market === undefined || isMarketShipping(value.market)) &&
  isStringList(value.rateIds) &&
  (value.profileVersions === undefined ||
    (isObject(value.profileVersions) && Object.values(value.profileVersions).every(Number.isInteger))) &&
  (value.bindings === undefined || (isObject(value.bindings) && isStringList(Object.values(value.bindings))))

/** The saved settings, or none set up when the metafield is missing or invalid. */
export function parseRewardsSettings(value: unknown): RewardsSettings {
  if (!isObject(value)) {
    return emptyRewardsSettings
  }
  return {
    gifts: parseGiftSettings(value.gifts) ?? emptyRewardsSettings.gifts,
    freeShipping: isFreeShippingSettings(value.freeShipping) ? value.freeShipping : emptyRewardsSettings.freeShipping
  }
}

/** Tiers lowest first: the order the page saves, the storefront shows and checkout reads them. */
export const byMinimum = (tiers: readonly Tier[]) => tiers.toSorted((a, b) => a.minimum - b.minimum)

/** Whether a time is inside a reward's dates. */
export const withinDates = (dates: RewardDates, now: number) =>
  (dates.startsAt === null || Date.parse(dates.startsAt) <= now) &&
  (dates.endsAt === null || Date.parse(dates.endsAt) > now)

/** A tier has one slot, independent of currency, labels and threshold edits. */
export const giftAttribute = (tierId: string) => `mk_rewards:${tierId}`

/** An order's attribute, as the Admin API gives it: a cart attribute the shopper's cart carried. */
export type OrderAttribute = { key: string; value: string | null }

/**
 * The custom gifts an order's shopper chose: one per tier whose attribute names one of that tier's custom gifts. An
 * attribute that names no tier, or a name that isn't one of the tier's custom gifts, is left alone, since shoppers can
 * set cart attributes themselves.
 */
export function chosenCustomGifts(settings: GiftSettings, _currency: string, attributes: readonly OrderAttribute[]) {
  const chosen = new Map(attributes.map(({ key, value }) => [key, value]))
  return byMinimum(settings.tiers).flatMap((tier) => {
    const name = chosen.get(giftAttribute(tier.id))
    return tier.gifts.filter((gift): gift is CustomGift => gift.type === "custom" && gift.id === name).slice(0, 1)
  })
}

/** The custom gifts to add to an order as free items, by name: those its shopper chose, unless the setting is off. */
export const orderCustomGifts = (
  settings: GiftSettings,
  currency: string,
  attributes: readonly OrderAttribute[],
  unavailable?: ReadonlySet<string>
) =>
  settings.addCustomGiftsToOrders
    ? chosenCustomGifts(settings, currency, attributes)
        .filter((gift) => !unavailable?.has(gift.id))
        .map(({ name, id }) => `${name} [mk_rewards:${id}]`)
    : []

/** The most a custom gift's stock can be set to. */
export const maxGiftStock = 1_000_000

/** Custom gifts' stock, by gift ID, for those staff track. A gift that isn't in it isn't tracked. */
export type GiftStock = ReadonlyMap<string, number>

/** Whether a custom gift can be chosen: untracked, or with stock left. */
export const inStock = (gift: CustomGift, stock: GiftStock) => (stock.get(gift.id) ?? 1) > 0

/** A gift checkout gives, and the storefront offers: on, and for a product, still a product. */
export type OfferedGifts = { variantIds: string[]; customGifts: string[] }

const noGifts: OfferedGifts = { variantIds: [], customGifts: [] }

/** A customer rule as checkout reads it. */
const tagRule = (rule: CustomerRule | null) => (rule ? { match: rule.match, tags: rule.tags } : null)

/** Every tag the gifts' rules name, for checkout's `hasTags`, each once. */
const ruleTags = (settings: GiftSettings) => [
  ...new Set([
    ...(settings.customers?.tags ?? []),
    ...(settings.oncePerCustomer ? (settings.exclusionTags ?? [rewardedTag]) : []),
    ...settings.tiers.flatMap((tier) => tier.customers?.tags ?? [])
  ])
]

/** What both gift functions read beyond their tiers. */
const checkoutRules = (settings: GiftSettings): GiftCheckoutRules => ({
  match: settings.customers?.match ?? null,
  customerTags: settings.customers?.tags ?? [],
  limitTags: settings.oncePerCustomer ? (settings.exclusionTags ?? [rewardedTag]) : [],
  tags: ruleTags(settings),
  counting: settings.counting?.mode ?? "all",
  collectionIds: settings.counting?.collectionIds ?? []
})

/**
 * The gifts checkout offers for a tier now. Outside the tier's own dates it offers none: functions can't read the
 * time, so the sync Worker writes their settings again as a tier's dates start and end.
 */
const offeredNow = (tier: Tier, offered: (tier: Tier) => OfferedGifts, now: number) =>
  withinDates(tier, now) ? offered(tier) : noGifts

/** A tier's part of checkout's settings. */
const checkoutTier = (tier: Tier, variantIds: string[]) => ({
  id: tier.id,
  minimum: tier.minimum,
  amounts: tier.amounts,
  customers: tagRule(tier.customers),
  products: tier.gifts.flatMap((gift) =>
    gift.type === "product" && gift.on && variantIds.includes(gift.variantId)
      ? [{ id: gift.id, variantId: gift.variantId }]
      : []
  )
})

/** The Rewards discount's settings: each tier with its product gifts on offer, lowest first. */
export function discountConfig(
  settings: GiftSettings,
  offered: (tier: Tier) => OfferedGifts,
  now: number
): RewardsDiscountConfig {
  return {
    ...checkoutRules(settings),
    tiers: byMinimum(settings.tiers).map((tier) => checkoutTier(tier, offeredNow(tier, offered, now).variantIds))
  }
}

/**
 * The checkout rule's settings. Every tier is listed, with no gifts while gifts are off, so a gift or an attribute
 * left in a cart is stopped too. Dates are in the store's time zone, as checkout compares them.
 */
export function validationConfig(
  settings: GiftSettings,
  offered: (tier: Tier) => OfferedGifts,
  { timeZone }: { currency: string; timeZone: string },
  now: number
): RewardsValidationConfig {
  const tiers = byMinimum(settings.tiers)
    .slice(0, maxTiers)
    .map((tier) => {
      const { variantIds, customGifts } = settings.on ? offeredNow(tier, offered, now) : noGifts
      const inactiveCustom = tier.gifts.flatMap((gift) =>
        gift.type === "custom" && !customGifts.includes(gift.id) ? [gift.id] : []
      )
      const inactive = tier.gifts.flatMap((gift) =>
        gift.type === "product" && (!gift.on || !variantIds.includes(gift.variantId))
          ? [{ id: gift.id, variantId: gift.variantId }]
          : []
      )
      return {
        ...checkoutTier(tier, variantIds),
        ...(inactiveCustom.length ? { inactiveCustom } : {}),
        ...(inactive.length ? { inactive } : {}),
        customGifts,
        attribute: giftAttribute(tier.id)
      }
    })
  const attributes: AttributeVariables = {}
  for (let index = 0; index < maxTiers; index++) {
    attributes[attributeVariable(index)] = tiers[index]?.attribute ?? null
  }
  return {
    ...attributes,
    ...checkoutRules(settings),
    tiers,
    startsAt: settings.startsAt ? localTime(settings.startsAt, timeZone) : noStart,
    endsAt: settings.endsAt ? localTime(settings.endsAt, timeZone) : noEnd
  }
}

/** Whether any tier has dates of its own, which the sync Worker then keeps checkout in step with. */
export const tiersHaveDates = (settings: GiftSettings) =>
  settings.tiers.some((tier) => tier.startsAt !== null || tier.endsAt !== null)

/** Free shipping's customer rule, for the delivery customization, or null when free shipping is for everyone. */
export function deliveryConfig(settings: FreeShippingSettings, rateName: string): RewardsDeliveryConfig | null {
  if (!settings.customers) {
    return null
  }
  return { rateName, match: settings.customers.match, customerTags: settings.customers.tags }
}

/** A UTC time as the store's local date and time, such as 2026-12-01T00:00:00, which checkout's local time takes. */
export function localTime(time: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).formatToParts(new Date(time))
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((each) => each.type === type)?.value ?? "00"
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}:${part("second")}`
}

/** A product gift in the storefront copy: the theme reads its name, photo, price and stock from the product. */
export type StorefrontProductGift = {
  id: string
  type: "product"
  handle: string
  variantId: string
  description: string
  count: number
}

/** A custom gift in the storefront copy, with its own name and photo, and whether its tracked stock has run out. */
export type StorefrontCustomGift = {
  id: string
  type: "custom"
  name: string
  image: string | null
  description: string
  count: number
  value: number | null
  available: boolean
}

type StorefrontRule = { match: CustomerMatch; tags: string[] } | null

export type StorefrontTier = RewardDates & {
  id: string
  minimum: number
  /** The tier's own amounts in other currencies, by currency code. A currency without one converts. */
  amounts: Record<string, number>
  /** The tier's own customer rule, on top of the gifts' rule, or null for the same as all gifts. */
  customers: StorefrontRule
  /** The cart attribute that holds a shopper's custom gift for this tier. */
  attribute: string
  gifts: (StorefrontProductGift | StorefrontCustomGift)[]
}

/** A collection that decides what counts toward tiers, as the storefront matches and names it. */
export type StorefrontCollection = { id: string; handle: string; title: string }

/**
 * The storefront copy: the `$app` `storefront-rewards` shop metafield, which the app's blocks and a theme's own code
 * read. Amounts are decimals in the store's currency, and variant and collection IDs are numeric, as Liquid has them.
 */
export type StorefrontRewards = {
  shippingModel?: "markets" | "unknown"
  customChoices?: { id: string; choices: string[] }[]
  freeShipping:
    | (RewardDates & {
        validUntil?: number
        markets?: Record<string, number>
        customers: StorefrontRule
        /** One entry per minimum, with the zones' ISO country codes, and `*` for a Rest of world zone. */
        minimums: { minimum: number; countries: string[] }[]
      })
    | null
  gifts:
    | (RewardDates & {
        customers: StorefrontRule
        oncePerCustomer: boolean
        exclusionTags?: string[]
        /** What counts toward tiers: null for all products, or all but, or only, products in the collections. */
        counting: { mode: "except" | "only"; collections: StorefrontCollection[] } | null
        tiers: StorefrontTier[]
      })
    | null
}

/** A free rate's minimum and the countries of its zone. */
export type ZoneMinimum = { minimum: number; countries: string[] }

/**
 * What the copy needs to know beyond the settings: the live rates, whether checkout gives gifts, the products, the
 * counting collections and the custom gifts' stock.
 */
export type StorefrontSources = {
  settings: RewardsSettings
  currency: string
  /** The active free rates' minimums by zone, or none while free shipping is off. */
  freeShippingZones: ZoneMinimum[]
  /** Whether the Rewards discount exists and runs now or later. */
  giftsAtCheckout: boolean
  /** Each product gift's variant, by its global ID: its product's handle while the product exists. */
  handles: ReadonlyMap<string, string>
  /** The counting collections that still exist, by global ID. */
  collections: ReadonlyMap<string, StorefrontCollection>
  stock: GiftStock
}

const numericId = (gid: string) => gid.slice(gid.lastIndexOf("/") + 1)

/** One entry per minimum, its zones' countries together, lowest first. */
function minimums(zones: readonly ZoneMinimum[]) {
  const byAmount = new Map<number, Set<string>>()
  for (const zone of zones) {
    const countries = byAmount.get(zone.minimum) ?? new Set<string>()
    for (const country of zone.countries) {
      countries.add(country)
    }
    byAmount.set(zone.minimum, countries)
  }
  return [...byAmount]
    .sort(([a], [b]) => a - b)
    .map(([minimum, countries]) => ({ minimum, countries: [...countries].sort() }))
}

/** The counting rule as the storefront reads it: its collections that still exist, with their handles and titles. */
function storefrontCounting(counting: GiftCounting, collections: ReadonlyMap<string, StorefrontCollection>) {
  if (!counting) {
    return null
  }
  const found = counting.collectionIds.flatMap((id) => {
    const collection = collections.get(id)
    return collection ? [{ ...collection, id: numericId(collection.id) }] : []
  })
  return { mode: counting.mode, collections: found }
}

/**
 * The storefront copy. A reward that's off, or that checkout can't give, is null, so the storefront never promises
 * what checkout won't give. Only gifts that are on, and product gifts whose product exists, are listed; a tier with
 * none is left out. A custom gift whose stock ran out is listed as unavailable, as a product gift out of stock is.
 */
export function toStorefrontRewards({
  settings,
  freeShippingZones,
  giftsAtCheckout,
  handles,
  collections,
  stock
}: StorefrontSources): StorefrontRewards {
  const { freeShipping, gifts } = settings
  const customChoices = gifts.tiers.flatMap((tier) => {
    const choices = tier.gifts.flatMap((gift) => (gift.type === "custom" ? [gift.id] : []))
    return choices.length ? [{ id: tier.id, choices }] : []
  })
  const tiers = byMinimum(gifts.tiers).flatMap((tier): StorefrontTier[] => {
    const offered = tier.gifts.flatMap((gift): StorefrontTier["gifts"] => {
      if (!gift.on) {
        return []
      }
      const shared = { id: gift.id, description: gift.description, count: gift.count }
      if (gift.type === "custom") {
        const available = inStock(gift, stock)
        return [{ ...shared, type: "custom", name: gift.name, image: gift.image, value: gift.value, available }]
      }
      const handle = handles.get(gift.variantId)
      return handle ? [{ ...shared, type: "product", handle, variantId: numericId(gift.variantId) }] : []
    })
    if (offered.length === 0) {
      return []
    }
    return [
      {
        id: tier.id,
        minimum: tier.minimum,
        amounts: tier.amounts,
        startsAt: tier.startsAt,
        endsAt: tier.endsAt,
        customers: tier.customers,
        attribute: giftAttribute(tier.id),
        gifts: offered
      }
    ]
  })
  return {
    ...(customChoices.length ? { customChoices } : {}),
    freeShipping:
      freeShipping.on && freeShippingZones.length > 0
        ? {
            startsAt: freeShipping.startsAt,
            endsAt: freeShipping.endsAt,
            customers: freeShipping.customers,
            minimums: minimums(freeShippingZones)
          }
        : null,
    gifts:
      gifts.on &&
      giftsAtCheckout &&
      tiers.length > 0 &&
      (!gifts.counting || gifts.counting.collectionIds.every((id) => collections.has(id)))
        ? {
            startsAt: gifts.startsAt,
            endsAt: gifts.endsAt,
            customers: gifts.customers,
            oncePerCustomer: gifts.oncePerCustomer,
            ...(gifts.oncePerCustomer && gifts.exclusionTags && { exclusionTags: gifts.exclusionTags }),
            counting: storefrontCounting(gifts.counting, collections),
            tiers
          }
        : null
  }
}
