import { isObject, isStringList } from "./valueGuards"
/**
 * What checkout reads for Rewards: the settings each of its three functions keeps in its `$app`
 * `rewards-configuration` metafield, and the rules they share. The Rewards page writes them from the Rewards settings
 * on each save, and the sync Worker writes them again when a tier's dates start or end or a custom gift runs out or
 * comes back. See docs/rewards.md.
 *
 * The functions read their tags, collections and the custom gifts' cart attributes as input query variables, so those
 * keys must match the variable names in each function's input query.
 */

/** Default customer tag for gift recipients. Staff or Shopify Flow applies it. */
export const rewardedTag = "Rewards gift"

/**
 * The most tiers Rewards has. The checkout rule reads each tier's cart attribute by name, and an input query names
 * them one by one.
 */
export const maxTiers = 10

/**
 * The most tags the customer rules name together: both gift functions pass them to `hasTags` in one input variable,
 * and Shopify passes at most 100 items in a list input variable.
 */
export const maxRuleTags = 100

/** Who gets a reward: customers with any of the tags, or with none of them. A guest has no tags. */
export type CustomerMatch = "any" | "none"

/** A customer rule as checkout reads it. */
export type TagRule = { match: CustomerMatch; tags: string[] }

/** Whether a customer qualifies: everyone does without a rule. */
export function qualifies(match: CustomerMatch | null, hasAnyTag: boolean) {
  if (match === null) {
    return true
  }
  return match === "any" ? hasAnyTag : !hasAnyTag
}

/** An amount in whole cents of the cart's currency: a store amount converted at checkout's rate, or a cart amount. */
export const toCents = (amount: number | string, rate = 1) => Math.round(Number(amount) * rate * 100)

/** What counts toward tiers: every line, every line but those in the collections, or only those in them. */
export type Counting = "all" | "except" | "only"

/** A tier as checkout needs it. */
export type CheckoutTier = {
  id: string
  /** The tier's amount in the store's currency, converted for a cart in a currency without an amount of its own. */
  minimum: number
  /** The tier's own amounts in other currencies, by currency code, compared without converting. */
  amounts: Record<string, number>
  /** The tier's own customer rule, on top of the gifts' rule, or null. */
  customers: TagRule | null
  /** Its product gifts on offer now: none while it's outside its own dates. */
  products: { id: string; variantId: string }[]
}

/** What both gift functions read beyond their tiers. */
export type GiftCheckoutRules = {
  /** The gifts' customer rule: its match, or null for everyone, and its tags. */
  match: CustomerMatch | null
  customerTags: string[]
  /** The configured recipient tag when the exclusion is enabled, or none. */
  limitTags: string[]
  /** Every tag the rules name, for the customer's `hasTags`. An input query variable. */
  tags: string[]
  counting: Counting
  /** The collections `counting` names, for each line's `inAnyCollection`. An input query variable. */
  collectionIds: string[]
}

/** The Rewards discount's settings. */
export type RewardsDiscountConfig = GiftCheckoutRules & { tiers: CheckoutTier[] }

/** A tier as the checkout rule needs it, with the custom gifts on offer and the cart attribute that holds one. */
export type ValidationTier = CheckoutTier & {
  inactiveCustom?: string[]
  inactive?: CheckoutTier["products"]
  customGifts: string[]
  attribute: string
}

/** The cart attribute variables the checkout rule's input query names, one per tier: `attribute1` to `attribute10`. */
export type AttributeVariables = { [key: `attribute${number}`]: string | null }

/** The checkout rule's settings. */
export type RewardsValidationConfig = AttributeVariables &
  GiftCheckoutRules & {
    tiers: ValidationTier[]
    /** When gifts start and end, in the store's time zone, as checkout's local time compares them. Input variables. */
    startsAt: string
    endsAt: string
  }

/** Free shipping's customer rule: the rate's name, which checkout shows, and who it's for. */
export type RewardsDeliveryConfig = { rateName: string; match: CustomerMatch; customerTags: string[] }

/** The bounds the checkout rule uses for gifts without dates. */
export const noStart = "2000-01-01T00:00:00"
export const noEnd = "2999-12-31T23:59:59"

/** The attribute variable for the tier at this index. */
export const attributeVariable = (index: number) => `attribute${index + 1}` as const

/** The customer's tags as `hasTags` answers: each tag asked about, and whether the customer has it. */
export type TagAnswers = readonly { tag: string; hasTag: boolean }[]

const hasAny = (answers: TagAnswers, tags: readonly string[]) =>
  answers.some(({ tag, hasTag }) => hasTag && tags.includes(tag))

/** Whether the customer gets gifts at all: the gifts' customer rule, and one gift order per customer. */
export const giftsFor = (rules: GiftCheckoutRules, answers: TagAnswers) =>
  qualifies(rules.match, hasAny(answers, rules.customerTags)) && !hasAny(answers, rules.limitTags)

