// How the Structured data page words store facts: times, dates, days, countries, rates, and the summary of what
// search engines see.
import type {
  Contact,
  ContactType,
  Hours,
  ProductRates,
  PublicIdentity,
  Rate,
  StoreFacts,
  Weekday,
  Zone
} from "../../../shared/storeFacts"
import { weekdays } from "../../../shared/storeFacts"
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
  let price = Number(rate.amount) === 0 ? i18n.translate(key("rates.free")) : money(i18n, rate)
  const range = (min: string | undefined, max: string | undefined) => {
    if (min && max) {
      return i18n.translate(key("rates.between"), { price, min, max })
    }
    if (min) {
      return i18n.translate(key("rates.over"), { price, total: min })
    }
    if (max) {
      return i18n.translate(key("rates.under"), { price, total: max })
    }
    return price
  }
  price = range(rate.minOrder && money(i18n, rate.minOrder), rate.maxOrder && money(i18n, rate.maxOrder))
  if (rate.weight) {
    const unit = rate.weight.unitCode === "KGM" ? "kilogram" : "pound"
    const weight = (value: number | undefined) =>
      value === undefined ? undefined : i18n.formatNumber(value, { style: "unit", unit, maximumFractionDigits: 12 })
    price = range(weight(rate.weight.minValue), weight(rate.weight.maxValue))
  } else if (!rate.minOrder && !rate.maxOrder && Number(rate.amount) > 0) {
    price = i18n.translate(key("rates.flat"), { price })
  }
  if (!rate.transit) {
    return price
  }
  const { min, max } = rate.transit
  return min === max
    ? i18n.translate(key("rates.duration"), {
        price,
        duration: i18n.translate(key("summary.businessDays"), { count: min })
      })
    : i18n.translate(key("rates.transit"), { price, min, max })
}

