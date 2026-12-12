// The store values as the Trust signals page shows them: summaries for the Store values card, and the values a
// sentence shows in the editor and the preview. See docs/trust-signals-page.md#store-values.
import { type StoreValues, trustSignalValues } from "../../../shared/trustSignals"
import { storeValuesFor } from "../../../shared/trustSignalValues"
import type { TrustSignalsData } from "./trustSignalsApi"

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string")

/** A country's name in the admin user's language. An empty code is every country the store doesn't list. */
export function countryName(code: string, locale: string, otherCountries: string) {
  if (code === "" || code === "*") {
    return otherCountries
  }
  return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code
}

/** Names joined as a sentence would: United States, Canada and Mexico. */
export const joinNames = (names: readonly string[], locale: string) =>
  new Intl.ListFormat(locale, { type: "conjunction" }).format(names)

/** The free shipping minimums by zone, from Rewards' storefront copy, or undefined when free shipping is off. */
export function freeShippingZones(rewards: unknown): { minimum: number; countries: string[] }[] | undefined {
  const freeShipping = isRecord(rewards) ? rewards.freeShipping : undefined
  if (!isRecord(freeShipping) || !Array.isArray(freeShipping.minimums)) {
    return undefined
  }
  const zones = freeShipping.minimums.filter(
    (zone): zone is { minimum: number; countries: string[] } =>
      isRecord(zone) && typeof zone.minimum === "number" && isStringList(zone.countries)
  )
  return zones.length > 0 ? zones : undefined
}

/** The return window from the store facts: its days and the countries it covers, or undefined when it isn't a number of days. */
export function returnWindow(facts: unknown): { days: number; countries: string[] } | undefined {
  const returns = isRecord(facts) && facts.version === 1 ? facts.returns : undefined
  if (!isRecord(returns) || returns.window !== "days" || typeof returns.days !== "number") {
    return undefined
  }
  return {
    days: returns.days,
    countries: isStringList(returns.countries) ? returns.countries : []
  }
}

/** What a shopper in a country sees for each store value, as the theme blocks fill them in. */
export const valuesIn = (data: TrustSignalsData, country: string, locale: string, now: Date): StoreValues =>
  storeValuesFor({
    rewards: data.rewards,
    facts: data.facts,
    shopEmail: data.shopEmail,
    shopPhone: data.shopPhone,
    shopper: { country, tags: [], now },
    currency: data.currency,
    shopCurrency: data.currency,
    locale
  })

/**
 * Each value as some shopper sees it, starting with a shopper in `country`, so the editor can show a sentence filled
 * in even when that country doesn't get a value.
 */
export function sampleValues(data: TrustSignalsData, country: string, locale: string, now: Date): StoreValues {
  const sample: StoreValues = {}
  for (const each of [country, ...data.countries, ""]) {
    const values = valuesIn(data, each, locale, now)
    for (const name of trustSignalValues) {
      const value = values[name]
      if (sample[name] === undefined && value !== undefined) {
        sample[name] = value
      }
    }
  }
  return sample
}
