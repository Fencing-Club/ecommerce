// How the Structured data page words store facts: times, dates, days, countries, rates, and the summary of what
// search engines see.
import type { ContactType, Rate, StoreFacts, Weekday, Zone } from "../../../shared/storeFacts"
import { weekdays } from "../../../shared/storeFacts"
import { type Vacation } from "../../../shared/vacation"
import type { I18n } from "../adminApi"
import { closureShipsOn, dayRuns, midnight, todayIn } from "./factsForm"
import type { ShopDetails } from "./structuredDataApi"

const key = (name: string) => `structuredData.${name}`

/** A `HH:MM` time in the admin user's format, such as 1:00 PM. Midnight closing reads as midnight. */
export function timeLabel(i18n: I18n, time: string) {
  const formatted = i18n.formatDate(new Date(`1970-01-01T${time === midnight ? "00:00" : time}:00Z`), {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC"
  })
  return time === midnight ? i18n.translate(key("time.midnight"), { time: formatted }) : formatted
}

/** A `YYYY-MM-DD` date, such as Thu, Dec 24. */
export const dateLabel = (i18n: I18n, date: string, options: Intl.DateTimeFormatOptions = {}) =>
  i18n.formatDate(new Date(`${date}T00:00:00Z`), {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...options
  })

/** A span of dates, such as Thu, Dec 24 to Sat, Dec 26, or one date when it starts and ends the same day. */
export const dateSpanLabel = (i18n: I18n, startsOn: string, endsOn: string) =>
  startsOn === endsOn
    ? dateLabel(i18n, startsOn)
    : i18n.translate(key("span"), { from: dateLabel(i18n, startsOn), to: dateLabel(i18n, endsOn) })

/** 2024-01-01 was a Monday, so day names come from that week. */
const dayName = (i18n: I18n, day: Weekday, weekday: "long" | "short" = "long") =>
  i18n.formatDate(new Date(Date.UTC(2024, 0, 1 + weekdays.indexOf(day))), { weekday, timeZone: "UTC" })

export const shortDayName = (i18n: I18n, day: Weekday) => dayName(i18n, day, "short")

/** Days as a phrase: runs of three or more as a range, such as Monday to Friday, and the rest listed. */
export function daysLabel(i18n: I18n, days: readonly Weekday[]) {
  const parts = dayRuns(days).flatMap((run) =>
    run.length >= 3
      ? [i18n.translate(key("span"), { from: dayName(i18n, run[0]), to: dayName(i18n, run[run.length - 1]) })]
      : run.map((day) => dayName(i18n, day))
  )
  return i18n.formatList(parts)
}

/** Countries by name when there are one or two, and as a count when there are more. */
export const countriesLabel = (i18n: I18n, codes: readonly string[]) =>
  codes.length <= 2
    ? i18n.formatList(codes.map((code) => i18n.formatCountry(code)))
    : i18n.translate(key("countries.count"), { count: codes.length })

const money = (i18n: I18n, { amount, currencyCode }: { amount: string; currencyCode: string }) =>
  i18n.formatCurrency(Number(amount), { currency: currencyCode })

function rateLabel(i18n: I18n, rate: Rate) {
  const price = Number(rate.amount) === 0 ? i18n.translate(key("rates.free")) : money(i18n, rate)
  if (rate.minOrder) {
    return i18n.translate(key("rates.over"), { price, total: money(i18n, rate.minOrder) })
  }
  if (rate.maxOrder) {
    return i18n.translate(key("rates.under"), { price, total: money(i18n, rate.maxOrder) })
  }
  return Number(rate.amount) === 0 ? price : i18n.translate(key("rates.flat"), { price })
}

/** A zone's rates as search engines see them, such as "Free over $375.00. Rates worked out at checkout aren't shared". */
export function ratesLabel(i18n: I18n, zone: Pick<Zone, "rates" | "checkoutRates">) {
  const rates = zone.rates.map((rate) => rateLabel(i18n, rate))
  const listed = rates.length > 0 ? i18n.formatList(rates) : ""
  if (!zone.checkoutRates) {
    return listed
  }
  const atCheckout = i18n.translate(rates.length > 0 ? key("rates.checkoutToo") : key("rates.checkoutOnly"))
  return listed ? `${listed}. ${atCheckout}` : atCheckout
}

export type SummaryLine = { icon: string; text: string }

/** The store's own details the embed reads from Shopify, beyond its facts. */
export type StoreSeen = { socialProfiles: number | undefined; logo: boolean | undefined }

function storeLine(i18n: I18n, shop: ShopDetails, seen: StoreSeen) {
  const parts = [
    ...(seen.logo ? [i18n.translate(key("summary.logo"))] : []),
    ...(seen.socialProfiles ? [i18n.translate(key("summary.social"), { count: seen.socialProfiles })] : []),
    ...(shop.email ? [i18n.translate(key("summary.email"))] : []),
    ...(shop.address.phone ? [i18n.translate(key("summary.phone"))] : [])
  ]
  return parts.length > 0
    ? i18n.translate(key("summary.store"), { name: shop.name, details: i18n.formatList(parts) })
    : `${shop.name}.`
}