export function productRateDetails(i18n: I18n, prices: ProductRates) {
  const counts = new Map<string, number>()
  for (const id of Object.values(prices.byVariant)) {
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return Object.entries(prices.profiles).map(([id, profile]) => {
    const groups = new Map<string, string[]>()
    for (const [country, price] of Object.entries(profile.countries)) {
      const label = rateLabel(i18n, price)
      groups.set(label, [...(groups.get(label) ?? []), country])
    }
    return {
      id,
      label: i18n.translate(key("shipping.productRate"), { name: profile.name, count: counts.get(id) ?? 0 }),
      value: i18n.formatList(
        [...groups].map(([price, countries]) =>
          i18n.translate(key("shipping.destinationRate"), { price, countries: countriesLabel(i18n, countries) })
        )
      )
    }
  })
}

/** Rates and bounds shown to staff during review. */
export function ratesLabel(i18n: I18n, zone: Pick<Zone, "rates" | "checkoutRates">) {
  const rates = zone.rates.map((rate) => rateLabel(i18n, rate))
  const listed = rates.length > 0 ? i18n.formatList(rates) : ""
  if (!zone.checkoutRates) {
    return listed
  }
  const atCheckout = i18n.translate(rates.length > 0 ? key("rates.checkoutToo") : key("rates.checkoutOnly"))
  return listed ? `${listed}. ${atCheckout}` : atCheckout
}

type Detail = { label: string; value: string; zoneId?: string }
export type SummaryGroup = {
  icon: "store" | "return" | "delivery" | "calendar" | "chat" | "location"
  title: string
  details: Detail[]
}

/** The store's own details the embed reads from Shopify, beyond its facts. */
export type StoreSeen = { socialProfiles: number | undefined; logo: boolean | undefined }

/** These are standalone option labels. Keep the first capital when combining English options. */
function optionList(i18n: I18n, items: string[], options?: Intl.ListFormatOptions) {
  const labels = i18n.locale.startsWith("en")
    ? items.map((item, index) => (index === 0 ? item : item.toLocaleLowerCase(i18n.locale)))
    : items
  return i18n.formatList(labels, options)
}

function scheduleDetails(i18n: I18n, hours: readonly Hours[], support: boolean): Detail[] {
  const first = hours[0]
  if (!first) {
    return []
  }
  const range = ({ opens, closes }: Hours) =>
    i18n.translate(key("span"), { from: timeLabel(i18n, opens), to: timeLabel(i18n, closes) })
  if (hours.every(({ opens, closes }) => opens === first.opens && closes === first.closes)) {
    return [
      {
        label: i18n.translate(key(support ? "summary.supportDays" : "summary.open")),
        value: daysLabel(
          i18n,
          hours.map(({ day }) => day)
        )
      },
      { label: i18n.translate(key(support ? "summary.supportHours" : "summary.hours")), value: range(first) }
    ]
  }
  return weekdays.flatMap((day) => {
    const ranges = hours.filter((entry) => entry.day === day).map(range)
    return ranges.length ? [{ label: dayName(i18n, day), value: i18n.formatList(ranges) }] : []
  })
}

export function returnWindow(i18n: I18n, policy: StoreFacts["returns"]) {
  if (!policy) {
    return i18n.translate(key("unset"))
  }
  return policy.window === "days" && policy.days !== undefined
    ? i18n.translate(key("summary.windowDays"), { count: policy.days })
    : i18n.translate(key(`returns.windows.${policy.window}`))
}

function returnDetails(i18n: I18n, policy: NonNullable<StoreFacts["returns"]>) {
  const details = [{ label: i18n.translate(key("summary.window")), value: returnWindow(i18n, policy) }]
  if (policy.window === "none") {
    return details
  }
  const methods = policy.methods.map((method) => i18n.translate(key(`returns.methodOptions.${method}`)))
  const fee =
    policy.fee === "flat" && policy.flatFee
      ? money(i18n, policy.flatFee)
      : i18n.translate(key(`returns.fees.${policy.fee}`))
  details.push(
    { label: i18n.translate(key("summary.methods")), value: optionList(i18n, methods, { type: "disjunction" }) },
    { label: i18n.translate(key("summary.postage")), value: fee }
  )
  if (policy.defectsFree && policy.fee !== "free") {
    details.push({ label: i18n.translate(key("summary.faulty")), value: i18n.translate(key("summary.freePostage")) })
  }
  if (policy.refunds.length) {
    details.push({
      label: i18n.translate(key("returns.refunds")),
      value: optionList(
        i18n,
        policy.refunds.map((refund) => i18n.translate(key(`returns.refundOptions.${refund}`)))
      )
    })
  }
  return details
}

function shippingDetails(i18n: I18n, shipping: StoreFacts["shipping"], timeZone: string) {
  const details: Detail[] = []
  if (shipping?.cutoff) {
    details.push({
      label: i18n.translate(key("shipping.cutoff")),
      value: i18n.translate(key("summary.cutoff"), {
        time: timeLabel(i18n, shipping.cutoff),
        zone: i18n.formatTimeZone(timeZone)
      })
    })
  }
  if (shipping?.days?.length) {
    details.push({ label: i18n.translate(key("shipping.days")), value: daysLabel(i18n, shipping.days) })
  }
  if (shipping?.fulfillmentDays !== undefined) {
    details.push({
      label: i18n.translate(key("summary.fulfillment")),
      value: i18n.translate(key("summary.businessDays"), { count: shipping.fulfillmentDays })
    })
  }
  for (const zone of shipping?.zones ?? []) {
    if (zone.transit && !zone.withheld && (!zone.rates.length || zone.rates.some((rate) => !rate.transit))) {
      const { min, max } = zone.transit
      details.push({
        zoneId: zone.id,
        label: i18n.translate(key("summary.transit"), { zone: zone.name }),
        value:
          min === max
            ? i18n.translate(key("summary.businessDays"), { count: min })
            : i18n.translate(key("summary.range"), { min, max })
      })
    }
  }
  return details
}

/** Show the actual contact values being approved, including each extra contact's own hours. */
export function publicationGroups(i18n: I18n, facts: StoreFacts, identity: PublicIdentity) {
  const t = (name: string) => i18n.translate(key(name))
  const groups: { title: string; details: Detail[]; note?: string }[] = [
    {
      title: identity.name,
      details: [
        { label: t("publish.identifier"), value: identity.url + "/#organization" },
        { label: t("publish.timeZone"), value: identity.timeZone }
      ]
    }
  ]
  function contactGroup(contact: Contact) {
    const details: Detail[] = []
    if (contact.name) {
      details.push({ label: t("contactDialog.name"), value: contact.name })
    }
    if (contact.email) {
      details.push({ label: t("summary.email"), value: contact.email })
    }
    if (contact.phone) {
      details.push({ label: t("summary.phone"), value: contact.phone })
    }
    details.push(...scheduleDetails(i18n, contact.hours ?? [], true))
    groups.push({ title: t("contactTypes." + contact.type), details })
  }
  if (identity.email || identity.phone) {
    contactGroup({ type: "customerService", email: identity.email, phone: identity.phone, hours: facts.supportHours })
  }
  facts.contacts.forEach(contactGroup)
  if (identity.address.length) {
    const details = [{ label: t("summary.address"), value: identity.address.filter(Boolean).join(", ") }]
    if (facts.location) {
      details.push({
        label: t("publish.coordinates"),
        value: `${facts.location.latitude}, ${facts.location.longitude}`
      })
    }
    details.push(...scheduleDetails(i18n, facts.hours, false))
    groups.push({ title: t("summary.visits"), details })
  }
  if (facts.returns) {
    groups.push({
      title: t("sections.returns"),
      details: [
        {
          label: t("publish.returnCountries"),
          value: i18n.formatList(facts.returns.countries.map((code) => i18n.formatCountry(code)))
        },
        ...returnDetails(i18n, facts.returns)
      ]
    })
  }
  if (facts.shipping) {
    const zones = facts.shipping.zones.filter((zone) => !zone.withheld)
    const omitted = facts.shipping.zones.filter((zone) => zone.withheld)
    const details = zones.length ? shippingDetails(i18n, { ...facts.shipping, zones }, identity.timeZone) : []
    for (const zone of zones) {
      const rates = ratesLabel(i18n, zone)
      if (rates) {
        details.push({ label: zone.name, value: rates })
      }
    }
    if (facts.shipping.productRates) {
      details.push(...productRateDetails(i18n, facts.shipping.productRates))
    }
    if (omitted.length) {
      details.push({ label: t("publish.omitted"), value: i18n.formatList(omitted.map((zone) => zone.name)) })
    }
    if (details.length) {
      groups.push({
        title: t("sections.shipping"),
        details,
        ...(omitted.length ? { note: t("shipping.withheld") } : {})
      })
    }
  }
  if (facts.closures.length) {
    groups.push({
      title: t("closures.heading"),
      details: facts.closures.map((c) => ({
        label: c.name,
        value: c.startsOn === c.endsOn ? c.startsOn : `${c.startsOn} – ${c.endsOn}`
      }))
    })
  }
  return groups
}

/** Keep each value separate so a merchant can scan their saved settings and compare an unsaved draft. */
export function summaryGroups(
  i18n: I18n,
  facts: StoreFacts,
  shop: ShopDetails,
  seen: StoreSeen,
  now = new Date()
): SummaryGroup[] {
  const t = (name: string) => i18n.translate(key(name))
  const store: Detail[] = []
  if (seen.logo) {
    store.push({ label: t("summary.logo"), value: t("summary.included") })
  }
  if (seen.socialProfiles) {
    store.push({ label: t("summary.profiles"), value: i18n.formatNumber(seen.socialProfiles) })
  }
  const channels = [...(shop.email ? [t("summary.email")] : []), ...(shop.address.phone ? [t("summary.phone")] : [])]
  if (channels.length) {
    store.push({ label: t("summary.contact"), value: optionList(i18n, channels) })
  }
  const groups: SummaryGroup[] = [{ icon: "store", title: shop.name, details: store }]
  if (facts.returns) {
    groups.push({ icon: "return", title: t("sections.returns"), details: returnDetails(i18n, facts.returns) })
  }
  const shipping = shippingDetails(i18n, facts.shipping, shop.timeZone)
  if (shipping.length) {
    groups.push({ icon: "delivery", title: t("sections.shipping"), details: shipping })
  }
  const today = todayIn(shop.timeZone, now)
  const next = [...facts.closures, ...(shop.vacation ? [{ name: t("closures.vacation"), ...shop.vacation }] : [])]
    .filter(({ endsOn }) => endsOn >= today)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0]
  if (next) {
    groups.push({
      icon: "calendar",
      title: t("summary.closure"),
      details: [{ label: next.name, value: dateSpanLabel(i18n, next.startsOn, next.endsOn) }]
    })
  }
  const types = new Set<ContactType>(facts.contacts.map(({ type }) => type))
  if (channels.length) {
    types.add("customerService")
  }
  if (types.size) {
    const names = [...types].map((type) => t(`contactTypes.${type}`))
    groups.push({
      icon: "chat",
      title: t("summary.contacts"),
      details: [
        { label: t("summary.teams"), value: optionList(i18n, names) },
        ...(channels.length ? scheduleDetails(i18n, facts.supportHours, true) : [])
      ]
    })
  }
  const visits: Detail[] = [
    { label: t("summary.address"), value: t(facts.hours.length ? "summary.public" : "summary.private") }
  ]
  if (facts.hours.length) {
    if (shop.address.city) {
      visits.push({ label: t("summary.city"), value: shop.address.city })
    }
    visits.push(...scheduleDetails(i18n, facts.hours, false))
  }
  groups.push({ icon: "location", title: t("summary.visits"), details: visits })
  return groups
}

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
