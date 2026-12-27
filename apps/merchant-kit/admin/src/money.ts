import type { JSX } from "preact"

export type MoneyCurrency = Exclude<NonNullable<JSX.IntrinsicElements["s-money-field"]["currencyCode"]>, "auto">
const knownCurrencies = new Set<string>(Intl.supportedValuesOf("currency"))
export const isMoneyCurrency = (currency: string): currency is MoneyCurrency => knownCurrencies.has(currency)
