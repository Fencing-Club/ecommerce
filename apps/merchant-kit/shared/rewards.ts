import {
  attributeVariable,
  type AttributeVariables,
  type CustomerMatch,
  maxTiers,
  noEnd,
  noStart,
  rewardedTag,
  type RewardsDeliveryConfig,
  type RewardsDiscountConfig,
  type RewardsValidationConfig
} from "./rewardsCheckout"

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
 * it, unless staff turn that off. Amounts are in the store's currency.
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

/** An amount the cart reaches, in the store's currency, and the gifts a shopper chooses from there. */
export type Tier = { id: string; minimum: number; gifts: Gift[] }

export type GiftSettings = RewardDates & {
  on: boolean
  customers: CustomerRule | null
  oncePerCustomer: boolean
  /** Whether the sync Worker adds each custom gift a shopper chose to the order as a free item. On unless turned off. */
  addCustomGiftsToOrders: boolean
  /** Lowest first. */
  tiers: Tier[]
}

/** Free shipping's minimum, name and zones live in its rates; these are what rates can't hold. */
export type FreeShippingSettings = RewardDates & {
  on: boolean
  customers: CustomerRule | null
  /** The free rates the page manages: their method definition IDs, in every zone and profile. */
  rateIds: string[]
}

export type RewardsSettings = { gifts: GiftSettings; freeShipping: FreeShippingSettings }

