import {
  expressionPattern,
  invalidExpression,
  needsProduct,
  pathsIn,
  readOptions,
  type SignalOptions,
  supportedPath,
  variableName
} from "./trustBindings"
import { isRecord, isStringList } from "./valueGuards"
/**
 * Trust signals: the store's promises, such as free shipping or free returns, kept in one list that every storefront
 * surface reads. The list lives in the app-owned shop metafield below, which `shopify.app.toml` declares with
 * storefront access, so the app's theme blocks, its Thank you page block and compatible themes read the same JSON.
 * See docs/trust-signals.md.
 */

export const trustSignalsMetafield = { namespace: "$app", key: "trust_signals" } as const

/**
 * The shape's version. Adding an optional field keeps it; renaming or removing a field, or changing what one means,
 * would bump it, and readers skip a version they don't know.
 */
export const trustSignalsVersion = 1

/** Where a signal shows. `thank_you` is the Thank you and Order status pages, through the checkout block. */
export const trustSignalPlaces = ["product", "collection", "cart", "home", "thank_you"] as const
export type TrustSignalPlace = (typeof trustSignalPlaces)[number]

/**
 * The store values a sentence or detail can insert, written `{free_shipping_minimum}`. Each comes from another part of
 * the store: the free shipping minimum from Rewards, the return window from Structured data, and the support email and
 * phone from the store details in Shopify's settings. A signal that uses a value its shopper doesn't have, because it
 * isn't set or doesn't apply to them, is hidden.
 */
export const trustSignalValues = ["free_shipping_minimum", "return_days", "support_email", "support_phone"] as const
export type TrustSignalValue = (typeof trustSignalValues)[number]

/**
 * The store values the Thank you page can fill in. Checkout gives an extension neither the store's currency, which the
 * free shipping minimum needs, nor its contact email and phone.
 */
export const checkoutTrustSignalValues: readonly TrustSignalValue[] = ["return_days"]

/** The Lucide icons a signal can use. The theme blocks carry an SVG for each. */
export const trustSignalIcons = [
  "truck",
  "package-check",
  "rotate-ccw",
  "shield-check",
  "lock",
  "badge-check",
  "star",
  "gift",
  "clock-3",
  "calendar-check",
  "messages-square",
  "phone",
  "mail",
  "users",
  "map-pin",
  "store",
  "award",
  "heart-handshake",
  "credit-card",
  "leaf",
  "recycle",
  "globe",
  "ruler"
] as const
export type TrustSignalIcon = (typeof trustSignalIcons)[number]

/**
 * A signal's text in another language. An empty field shows the default language's. `sourceText` and `sourceDetail`
 * are the default language's sentence and detail when it was translated: once either changes, the translation is out
 * of date and shoppers see the default language until staff update it, so a promise is never out of date in one
 * language only.
 */
export type TrustSignalTranslation = { text: string; detail: string; sourceText: string; sourceDetail: string }

export type TrustSignal = SignalOptions & {
  /** The app's own ID, which stays the same through edits. */
  id: string
  /** Off keeps a signal in the list without showing it anywhere. */
  enabled: boolean
  icon: TrustSignalIcon | null
  /** The sentence, such as "Free US shipping over {free_shipping_minimum}". */
  text: string
  /** A second line, or "" for none. */
  detail: string
  /** A page on the store starting with `/`, a web address starting with `https://`, or "" for none. */
  link: string
  places: TrustSignalPlace[]
  /** ISO 3166-1 alpha-2 codes of the shopper countries that see it, or empty for every shopper. */
  countries: string[]
  /** UTC times it starts and stops showing, or null for no limit. */
  startsAt: string | null
  endsAt: string | null
  /** By locale ISO code, as Liquid's `request.locale.iso_code` gives it, such as `fr` or `pt-BR`. */
  translations: Record<string, TrustSignalTranslation>
}

export type TrustSignals = { version: typeof trustSignalsVersion; signals: TrustSignal[] }