function returnsLine(i18n: I18n, facts: StoreFacts, currencyCode: string) {
  const { returns } = facts
  if (!returns) {
    return undefined
  }
  if (returns.window === "none") {
    return i18n.translate(key("summary.noReturns"))
  }
  const methods = i18n.formatList(
    returns.methods.map((method) => i18n.translate(key(`summary.methods.${method}`))),
    {
      type: "disjunction"
    }
  )
  const window =
    returns.window === "days"
      ? i18n.translate(key("summary.returnsWithin"), { count: returns.days ?? 0, methods })
      : i18n.translate(key("summary.returnsAnyTime"), { methods })
  const fee = {
    free: i18n.translate(key("summary.feeFree")),
    flat: i18n.translate(key("summary.feeFlat"), {
      price: returns.flatFee ? money(i18n, returns.flatFee) : money(i18n, { amount: "0", currencyCode })
    }),
    customer: i18n.translate(returns.defectsFree ? key("summary.feeCustomerExceptFaulty") : key("summary.feeCustomer"))
  }[returns.fee]
  return `${window} ${fee}`
}

function shippingLine(i18n: I18n, facts: StoreFacts, shop: ShopDetails) {
  const { shipping } = facts
  const days = shipping?.days
  let when = ""
  if (shipping?.cutoff) {
    const cutoff = { time: timeLabel(i18n, shipping.cutoff), zone: i18n.formatTimeZone(shop.timeZone) }
    when = days
      ? i18n.translate(key("summary.orderBy"), { ...cutoff, days: daysLabel(i18n, days) })
      : i18n.translate(key("summary.orderByAnyDay"), cutoff)
  } else if (days) {
    when = i18n.translate(key("summary.shipsOn"), { days: daysLabel(i18n, days) })
  }
  const zone = shipping?.zones.find(({ transit }) => transit)
  const arrives = zone?.transit ? { min: zone.transit.min, max: zone.transit.max, zone: zone.name } : undefined
  const fulfillment = shipping?.fulfillmentDays
  let then = ""
  if (fulfillment !== undefined && arrives) {
    then = i18n.translate(key("summary.shipsInArrives"), { count: fulfillment, ...arrives })
  } else if (fulfillment !== undefined) {
    then = i18n.translate(key("summary.shipsIn"), { count: fulfillment })
  } else if (arrives) {
    then = i18n.translate(key("summary.arrives"), arrives)
  }
  return [when, then].filter(Boolean).join(" ") || undefined
}

function closureLine(i18n: I18n, facts: StoreFacts, vacation: Vacation | null, today: string) {
  const upcoming = [
    ...facts.closures.map(({ name, startsOn, endsOn }) => ({ name, startsOn, endsOn })),
    ...(vacation ? [{ name: i18n.translate(key("closures.vacation")), ...vacation }] : [])
  ]
    .filter(({ endsOn }) => endsOn >= today)
    .sort((a, b) => (a.startsOn < b.startsOn ? -1 : 1))
  const [next] = upcoming
  if (!next) {
    return undefined
  }
  const dates =
    next.startsOn === next.endsOn
      ? dateLabel(i18n, next.startsOn, { weekday: undefined, month: "long" })
      : i18n.translate(key("span"), {
          from: dateLabel(i18n, next.startsOn, { weekday: undefined, month: "long" }),
          to: dateLabel(i18n, next.endsOn, { weekday: undefined, month: "long" })
        })
  return i18n.translate(key("summary.closed"), { dates, name: next.name })
}

function contactsLine(i18n: I18n, facts: StoreFacts, shop: ShopDetails) {
  const types = new Set<ContactType>(facts.contacts.map(({ type }) => type))
  if (shop.email || shop.address.phone) {
    types.add("customerService")
  }
  if (types.size === 0) {
    return undefined
  }
  const names = [...types].map((type) => i18n.translate(key(`contactTypes.${type}`)))
  return i18n.translate(key("summary.contacts"), { types: i18n.formatList(names) })
}

function visitLine(i18n: I18n, facts: StoreFacts, shop: ShopDetails) {
  if (facts.hours.length === 0) {
    return i18n.translate(key("summary.noVisits"))
  }
  const days = new Set(facts.hours.map(({ day }) => day)).size
  return shop.address.city
    ? i18n.translate(key("summary.visitsIn"), { count: days, city: shop.address.city })
    : i18n.translate(key("summary.visits"), { count: days })
}

/** What search engines learn about the store from the embed, one line for each part, in plain words. */
export function summaryLines(
  i18n: I18n,
  facts: StoreFacts,
  shop: ShopDetails,
  seen: StoreSeen,
  now = new Date()
): SummaryLine[] {
  const today = todayIn(shop.timeZone, now)
  const lines: (SummaryLine | undefined)[] = [
    { icon: "store", text: storeLine(i18n, shop, seen) },
    lineOf("return", returnsLine(i18n, facts, shop.currencyCode)),
    lineOf("delivery", shippingLine(i18n, facts, shop)),
    lineOf("calendar", closureLine(i18n, facts, shop.vacation, today)),
    lineOf("chat", contactsLine(i18n, facts, shop)),
    { icon: "location", text: visitLine(i18n, facts, shop) }
  ]
  return lines.filter((line) => line !== undefined)
}

const lineOf = (icon: string, text: string | undefined) => (text ? { icon, text } : undefined)

/** "Orders placed during the closure ship Mon, Dec 28". */
export function shipsOnLabel(
  i18n: I18n,
  closure: Parameters<typeof closureShipsOn>[0],
  days: readonly Weekday[],
  closures: Parameters<typeof closureShipsOn>[2]
) {
  const date = closureShipsOn(closure, days, closures)
  return date ? i18n.translate(key("closures.shipsOn"), { date: dateLabel(i18n, date) }) : undefined
}
