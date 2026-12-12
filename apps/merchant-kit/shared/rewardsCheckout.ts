/**
 * What checkout reads for Rewards: the settings each of its three functions keeps in its `$app`
 * `rewards-configuration` metafield, and the rules they share. The Rewards page writes them from the Rewards settings
 * on each save. See docs/rewards.md.
 *
 * The functions read their tags and the custom gifts' cart attributes as input query variables, so those keys must
 * match the variable names in each function's input query.
 */

export const rewardsConfigurationKey = "rewards-configuration"

/** The line property that marks a product gift's cart line, set to its tier's ID. */
export const rewardProperty = "_reward"

/** The tag a customer gets with their first gift order, when gifts are limited to one order per customer. */
export const rewardedTag = "Rewards gift"

/**
 * The most tiers Rewards has. The checkout rule reads each tier's cart attribute by name, and an input query names
 * them one by one.
 */
export const maxTiers = 10

/** Who gets a reward: customers with any of the tags, or with none of them. A guest has no tags. */
export type CustomerMatch = "any" | "none"

/** Whether a customer qualifies: everyone does without a rule. */
export function qualifies(match: CustomerMatch | null, hasAnyTag: boolean) {
  if (match === null) {
    return true
  }
  return match === "any" ? hasAnyTag : !hasAnyTag
}

/** An amount in whole cents of the cart's currency: a store amount converted at checkout's rate, or a cart amount. */
export const toCents = (amount: number | string, rate = 1) => Math.round(Number(amount) * rate * 100)

/** A tier as checkout needs it: its ID, its amount in the store's currency, and the product gifts that are on. */
export type CheckoutTier = { id: string; minimum: number; variantIds: string[] }

/** The Rewards discount's settings. */
export type RewardsDiscountConfig = {
  tiers: CheckoutTier[]
  match: CustomerMatch | null
  /** The customer rule's tags, or none. An input query variable. */
  customerTags: string[]
  /** `Rewards gift` when gifts are limited to one order per customer, or none. An input query variable. */
  limitTags: string[]
}

/** A tier as the checkout rule needs it, with the custom gifts that are on and the cart attribute that holds one. */
export type ValidationTier = CheckoutTier & { customGifts: string[]; attribute: string }

/** The cart attribute variables the checkout rule's input query names, one per tier: `attribute1` to `attribute10`. */
export type AttributeVariables = { [key: `attribute${number}`]: string | null }

/** The checkout rule's settings. */
export type RewardsValidationConfig = AttributeVariables & {
  tiers: ValidationTier[]
  match: CustomerMatch | null
  customerTags: string[]
  limitTags: string[]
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

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string")

const isMatch = (value: unknown): value is CustomerMatch => value === "any" || value === "none"

const isCheckoutTier = (value: unknown): value is CheckoutTier =>
  isRecord(value) &&
  typeof value.id === "string" &&
  typeof value.minimum === "number" &&
  value.minimum > 0 &&
  isStringList(value.variantIds)

const isValidationTier = (value: unknown): value is ValidationTier =>
  isRecord(value) &&
  typeof value.id === "string" &&
  typeof value.minimum === "number" &&
  value.minimum > 0 &&
  isStringList(value.variantIds) &&
  isStringList(value.customGifts) &&
  typeof value.attribute === "string"

/** The Rewards discount's settings, or null when they're missing or invalid, so it gives nothing. */
export function parseDiscountConfig(value: unknown): RewardsDiscountConfig | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.tiers) ||
    !value.tiers.every(isCheckoutTier) ||
    !(value.match === null || isMatch(value.match)) ||
    !isStringList(value.customerTags) ||
    !isStringList(value.limitTags)
  ) {
    return null
  }
  return { tiers: value.tiers, match: value.match, customerTags: value.customerTags, limitTags: value.limitTags }
}

/** The checkout rule's settings, or null when they're missing or invalid, so it stops nothing. */
export function parseValidationConfig(value: unknown): Pick<RewardsValidationConfig, "tiers" | "match"> | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.tiers) ||
    !value.tiers.every(isValidationTier) ||
    !(value.match === null || isMatch(value.match))
  ) {
    return null
  }
  return { tiers: value.tiers, match: value.match }
}

/** Free shipping's customer rule, or null when it's missing or invalid, so it hides nothing. */
export function parseDeliveryConfig(value: unknown): Pick<RewardsDeliveryConfig, "rateName" | "match"> | null {
  if (!isRecord(value) || typeof value.rateName !== "string" || value.rateName === "" || !isMatch(value.match)) {
    return null
  }
  return { rateName: value.rateName, match: value.match }
}