/** Whether a tier's own customer rule lets the customer have it. */
export const tierFor = (tier: CheckoutTier, answers: TagAnswers) =>
  tier.customers === null || qualifies(tier.customers.match, hasAny(answers, tier.customers.tags))

/** A line's product as the gift functions read it, or null for a line that isn't a product variant. */
export type LineProduct = { isGiftCard: boolean; inCollections: boolean } | null

/**
 * Whether a line counts toward tiers. Gifts ship with the order, so a gift card never counts; otherwise the counting
 * rule decides by whether its product is in any of the collections.
 */
export const countsTowardTiers = (counting: Counting, product: LineProduct) =>
  !product?.isGiftCard && (counting === "all" || (counting === "only") === (product?.inCollections ?? false))

/**
 * A tier's amount in cents of the cart's currency: its own amount for that currency, or its amount in the store's
 * currency converted at checkout's rate.
 */
export const tierCents = (tier: CheckoutTier, currency: string, rate: number) =>
  Object.hasOwn(tier.amounts, currency) ? toCents(tier.amounts[currency]) : toCents(tier.minimum, rate)

const isMatch = (value: unknown): value is CustomerMatch => value === "any" || value === "none"

const isTagRule = (value: unknown): value is TagRule | null =>
  value === null || (isObject(value) && isMatch(value.match) && isStringList(value.tags))

const isAmounts = (value: unknown): value is Record<string, number> =>
  isObject(value) && Object.values(value).every((amount) => typeof amount === "number" && amount > 0)

const isCheckoutTier = (value: unknown): value is CheckoutTier =>
  isObject(value) &&
  typeof value.id === "string" &&
  typeof value.minimum === "number" &&
  value.minimum > 0 &&
  isAmounts(value.amounts) &&
  isTagRule(value.customers) &&
  Array.isArray(value.products) &&
  value.products.every(
    (product) => isObject(product) && typeof product.id === "string" && typeof product.variantId === "string"
  )

const isValidationTier = (value: unknown): value is ValidationTier =>
  isCheckoutTier(value) &&
  (Reflect.get(value, "inactive") === undefined ||
    isCheckoutTier({ ...value, products: Reflect.get(value, "inactive") })) &&
  (Reflect.get(value, "inactiveCustom") === undefined || isStringList(Reflect.get(value, "inactiveCustom"))) &&
  isStringList(Reflect.get(value, "customGifts")) &&
  typeof Reflect.get(value, "attribute") === "string"

/** The rules both gift functions read, or null when they're missing or invalid. */
function parseRules(value: Record<string, unknown>): GiftCheckoutRules | null {
  const { match, customerTags, limitTags, tags, counting, collectionIds } = value
  if (
    !(match === null || isMatch(match)) ||
    !isStringList(customerTags) ||
    !isStringList(limitTags) ||
    !isStringList(tags) ||
    !(counting === "all" || counting === "except" || counting === "only") ||
    !isStringList(collectionIds)
  ) {
    return null
  }
  return { match, customerTags, limitTags, tags, counting, collectionIds }
}

/** The Rewards discount's settings, or null when they're missing or invalid, so it gives nothing. */
export function parseDiscountConfig(value: unknown): RewardsDiscountConfig | null {
  if (!isObject(value) || !Array.isArray(value.tiers) || !value.tiers.every(isCheckoutTier)) {
    return null
  }
  const rules = parseRules(value)
  return rules && { ...rules, tiers: value.tiers }
}

/** The checkout rule's settings, or null when they're missing or invalid, so it stops nothing. */
export function parseValidationConfig(
  value: unknown
): (GiftCheckoutRules & Pick<RewardsValidationConfig, "tiers">) | null {
  if (!isObject(value) || !Array.isArray(value.tiers) || !value.tiers.every(isValidationTier)) {
    return null
  }
  const rules = parseRules(value)
  return rules && { ...rules, tiers: value.tiers }
}

/** A marker alone grants nothing. Match the exact choice and merchandise against app-owned configuration. */
export function productTier(tiers: CheckoutTier[], marker: string | null | undefined, variant: string | null) {
  if (!marker || !variant) {
    return null
  }
  return (
    tiers.find((tier) =>
      tier.products.some((product) => product.variantId === variant && marker === `${tier.id}:${product.id}`)
    )?.id ?? null
  )
}

export function bundleGift(settings: unknown, marker: string | null | undefined, variant: string) {
  if (
    !marker ||
    !isObject(settings) ||
    !isObject(settings.gifts) ||
    settings.gifts.on !== true ||
    !Array.isArray(settings.gifts.tiers)
  ) {
    return false
  }
  return settings.gifts.tiers.some(
    (tier: unknown) =>
      isObject(tier) &&
      Array.isArray(tier.gifts) &&
      tier.gifts.some(
        (gift: unknown) =>
          isObject(gift) &&
          gift.type === "product" &&
          gift.on === true &&
          gift.variantId === variant &&
          marker === `${tier.id}:${gift.id}`
      )
  )
}
