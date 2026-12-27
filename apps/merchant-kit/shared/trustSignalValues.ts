import type { StoreValues } from "./trustSignals"
import { isRecord, isStringList } from "./valueGuards"

/**
 * The store values trust signals insert, by the same rules as the theme blocks' Liquid: the free shipping minimum from
 * Rewards' `storefront-rewards`, the return window from Store facts' `store_facts`, both app-owned shop metafields, and
 * the support email and phone from the store details in Shopify's settings. See docs/trust-signals.md#store-values.
 */

export const storeFactsMetafield = { namespace: "$app", key: "store_facts" } as const

/** The shopper a value is for. A guest has no tags. */
export type ValueShopper = { country: string; tags: readonly string[]; now: Date }

const runs = (copy: Record<string, unknown>, now: Date) => {
  const { startsAt, endsAt } = copy
  const started = typeof startsAt !== "string" || Date.parse(startsAt) <= now.getTime()
  const notEnded = typeof endsAt !== "string" || now.getTime() < Date.parse(endsAt)
  return started && notEnded
}

/** Rewards' customer rule: null for everyone, or customers with any or none of some tags. */
function customersMatch(rule: unknown, tags: readonly string[]): boolean {
  if (rule === null || rule === undefined) {
    return true
  }
  if (
    !isRecord(rule) ||
    !isStringList(rule.tags) ||
    rule.tags.length > 50 ||
    (rule.match !== "any" && rule.match !== "none")
  ) {
    return false
  }
  const ruleTags = rule.tags
  const tagged = ruleTags.some((tag) => tags.includes(tag))
  return rule.match === "none" ? !tagged : tagged
}

/**
 * The free shipping minimum in the store's currency for a shopper, from Rewards' storefront copy: the minimum whose
 * zone lists their country, else a Rest of world zone's (`*`). Undefined while free shipping is off, outside its dates,
 * for customers its rule leaves out, or when no zone reaches the shopper.
 */
export function freeShippingMinimum(rewards: unknown, shopper: ValueShopper): number | undefined {
  const freeShipping = isRecord(rewards) ? rewards.freeShipping : undefined
  if (
    !isRecord(freeShipping) ||
    !runs(freeShipping, shopper.now) ||
    !customersMatch(freeShipping.customers, shopper.tags) ||
    !shopper.country ||
    restrictedShipping(freeShipping) ||
    !Array.isArray(freeShipping.minimums) ||
    freeShipping.minimums.length > 50
  ) {
    return undefined
  }
  const zones = freeShipping.minimums.filter(isRecord)
  const forCountry = (code: string) =>
    zones.filter((zone) => isStringList(zone.countries) && zone.countries.includes(code))
  const exact = forCountry(shopper.country)
  const matching = exact.length ? exact : forCountry("*")
  const zone = matching[0]
  if (
    matching.length !== 1 ||
    restrictedShipping(zone) ||
    typeof zone.minimum !== "number" ||
    !Number.isFinite(zone.minimum) ||
    zone.minimum < 0
  ) {
    return undefined
  }
  return zone.minimum
}

/** A country alone cannot establish eligibility for a restricted rate. */
export function restrictedShipping(zone: Record<string, unknown>) {
  return (
    !!zone.withheld ||
    !!zone.restricted ||
    !!zone.profileId ||
    [zone.methods, zone.provinces, zone.regions].some((list) => (Array.isArray(list) ? list.length > 0 : !!list))
  )
}

/**
 * The return window in days for a shopper, from Store facts' version 1. Undefined unless returns run for a set number
 * of days in their country.
 */
export function returnDays(facts: unknown, country: string): number | undefined {
  const returns = isRecord(facts) && facts.version === 1 ? facts.returns : undefined
  if (!isRecord(returns) || returns.window !== "days" || typeof returns.days !== "number") {
    return undefined
  }
  return isStringList(returns.countries) && returns.countries.includes(country) ? returns.days : undefined
}

/** An amount in a currency as the theme blocks print it, without trailing zeros: $375, or $12.50. */
export const formatAmount = (amount: number, currency: string, locale: string) =>
  new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2
  }).format(amount)

export type ValueSources = {
  rewards: unknown
  facts: unknown
  /** The store's email and phone from its store details, as Liquid's `shop.email` and `shop.phone` give them. */
  shopEmail: string
  shopPhone: string
  shopper: ValueShopper
  /** The shopper's currency, and the store's. Amounts are in the store's, which Liquid can't convert. */
  currency: string
  shopCurrency: string
  locale: string
}

/**
 * Every store value a shopper has. The free shipping minimum is missing for a shopper paying in another currency, so a
 * signal never shows an amount in the wrong one.
 */
export function storeValuesFor(sources: ValueSources): StoreValues {
  const { rewards, facts, shopEmail, shopPhone, shopper, currency, shopCurrency, locale } = sources
  const minimum = currency && currency === shopCurrency ? freeShippingMinimum(rewards, shopper) : undefined
  const days = returnDays(facts, shopper.country)
  return {
    ...(minimum !== undefined ? { free_shipping_minimum: formatAmount(minimum, shopCurrency, locale) } : {}),
    ...(days !== undefined ? { return_days: String(days) } : {}),
    ...(shopEmail.trim() !== "" ? { support_email: shopEmail.trim() } : {}),
    ...(shopPhone.trim() !== "" ? { support_phone: shopPhone.trim() } : {})
  }
}
