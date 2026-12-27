import {
  checkoutTrustSignalValues,
  runsAt,
  type TrustSignal,
  type TrustSignalIcon,
  type TrustSignalValue,
  trustSignalValues,
  valueNames,
  isTrustSignalValue
} from "../../../shared/trustSignals"
// The Trust signals page's rules, apart from drawing: which values are set, each row's badge, the one banner the page
// shows, first-visit suggestions, reordering, and dates in the store's time zone. See docs/trust-signals-page.md.
import { isRecord } from "../../../shared/valueGuards"
import { isThemePlace, type ThemePlace, type ThemeStatus, themeShowsAny } from "./themeStatus"

/** Whether each store value is set at all. A value that's set can still be missing for some shoppers. */
export type ValuesSet = Record<TrustSignalValue, boolean>

export function valuesSet(sources: {
  rewards: unknown
  facts: unknown
  shopEmail: string
  shopPhone: string
}): ValuesSet {
  const freeShipping = isRecord(sources.rewards) ? sources.rewards.freeShipping : undefined
  const returns = isRecord(sources.facts) && sources.facts.version === 1 ? sources.facts.returns : undefined
  return {
    free_shipping_minimum:
      isRecord(freeShipping) && Array.isArray(freeShipping.minimums) && freeShipping.minimums.length > 0,
    return_days: isRecord(returns) && returns.window === "days" && typeof returns.days === "number",
    support_email: sources.shopEmail.trim() !== "",
    support_phone: sources.shopPhone.trim() !== ""
  }
}

/** The store values a signal uses that aren't set, in the order of `trustSignalValues`. */
export function missingValues(signal: Pick<TrustSignal, "text" | "detail">, set: ValuesSet): TrustSignalValue[] {
  const used = new Set(valueNames(`${signal.text} ${signal.detail}`).filter(isTrustSignalValue))
  return trustSignalValues.filter((value) => used.has(value) && !set[value])
}

/** The store values a signal uses that the Thank you page can't fill in, so it doesn't show there. */
export function checkoutLacks(signal: Pick<TrustSignal, "text" | "detail">): TrustSignalValue[] {
  const used = new Set(valueNames(`${signal.text} ${signal.detail}`).filter(isTrustSignalValue))
  return trustSignalValues.filter((value) => used.has(value) && !checkoutTrustSignalValues.includes(value))
}

/** Why a signal that's on and running shows nowhere. */
export type NotShowingReason =
  | { kind: "value"; value: TrustSignalValue }
  /** It shows only on the Thank you page, which can't fill in `value`. */
  | { kind: "checkout"; value: TrustSignalValue }
  /** None of its places has a block. `places` lists them. */
  | { kind: "noBlock"; places: ThemePlace[] }
  /** The theme can't hold app blocks, and the signal shows only in the theme. */
  | { kind: "theme" }

/** A row's one badge, the first that applies. */
export type RowBadge =
  | { kind: "off" }
  | { kind: "ended"; at: string }
  | { kind: "scheduled"; at: string }
  | { kind: "notShowing"; reason: NotShowingReason }

export function rowBadge(
  signal: TrustSignal,
  now: Date,
  set: ValuesSet,
  theme: ThemeStatus | undefined
): RowBadge | undefined {
  if (!signal.enabled) {
    return { kind: "off" }
  }
  if (signal.endsAt !== null && !runsAt({ startsAt: null, endsAt: signal.endsAt }, now)) {
    return { kind: "ended", at: signal.endsAt }
  }
  if (signal.startsAt !== null && !runsAt({ startsAt: signal.startsAt, endsAt: null }, now)) {
    return { kind: "scheduled", at: signal.startsAt }
  }
  const missing = missingValues(signal, set)
  if (missing.length > 0) {
    return { kind: "notShowing", reason: { kind: "value", value: missing[0] } }
  }
  const lacks = signal.places.includes("thank_you") ? checkoutLacks(signal) : []
  const places = signal.places.filter(isThemePlace)
  if (places.length === 0 && lacks.length > 0) {
    return { kind: "notShowing", reason: { kind: "checkout", value: lacks[0] } }
  }
  if ((signal.places.includes("thank_you") && lacks.length === 0) || theme === undefined) {
    return undefined
  }
  if (theme.kind === "vintage") {
    return { kind: "notShowing", reason: { kind: "theme" } }
  }
  return places.every((place) => theme.places[place].kind === "missing")
    ? { kind: "notShowing", reason: { kind: "noBlock", places } }
    : undefined
}

