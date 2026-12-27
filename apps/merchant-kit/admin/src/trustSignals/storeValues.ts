import type { Translate } from "../../../shared/translate"
import { type TrustSignal, type StoreValues, trustSignalValues } from "../../../shared/trustSignals"
import { freeShippingMinimum, storeValuesFor } from "../../../shared/trustSignalValues"
import { isRecord, isStringList } from "../../../shared/valueGuards"
import type { I18n } from "../adminApi"
// The store values as the Trust signals page shows them: summaries for the Store values card, and the values a
// sentence shows in the editor and the preview. See docs/trust-signals-page.md#store-values.
import type { TrustSignalsData } from "./trustSignalsApi"

/** A country's name in the admin user's language. An empty code is every country the store doesn't list. */
export const countryName = (i18n: I18n, code: string, otherCountries: string) =>
  code === "" || code === "*" ? otherCountries : i18n.formatCountry(code)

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
    if (trustSignalValues.every((key) => sample[key] !== undefined)) {
      break
    }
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

/** A day count alone never establishes that postage or a label is free. */
export function returnCostNote(signal: Pick<TrustSignal, "text" | "detail">, facts: unknown, t: Translate) {
  const returns = isRecord(facts) && facts.version === 1 ? facts.returns : undefined
  if (!isRecord(returns) || !usesReturns(signal)) {
    return undefined
  }
  let cost = returns.fee === "customer" ? t("edit.customer") : ""
  if (returns.fee === "flat") {
    cost = t("edit.flat")
  }
  const label = returns.label === "customer" ? t("edit.label") : ""
  return (
    [cost, label, cost && returns.defectsFree === true ? t("edit.defects") : ""].filter(Boolean).join(" ") || undefined
  )
}

const usesReturns = (signal: Pick<TrustSignal, "text" | "detail">) =>
  [signal.text, signal.detail].some((line) => line.includes("{return_days}") || /\breturns?\b/i.test(line))
export function reviewReturns(signal: TrustSignal, facts: unknown, t: Translate) {
  if (!signal.enabled || !returnCostNote(signal, facts, t)) {
    return false
  }
  const text = signal.text + " " + signal.detail
  return /\b(free|prepaid|no cost)\b/i.test(text)
}

/** Name just the market used for the sample price. Another zone can have a different minimum. */
export function shippingExample(data: TrustSignalsData, now: Date) {
  return [...(data.countries.includes(data.shopCountry) ? [data.shopCountry] : []), ...data.countries].find(
    (code) => freeShippingMinimum(data.rewards, { country: code, tags: [], now }) !== undefined
  )
}