export const maxSignals = 30
export const maxTextLength = 120
export const maxDetailLength = 160

export const isTrustSignalPlace = (value: unknown): value is TrustSignalPlace =>
  trustSignalPlaces.some((place) => place === value)

export const isTrustSignalIcon = (value: unknown): value is TrustSignalIcon =>
  trustSignalIcons.some((icon) => icon === value)

export const isTrustSignalValue = (value: unknown): value is TrustSignalValue =>
  trustSignalValues.some((name) => name === value)

const isCountryCode = (value: string) => /^[A-Z]{2}$/.test(value)

const isTime = (value: unknown): value is string | null =>
  value === null || (typeof value === "string" && !Number.isNaN(Date.parse(value)))

const isTranslation = (value: unknown): value is TrustSignalTranslation =>
  isRecord(value) &&
  typeof value.text === "string" &&
  typeof value.detail === "string" &&
  typeof value.sourceText === "string" &&
  typeof value.sourceDetail === "string"

function parseTranslations(value: unknown): Record<string, TrustSignalTranslation> | undefined {
  if (!isRecord(value)) {
    return undefined
  }
  const translations: Record<string, TrustSignalTranslation> = {}
  for (const [locale, translation] of Object.entries(value)) {
    if (!isTranslation(translation)) {
      return undefined
    }
    const { text, detail, sourceText, sourceDetail } = translation
    translations[locale] = { text, detail, sourceText, sourceDetail }
  }
  return translations
}

function parseSignal(value: unknown): TrustSignal | undefined {
  if (!isRecord(value)) {
    return undefined
  }
  const { id, enabled, icon, text, detail, link, places, countries, startsAt, endsAt } = value
  const options = readOptions(value)
  const translations = parseTranslations(value.translations)
  if (
    typeof id !== "string" ||
    typeof enabled !== "boolean" ||
    !(icon === null || isTrustSignalIcon(icon)) ||
    typeof text !== "string" ||
    typeof detail !== "string" ||
    typeof link !== "string" ||
    !isStringList(places) ||
    !isStringList(countries) ||
    !countries.every(isCountryCode) ||
    !isTime(startsAt) ||
    !isTime(endsAt) ||
    !translations ||
    !options
  ) {
    return undefined
  }
  // A place this code doesn't know is left out, so the signal still shows in the others and a save keeps it.
  return {
    ...options,
    id,
    enabled,
    icon,
    text,
    detail,
    link,
    places: places.filter(isTrustSignalPlace),
    countries,
    startsAt,
    endsAt,
    translations
  }
}

/**
 * Reads the stored list. A missing list is empty. A version this code doesn't know gives undefined, so the admin
 * never overwrites a newer list. A signal that isn't valid is left out, so one bad entry can't hide the rest.
 */
export function parseTrustSignals(value: unknown): TrustSignal[] | undefined {
  if (value === null || value === undefined) {
    return []
  }
  if (!isRecord(value) || value.version !== trustSignalsVersion || !Array.isArray(value.signals)) {
    return undefined
  }
  return value.signals.flatMap((signal) => {
    const parsed = parseSignal(signal)
    return parsed ? [parsed] : []
  })
}

export const toStoredTrustSignals = (signals: readonly TrustSignal[]): TrustSignals => ({
  version: trustSignalsVersion,
  signals: [...signals]
})

const valuePattern = expressionPattern

/** The value names a sentence or detail uses, in order, including ones that aren't store values. */
export const valueNames = (text: string): string[] =>
  [...text.matchAll(valuePattern)].map((match) => (match[1] ? variableName(match[1]) : match[2]))

/** A store value as a shopper sees it, such as "$375" or "30". Missing when it isn't set or doesn't apply to them. */
export type StoreValues = Partial<Record<TrustSignalValue, string>> & Record<string, string | undefined>

/**
 * The text with its store values filled in, or undefined when it uses one the shopper doesn't have. Braces that don't
 * name a store value stay as they are, as in the theme blocks; saving doesn't allow them.
 */