/**
 * The one banner the page shows, the first that applies. A theme that can't hold app blocks says so in Where signals
 * show instead, so it gets no Add block banner here.
 */
export type PageBanner =
  /** The theme shows no place yet. `place` is the first one a signal uses, and `template` where its block goes. */
  | { kind: "nothingShows"; place: ThemePlace; template: string }
  | { kind: "values"; count: number; values: TrustSignalValue[] }

export function pageBanner(
  signals: readonly TrustSignal[],
  set: ValuesSet,
  theme: ThemeStatus | undefined
): PageBanner | undefined {
  const onTheme = signals.some((signal) => signal.enabled && signal.places.some(isThemePlace))
  if (theme?.kind === "places" && onTheme && !themeShowsAny(theme)) {
    const first = signals.find((signal) => signal.enabled && signal.places.some(isThemePlace))
    const place = first?.places.find(isThemePlace) ?? "product"
    return {
      kind: "nothingShows",
      place,
      template: place === "home" ? "index" : place
    }
  }
  const waiting = signals.filter((signal) => signal.enabled && missingValues(signal, set).length > 0)
  if (waiting.length > 0) {
    const values = new Set(waiting.flatMap((signal) => missingValues(signal, set)))
    return {
      kind: "values",
      count: waiting.length,
      values: trustSignalValues.filter((value) => values.has(value))
    }
  }
  return undefined
}

/** A first-visit suggestion. `needs` is the store value it uses, which decides whether it starts checked. */
export type Suggestion = {
  key: "shipping" | "returns" | "secure" | "email"
  icon: TrustSignalIcon
  text: string
  needs: TrustSignalValue | undefined
}

export const suggestions: readonly Suggestion[] = [
  {
    key: "shipping",
    icon: "truck",
    text: "Free shipping on orders of {free_shipping_minimum} or more",
    needs: "free_shipping_minimum"
  },
  {
    key: "returns",
    icon: "rotate-ccw",
    text: "{return_days}-day returns",
    needs: "return_days"
  },
  { key: "secure", icon: "shield-check", text: "Secure checkout", needs: undefined },
  { key: "email", icon: "mail", text: "Questions? Email {support_email}", needs: "support_email" }
]

/** The suggestions that start checked: those whose value is set, and Secure checkout. Email waits to be chosen. */
export const checkedSuggestions = (set: ValuesSet) =>
  suggestions.filter(({ key, needs }) => key !== "email" && (needs === undefined || set[needs])).map(({ key }) => key)

/** A short ID for a new signal, unique in its list. */
export function newSignalId(taken: readonly TrustSignal[], random: () => string = () => crypto.randomUUID()) {
  let id: string
  do {
    id = random().replaceAll("-", "").slice(0, 8)
  } while (taken.some((signal) => signal.id === id))
  return id
}

/** A signal as Add signal starts it: on, with no icon, text, link or place, for every shopper and with no dates. */
export const blankSignal = (id: string): TrustSignal => ({
  id,
  enabled: true,
  icon: null,
  text: "",
  detail: "",
  link: "",
  places: [],
  countries: [],
  startsAt: null,
  endsAt: null,
  translations: {}
})

/** The signals made from the chosen suggestions, on product pages and the cart. */
export const fromSuggestions = (keys: readonly Suggestion["key"][], taken: readonly TrustSignal[]) =>
  suggestions
    .filter(({ key }) => keys.includes(key))
    .reduce<TrustSignal[]>((made, { icon, text, key }) => {
      const id = newSignalId([...taken, ...made])
      return [
        ...made,
        {
          ...blankSignal(id),
          kind: (
            { shipping: "free-shipping", secure: "secure-checkout", returns: "returns", email: "custom" } as const
          )[key],
          icon,
          text,
          places: ["product", "cart"]
        }
      ]
    }, [])

/** The list with one signal moved to a new position. */
export function moveSignal(signals: readonly TrustSignal[], from: number, to: number): TrustSignal[] {
  const moved = [...signals]
  const [signal] = moved.splice(from, 1)
  moved.splice(Math.max(0, Math.min(to, moved.length)), 0, signal)
  return moved
}