export const emptyRewardsSettings: RewardsSettings = {
  gifts: {
    on: false,
    startsAt: null,
    endsAt: null,
    customers: null,
    oncePerCustomer: false,
    addCustomGiftsToOrders: true,
    tiers: []
  },
  freeShipping: { on: false, startsAt: null, endsAt: null, customers: null, rateIds: [] }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string")

const isTime = (value: unknown): value is string | null =>
  value === null || (typeof value === "string" && !Number.isNaN(Date.parse(value)))

const isAmount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0

const isCustomerRule = (value: unknown): value is CustomerRule | null =>
  value === null || (isRecord(value) && (value.match === "any" || value.match === "none") && isStringList(value.tags))

const isGiftFields = (value: Record<string, unknown>) =>
  typeof value.id === "string" &&
  typeof value.description === "string" &&
  typeof value.count === "number" &&
  Number.isInteger(value.count) &&
  value.count >= 1 &&
  value.count <= maxGiftCount &&
  typeof value.on === "boolean"

const isGift = (value: unknown): value is Gift => {
  if (!isRecord(value) || !isGiftFields(value) || typeof value.name !== "string") {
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

const isTier = (value: unknown): value is Tier =>
  isRecord(value) &&
  typeof value.id === "string" &&
  isAmount(value.minimum) &&
  Array.isArray(value.gifts) &&
  value.gifts.every(isGift)

const isDates = (value: Record<string, unknown>) => isTime(value.startsAt) && isTime(value.endsAt)

const isGiftSettings = (value: unknown): value is GiftSettings =>
  isRecord(value) &&
  typeof value.on === "boolean" &&
  isDates(value) &&
  isCustomerRule(value.customers) &&
  typeof value.oncePerCustomer === "boolean" &&
  typeof value.addCustomGiftsToOrders === "boolean" &&
  Array.isArray(value.tiers) &&
  value.tiers.every(isTier)

const isFreeShippingSettings = (value: unknown): value is FreeShippingSettings =>
  isRecord(value) &&
  typeof value.on === "boolean" &&
  isDates(value) &&
  isCustomerRule(value.customers) &&
  isStringList(value.rateIds)

/** The saved settings, or none set up when the metafield is missing or invalid. */
export function parseRewardsSettings(value: unknown): RewardsSettings {
  if (!isRecord(value)) {
    return emptyRewardsSettings
  }
  return {
    gifts: isGiftSettings(value.gifts) ? value.gifts : emptyRewardsSettings.gifts,
    freeShipping: isFreeShippingSettings(value.freeShipping) ? value.freeShipping : emptyRewardsSettings.freeShipping
  }
}

/** Tiers lowest first: the order the page saves, the storefront shows and checkout reads them. */
export const byMinimum = (tiers: readonly Tier[]) => tiers.toSorted((a, b) => a.minimum - b.minimum)

/** Whether a time is inside a reward's dates. */
export const withinDates = (dates: RewardDates, now: number) =>
  (dates.startsAt === null || Date.parse(dates.startsAt) <= now) &&
  (dates.endsAt === null || Date.parse(dates.endsAt) > now)

/**
 * The cart attribute that holds a shopper's custom gift for a tier, named for its amount so the order reads well
 * under Additional details: "Free gift at $175".
 */
export function giftAttribute(minimum: number, currency: string) {
  const whole = Number.isInteger(minimum)
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2
  }).format(minimum)
  return `Free gift at ${amount}`
}

/** An order's attribute, as the Admin API gives it: a cart attribute the shopper's cart carried. */
export type OrderAttribute = { key: string; value: string | null }

/**
 * The custom gifts an order's shopper chose, by name, to add to the order as free items: one per tier whose attribute
 * names one of that tier's custom gifts. None while the setting is off. An attribute that names no tier, or a name
 * that isn't one of the tier's custom gifts, is left alone, since shoppers can set cart attributes themselves.
 */
export function orderCustomGifts(settings: GiftSettings, currency: string, attributes: readonly OrderAttribute[]) {
  if (!settings.addCustomGiftsToOrders) {
    return []
  }
  const chosen = new Map(attributes.map(({ key, value }) => [key, value]))
  return byMinimum(settings.tiers).flatMap((tier) => {
    const name = chosen.get(giftAttribute(tier.minimum, currency))
    const gift = tier.gifts.find((each) => each.type === "custom" && each.name === name)
    return gift ? [gift.name] : []
  })
}

/** A gift checkout gives, and the storefront offers: on, and for a product, still a product. */
export type OfferedGifts = { variantIds: string[]; customGifts: string[] }

/** The customer rule as checkout reads it. */
const ruleConfig = (rule: CustomerRule | null) => ({ match: rule?.match ?? null, customerTags: rule?.tags ?? [] })

/** The Rewards discount's settings: the tiers that have a product gift on offer. */
export function discountConfig(settings: GiftSettings, offered: (tier: Tier) => OfferedGifts): RewardsDiscountConfig {
  return {
    tiers: byMinimum(settings.tiers).map((tier) => ({
      id: tier.id,
      minimum: tier.minimum,
      variantIds: offered(tier).variantIds
    })),
    ...ruleConfig(settings.customers),
    limitTags: settings.oncePerCustomer ? [rewardedTag] : []
  }
}

/**
 * The checkout rule's settings. Every tier is listed, with no gifts while gifts are off, so a gift or an attribute
 * left in a cart is stopped too. Dates are in the store's time zone, as checkout compares them.
 */
export function validationConfig(
  settings: GiftSettings,
  offered: (tier: Tier) => OfferedGifts,
  { currency, timeZone }: { currency: string; timeZone: string }
): RewardsValidationConfig {
  const tiers = byMinimum(settings.tiers)
    .slice(0, maxTiers)
    .map((tier) => {
      const gifts = settings.on ? offered(tier) : { variantIds: [], customGifts: [] }
      return { id: tier.id, minimum: tier.minimum, ...gifts, attribute: giftAttribute(tier.minimum, currency) }
    })
  const attributes: AttributeVariables = {}
  for (let index = 0; index < maxTiers; index++) {
    attributes[attributeVariable(index)] = tiers[index]?.attribute ?? null
  }
  return {
    ...attributes,
    tiers,
    ...ruleConfig(settings.customers),
    limitTags: settings.oncePerCustomer ? [rewardedTag] : [],
    startsAt: settings.startsAt ? localTime(settings.startsAt, timeZone) : noStart,
    endsAt: settings.endsAt ? localTime(settings.endsAt, timeZone) : noEnd
  }
}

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

/** A custom gift in the storefront copy, with its own name and photo. */
export type StorefrontCustomGift = {
  id: string
  type: "custom"
  name: string
  image: string | null
  description: string
  count: number
  value: number | null
}

export type StorefrontTier = {
  id: string
  minimum: number
  /** The cart attribute that holds a shopper's custom gift for this tier. */
  attribute: string
  gifts: (StorefrontProductGift | StorefrontCustomGift)[]
}

type StorefrontRule = { match: CustomerMatch; tags: string[] } | null

/**
 * The storefront copy: the `$app` `storefront-rewards` shop metafield, which the app's blocks and a theme's own code
 * read. Amounts are decimals in the store's currency, and variant IDs are numeric, as Liquid has them.
 */
export type StorefrontRewards = {
  freeShipping:
    | (RewardDates & {
        customers: StorefrontRule
        /** One entry per minimum, with the zones' ISO country codes, and `*` for a Rest of world zone. */
        minimums: { minimum: number; countries: string[] }[]
      })
    | null
  gifts: (RewardDates & { customers: StorefrontRule; oncePerCustomer: boolean; tiers: StorefrontTier[] }) | null
}

/** A free rate's minimum and the countries of its zone. */
export type ZoneMinimum = { minimum: number; countries: string[] }

/** What the copy needs to know beyond the settings: the live rates, whether checkout gives gifts, and the products. */
export type StorefrontSources = {
  settings: RewardsSettings
  currency: string
  /** The active free rates' minimums by zone, or none while free shipping is off. */
  freeShippingZones: ZoneMinimum[]
  /** Whether the Rewards discount exists and runs now or later. */
  giftsAtCheckout: boolean
  /** Each product gift's variant, by its global ID: its product's handle while the product exists. */
  handles: ReadonlyMap<string, string>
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

/**
 * The storefront copy. A reward that's off, or that checkout can't give, is null, so the storefront never promises
 * what checkout won't give. Only gifts that are on, and product gifts whose product exists, are listed; a tier with
 * none is left out.
 */
export function toStorefrontRewards({
  settings,
  currency,
  freeShippingZones,
  giftsAtCheckout,
  handles
}: StorefrontSources): StorefrontRewards {
  const { freeShipping, gifts } = settings
  const tiers = byMinimum(gifts.tiers).flatMap((tier): StorefrontTier[] => {
    const offered = tier.gifts.flatMap((gift): StorefrontTier["gifts"] => {
      if (!gift.on) {
        return []
      }
      const shared = { id: gift.id, description: gift.description, count: gift.count }
      if (gift.type === "custom") {
        return [{ ...shared, type: "custom", name: gift.name, image: gift.image, value: gift.value }]
      }
      const handle = handles.get(gift.variantId)
      return handle ? [{ ...shared, type: "product", handle, variantId: numericId(gift.variantId) }] : []
    })
    if (offered.length === 0) {
      return []
    }
    return [{ id: tier.id, minimum: tier.minimum, attribute: giftAttribute(tier.minimum, currency), gifts: offered }]
  })
  return {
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
      gifts.on && giftsAtCheckout && tiers.length > 0
        ? {
            startsAt: gifts.startsAt,
            endsAt: gifts.endsAt,
            customers: gifts.customers,
            oncePerCustomer: gifts.oncePerCustomer,
            tiers
          }
        : null
  }
}