export function fillValues(text: string, values: StoreValues): string | undefined {
  let missing = false
  const filled = text.replace(valuePattern, (match, path: string | undefined, token: string) => {
    const name = path ? variableName(path) : token
    if (path ? !supportedPath(path) : !isTrustSignalValue(name)) {
      return match
    }
    const value = Object.hasOwn(values, name) ? values[name] : undefined
    if (value === undefined || value.trim() === "") {
      missing = true
      return ""
    }
    return value
  })
  return missing ? undefined : filled
}

/** Whether a language's translation is missing, current, or out of date because the default language's text changed. */
export function translationState(signal: TrustSignal, locale: string): "missing" | "current" | "outdated" {
  const translation = signal.translations[locale]
  if (translation === undefined || (translation.text === "" && translation.detail === "")) {
    return "missing"
  }
  return translation.sourceText === signal.text && translation.sourceDetail === signal.detail ? "current" : "outdated"
}

/** What a shopper sees of one signal. */
export type ShownSignal = { id: string; icon: TrustSignalIcon | null; text: string; detail: string; link: string }

export type Shopper = {
  /** Their country's ISO code, as Liquid's `localization.country.iso_code` gives it. */
  country: string
  /** Their language's ISO code, as Liquid's `request.locale.iso_code` gives it. */
  locale: string
  now: Date
  values: StoreValues
}

/** Whether a signal runs at a time: from `startsAt` until `endsAt`. */
export const runsAt = (signal: Pick<TrustSignal, "startsAt" | "endsAt">, now: Date) =>
  (signal.startsAt === null || Date.parse(signal.startsAt) <= now.getTime()) &&
  (signal.endsAt === null || now.getTime() < Date.parse(signal.endsAt))

/**
 * The signals a place shows a shopper, in the list's order, by the same rules as the theme blocks' Liquid: on, set to
 * the place, for the shopper's country, running now, in their language where a current translation has it, and with
 * every value they use.
 */
export function signalsFor(signals: readonly TrustSignal[], place: TrustSignalPlace, shopper: Shopper): ShownSignal[] {
  return signals.flatMap((signal) => {
    if (
      !signal.enabled ||
      !signal.places.includes(place) ||
      (signal.countries.length > 0 && !signal.countries.includes(shopper.country)) ||
      !runsAt(signal, shopper.now)
    ) {
      return []
    }
    const language = shopper.locale.toLowerCase().replaceAll("_", "-")
    const locales = Object.keys(signal.translations)
    const match = [language, language.split("-")[0]]
      .map((key) => locales.find((locale) => locale.toLowerCase() === key))
      .find((locale) => locale && translationState(signal, locale) === "current")
    const translation = match ? signal.translations[match] : undefined
    const text = fillValues(translation?.text || signal.text, shopper.values)
    const detail = fillValues(translation?.detail || signal.detail, shopper.values)
    if (text === undefined || (detail === undefined && !signal.hideMissingDetail)) {
      return []
    }
    return [{ id: signal.id, icon: signal.icon, text, detail: detail ?? "", link: signal.link }]
  })
}

/** Why a draft signal can't be saved, one problem per field at most. */
export type SignalProblem =
  | { field: "text"; problem: "missing" | "tooLong" }
  | { field: "text" | "detail"; problem: "unknownValue"; name: string }
  | { field: "detail"; problem: "tooLong" }
  | { field: "link"; problem: "notALink" }
  | { field: "places"; problem: "missing" | "unsupported" }
  | { field: "countries"; problem: "missing" }
  | { field: "endsAt"; problem: "beforeStart" }

/**
 * A link as staff meant it: a bare path such as `policies/refund-policy` becomes `/policies/refund-policy`, and a web
 * address typed without its scheme, such as `example.com/pages/faq`, gets `https://`, as does one starting `http://`.
 */