/** The list with a signal added or replaced; a new one goes right below `after`, or at the end. */
export function putSignal(signals: readonly TrustSignal[], signal: TrustSignal, after?: string): TrustSignal[] {
  const index = signals.findIndex(({ id }) => id === signal.id)
  if (index >= 0) {
    return signals.map((each) => (each.id === signal.id ? signal : each))
  }
  const below = signals.findIndex(({ id }) => id === after)
  return below >= 0 ? [...signals.slice(0, below + 1), signal, ...signals.slice(below + 1)] : [...signals, signal]
}

/** A time zone's offset from UTC at an instant, in milliseconds. */
function zoneOffset(instant: number, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    })
      .formatToParts(new Date(instant))
      .map(({ type, value }) => [type, Number(value)])
  )
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  return asUtc - Math.floor(instant / 1000) * 1000
}

/** The UTC time a day (`YYYY-MM-DD`) starts in a time zone. */
export function dayStart(day: string, timeZone: string): string {
  const [year, month, date] = day.split("-").map(Number)
  const local = Date.UTC(year, month - 1, date)
  const first = local - zoneOffset(local, timeZone)
  return new Date(local - zoneOffset(first, timeZone)).toISOString()
}

/** The day (`YYYY-MM-DD`) a UTC time falls on in a time zone. */
export const dayOf = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(iso))

/** The next day, as `YYYY-MM-DD`. An end date is kept as the start of the day after it, so the whole day shows. */
export function nextDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10)
}

export function previousDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, date - 1)).toISOString().slice(0, 10)
}

/** Typed-out store values in a sentence, such as $375 or 30-day, which the editor hints could be values instead. */
export function typedValues(
  text: string,
  shown: Partial<Record<TrustSignalValue, string>>
): { value: TrustSignalValue; typed: string }[] {
  const found: { value: TrustSignalValue; typed: string }[] = []
  const minimum = shown.free_shipping_minimum
  if (minimum && text.includes(minimum)) {
    found.push({ value: "free_shipping_minimum", typed: minimum })
  }
  const days = shown.return_days
  const daysMatch = days ? new RegExp(`\\b${days}(-day\\b| days\\b)`).exec(text) : null
  if (days && daysMatch) {
    found.push({ value: "return_days", typed: `${days}${daysMatch[1]}` })
  }
  return found
}

/**
 * A field's text with a store value put in at the caret, or over the selected words, with a space from the words beside
 * it, and where the caret goes after it. Punctuation and a hyphen after it need no space, as in `{return_days}-day`.
 */
export function insertValue(
  text: string,
  selection: { start: number; end: number },
  value: TrustSignalValue
): { text: string; caret: number } {
  const before = text.slice(0, selection.start)
  const after = text.slice(selection.end)
  const token = `{${value}}`
  const lead = before === "" || /\s$/.test(before) ? "" : " "
  const trail = after === "" || /^[\s.,!?;:)-]/.test(after) ? "" : " "
  return { text: `${before}${lead}${token}${trail}${after}`, caret: before.length + lead.length + token.length }
}

/** Why the preview leaves out a signal that's on and set to its place, in the order the storefront checks. */
export type HiddenReason =
  | { kind: "country"; countries: readonly string[] }
  | { kind: "scheduled"; at: string }
  | { kind: "ended"; at: string }
  | { kind: "value"; value: TrustSignalValue }

export function hiddenReason(
  signal: TrustSignal,
  shopper: { country: string; now: Date; values: Partial<Record<TrustSignalValue, string>> }
): HiddenReason | undefined {
  if (signal.countries.length > 0 && !signal.countries.includes(shopper.country)) {
    return { kind: "country", countries: signal.countries }
  }
  if (!runsAt(signal, shopper.now)) {
    return signal.startsAt && new Date(signal.startsAt) > shopper.now
      ? { kind: "scheduled", at: signal.startsAt }
      : { kind: "ended", at: signal.endsAt ?? "" }
  }
  const value = valueNames(`${signal.text} ${signal.detail}`)
    .filter(isTrustSignalValue)
    .find((each) => shopper.values[each] === undefined)
  return value ? { kind: "value", value } : undefined
}