export function normalizeSignalLink(link: string): string {
  const trimmed = link.trim()
  if (trimmed === "" || trimmed.startsWith("/") || trimmed.startsWith("https://")) {
    return trimmed
  }
  if (trimmed.startsWith("http://")) {
    return `https://${trimmed.slice("http://".length)}`
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return trimmed
  }
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(trimmed) ? `https://${trimmed}` : `/${trimmed}`
}

/** Whether a link is a page on the store or a secure web address with a host, with no spaces. */
export function isSignalLink(link: string): boolean {
  if (link.length > 2048 || /[\s\\]/.test(link) || [...link].some((c) => c.charCodeAt(0) < 32)) {
    return false
  }
  if (link.startsWith("/")) {
    return !link.startsWith("//")
  }
  if (!link.startsWith("https://")) {
    return false
  }
  try {
    const url = new URL(link)
    return !url.username && !url.password && url.hostname.includes(".") && !link.startsWith("https:///")
  } catch {
    return false
  }
}

const unknownValue = (text: string) => invalidExpression(text, isTrustSignalValue)

/**
 * Checks a signal before it's saved. `someCountries` is whether the merchant chose "Shoppers in some countries",
 * which then needs at least one country.
 */
export function signalProblems(signal: TrustSignal, someCountries: boolean): SignalProblem[] {
  const problems: SignalProblem[] = []
  const text = signal.text.trim()
  const textUnknown = unknownValue(text)
  if (text === "") {
    problems.push({ field: "text", problem: "missing" })
  } else if (text.length > maxTextLength) {
    problems.push({ field: "text", problem: "tooLong" })
  } else if (textUnknown !== undefined) {
    problems.push({ field: "text", problem: "unknownValue", name: textUnknown })
  }
  const detailUnknown = unknownValue(signal.detail)
  if (signal.detail.trim().length > maxDetailLength) {
    problems.push({ field: "detail", problem: "tooLong" })
  } else if (detailUnknown !== undefined) {
    problems.push({ field: "detail", problem: "unknownValue", name: detailUnknown })
  }
  const link = normalizeSignalLink(signal.link)
  if ((link !== "" && !isSignalLink(link)) || (signal.kind === "local-delivery" && !link)) {
    problems.push({ field: "link", problem: "notALink" })
  }
  if (
    (needsProduct(signal) && signal.places.some((place) => place !== "product")) ||
    (signal.places.includes("thank_you") &&
      (signal.kind === "payment-methods" ||
        pathsIn(signal.text + " " + signal.detail).some((path) => path !== "mk.return_days")))
  ) {
    problems.push({ field: "places", problem: "unsupported" })
  } else if (signal.places.length === 0) {
    problems.push({ field: "places", problem: "missing" })
  }
  if (someCountries && signal.countries.length === 0) {
    problems.push({ field: "countries", problem: "missing" })
  }
  if (signal.startsAt !== null && signal.endsAt !== null && Date.parse(signal.endsAt) <= Date.parse(signal.startsAt)) {
    problems.push({ field: "endsAt", problem: "beforeStart" })
  }
  return problems
}

/** Why a translation can't be saved: it drops or changes a store value the default language's text uses. */
export type TranslationProblem = { field: "text" | "detail"; name: string }

/**
 * Checks a translation against the default language's text: each filled-in field must use the same store values, so
 * `{free_shipping_minimum}` can't be mistyped in one language. An empty field shows the default language's, so it passes.
 */
export function translationProblems(signal: TrustSignal, translation: TrustSignalTranslation): TranslationProblem[] {
  return (["text", "detail"] as const).flatMap((field) => {
    if (translation[field].trim() === "") {
      return []
    }
    const expected = valueNames(signal[field])
    const used = valueNames(translation[field])
    const name =
      expected.find((value) => !used.includes(value)) ??
      unknownValue(translation[field]) ??
      used.find((value) => !expected.includes(value))
    return name === undefined ? [] : [{ field, name }]
  })
}
