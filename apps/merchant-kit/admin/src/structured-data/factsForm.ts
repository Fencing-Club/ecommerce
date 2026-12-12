// The Structured data page's form: the store facts as staff edit them, checked and turned back into facts. Number
// fields hold text while staff type, so a draft keeps strings where the facts keep numbers.
import {
  type Closure,
  type Contact,
  type ContactType,
  type Hours,
  type ItemCondition,
  isEmail,
  isPhone,
  maxDays,
  maxReturnCountries,
  maxReturnDays,
  type RefundType,
  type ReturnFee,
  type ReturnLabel,
  type ReturnMethod,
  type ReturnPolicy,
  type ReturnWindow,
  type StoreFacts,
  type Weekday,
  weekdays,
  type Zone
} from "../../../shared/storeFacts"

const pad = (value: number) => String(value).padStart(2, "0")

/** Opening times staff pick from: every 30 minutes, as `HH:MM`. */
export const openingTimes: readonly string[] = Array.from(
  { length: 48 },
  (_, index) => `${pad(Math.floor(index / 2))}:${index % 2 ? "30" : "00"}`
)

/** Closing at midnight, which schema.org's opening hours write as 23:59. */
export const midnight = "23:59"

/** Closing times: every 30 minutes from 00:30, then midnight. */
export const closingTimes: readonly string[] = [...openingTimes.slice(1), midnight]

/** Shopify counts fulfillment time in business days, so the shipping days start as Monday to Friday. */
const businessDays: Weekday[] = weekdays.slice(0, 5)

/** Hours that are the same on each chosen day, as support hours and a contact's hours are. Unset: any time. */
export type WeeklyHours = { set: boolean; days: Weekday[]; opens: string; closes: string }

/** One day of opening hours. */
export type DayHours = { day: Weekday; open: boolean; opens: string; closes: string }

export type ReturnsDraft = {
  window: ReturnWindow
  days: string
  countries: string[]
  methods: ReturnMethod[]
  fee: ReturnFee
  flatFee: string
  defectsFree: boolean
  restocking: string
  label: ReturnLabel
  conditions: ItemCondition[]
  refunds: RefundType[]
}

export type ContactDraft = { type: ContactType; name: string; email: string; phone: string; hours: WeeklyHours }

export type Draft = {
  /** Undefined until staff add a return policy: the store hasn't said, which isn't the same as no returns. */
  returns: ReturnsDraft | undefined
  /** `HH:MM`, or empty for no cutoff. */
  cutoff: string
  shippingDays: Weekday[]
  /** Each zone's business days in transit, by Shopify's zone ID. */
  transit: Record<string, { min: string; max: string }>
  closures: Closure[]
  support: WeeklyHours
  contacts: Contact[]
  visitable: boolean
  hours: DayHours[]
}

const inWeekOrder = (days: Iterable<Weekday>) => weekdays.filter((day) => new Set(days).has(day))

/** Hours that are the same each day, read from facts. Facts that vary by day take the first day's times. */
export function weeklyHours(hours: readonly Hours[] | undefined): WeeklyHours {
  if (!hours || hours.length === 0) {
    return { set: false, days: businessDays, opens: "09:00", closes: "17:00" }
  }
  return { set: true, days: inWeekOrder(hours.map(({ day }) => day)), opens: hours[0].opens, closes: hours[0].closes }
}

export const hoursOf = ({ set, days, opens, closes }: WeeklyHours): Hours[] =>
  set ? inWeekOrder(days).map((day) => ({ day, opens, closes })) : []

/** A week of opening hours. With none stored, the shop opens 9:00 to 5:00 on weekdays. */
export function dayHours(hours: readonly Hours[]): DayHours[] {
  return weekdays.map((day) => {
    const stored = hours.find((one) => one.day === day)
    if (stored) {
      return { day, open: true, opens: stored.opens, closes: stored.closes }
    }
    return { day, open: hours.length === 0 && businessDays.includes(day), opens: "09:00", closes: "17:00" }
  })
}

/** A new return policy: 30 days from delivery, by mail, from the countries the store ships to. */
export function newReturns(countries: readonly string[]): ReturnsDraft {
  return {
    window: "days",
    days: "30",
    countries: countries.slice(0, maxReturnCountries),
    methods: ["mail"],
    fee: "customer",
    flatFee: "",
    defectsFree: true,
    restocking: "",
    label: "customer",
    conditions: ["new"],
    refunds: ["full"]
  }
}

function returnsDraft(returns: ReturnPolicy): ReturnsDraft {
  return {
    window: returns.window,
    days: returns.days === undefined ? "" : String(returns.days),
    countries: returns.countries,
    methods: returns.methods,
    fee: returns.fee,
    flatFee: returns.flatFee?.amount ?? "",
    defectsFree: returns.defectsFree ?? false,
    restocking: returns.restockingPercent === undefined ? "" : String(returns.restockingPercent),
    label: returns.label ?? "customer",
    conditions: returns.conditions ?? ["new"],
    refunds: returns.refunds
  }
}

export function draftFrom(facts: StoreFacts): Draft {
  const { shipping } = facts
  return {
    returns: facts.returns ? returnsDraft(facts.returns) : undefined,
    cutoff: shipping?.cutoff ?? "",
    shippingDays: shipping?.days ?? [],
    transit: Object.fromEntries(
      (shipping?.zones ?? []).map((zone) => [
        zone.id,
        { min: zone.transit ? String(zone.transit.min) : "", max: zone.transit ? String(zone.transit.max) : "" }
      ])
    ),
    closures: [...facts.closures].sort((a, b) => (a.startsOn < b.startsOn ? -1 : 1)),
    support: weeklyHours(facts.supportHours),
    contacts: facts.contacts,
    visitable: facts.hours.length > 0,
    hours: dayHours(facts.hours)
  }
}

/** A field that needs fixing before the page can save, and the message key that says why. */
export type FieldErrors = Partial<Record<string, string>>

const wholeNumber = (text: string, min: number, max: number) => {
  const value = Number(text)
  return text.trim() !== "" && Number.isInteger(value) && value >= min && value <= max ? value : undefined
}

const isAmount = (text: string) => /^\d+(\.\d{1,2})?$/.test(text.trim()) && Number(text) > 0

/** What staff must fix before saving, by field. Empty when the draft can save. */
export function draftErrors(draft: Draft): FieldErrors {
  const errors: FieldErrors = {}
  const { returns } = draft
  if (returns) {
    if (returns.window === "days" && wholeNumber(returns.days, 1, maxReturnDays) === undefined) {
      errors["returns.days"] = "errors.returnDays"
    }
    if (returns.window !== "none") {
      if (returns.countries.length === 0) {
        errors["returns.countries"] = "errors.countries"
      }
      if (returns.methods.length === 0) {
        errors["returns.methods"] = "errors.methods"
      }
      if (returns.refunds.length === 0) {
        errors["returns.refunds"] = "errors.refunds"
      }
      if (returns.fee === "flat" && !isAmount(returns.flatFee)) {
        errors["returns.flatFee"] = "errors.flatFee"
      }
      if (returns.restocking.trim() !== "" && wholeNumber(returns.restocking, 1, 100) === undefined) {
        errors["returns.restocking"] = "errors.restocking"
      }
    }
  }
  for (const [id, { min, max }] of Object.entries(draft.transit)) {
    if (min.trim() === "" && max.trim() === "") {
      continue
    }
    const fastest = wholeNumber(min, 0, maxDays)
    const slowest = wholeNumber(max, 0, maxDays)
    if (fastest === undefined || slowest === undefined || fastest > slowest) {
      errors[`transit.${id}`] = "errors.transit"
    }
  }
  if (draft.support.set && (draft.support.days.length === 0 || draft.support.opens >= draft.support.closes)) {
    errors.support = draft.support.days.length === 0 ? "errors.noDays" : "errors.hours"
  }
  if (draft.visitable) {
    if (!draft.hours.some(({ open }) => open)) {
      errors.hours = "errors.noDays"
    }
    for (const { day, open, opens, closes } of draft.hours) {
      if (open && opens >= closes) {
        errors[`hours.${day}`] = "errors.hours"
      }
    }
  }
  return errors
}

/** What staff must fix in a contact before adding it. */
export function contactErrors(contact: ContactDraft): FieldErrors {
  const errors: FieldErrors = {}
  const email = contact.email.trim()
  const phone = phoneNumber(contact.phone)
  if (!email && !phone) {
    errors.email = "errors.contactWays"
  }
  if (email && !isEmail(email)) {
    errors.email = "errors.email"
  }
  if (contact.phone.trim() && !isPhone(phone)) {
    errors.phone = "errors.phone"
  }
  if (contact.hours.set && (contact.hours.days.length === 0 || contact.hours.opens >= contact.hours.closes)) {
    errors.hours = contact.hours.days.length === 0 ? "errors.noDays" : "errors.hours"
  }
  return errors
}

/** A phone number as schema.org wants it, `+` and digits, from however staff typed it. */
export const phoneNumber = (text: string) => text.replace(/[^\d+]/g, "")

export function contactDraft(contact?: Contact): ContactDraft {
  return {
    type: contact?.type ?? "customerService",
    name: contact?.name ?? "",
    email: contact?.email ?? "",
    phone: contact?.phone ?? "",
    hours: weeklyHours(contact?.hours)
  }
}

export function contactFrom(draft: ContactDraft): Contact {
  const name = draft.name.trim()
  const email = draft.email.trim()
  const phone = phoneNumber(draft.phone)
  const hours = hoursOf(draft.hours)
  return {
    type: draft.type,
    ...(name ? { name } : {}),
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    ...(hours.length > 0 ? { hours } : {})
  }
}

function returnsFrom(returns: ReturnsDraft, currencyCode: string): ReturnPolicy {
  if (returns.window === "none") {
    return { window: "none", countries: returns.countries, methods: [], fee: returns.fee, refunds: [] }
  }
  const restocking = wholeNumber(returns.restocking, 1, 100)
  return {
    window: returns.window,
    ...(returns.window === "days" ? { days: Number(returns.days) } : {}),
    countries: returns.countries,
    methods: returns.methods,
    fee: returns.fee,
    ...(returns.fee === "flat" ? { flatFee: { amount: returns.flatFee.trim(), currencyCode } } : {}),
    defectsFree: returns.defectsFree,
    ...(restocking === undefined ? {} : { restockingPercent: restocking }),
    label: returns.label,
    conditions: returns.conditions,
    refunds: returns.refunds
  }
}

/**
 * The facts staff entered, ready to save. Shopify's own values (zones, fulfillment time, location) come from `saved`,
 * and the sync puts the latest in their place as it writes.
 */
export function factsFrom(draft: Draft, saved: StoreFacts, currencyCode: string): StoreFacts {
  const zones: Zone[] = (saved.shipping?.zones ?? []).map(({ transit: _transit, ...zone }) => {
    const { min = "", max = "" } = draft.transit[zone.id] ?? {}
    return min.trim() && max.trim() ? { ...zone, transit: { min: Number(min), max: Number(max) } } : zone
  })
  const returns = draft.returns ? returnsFrom(draft.returns, currencyCode) : undefined
  return {
    version: saved.version,
    ...(returns ? { returns } : {}),
    shipping: {
      ...(draft.cutoff ? { cutoff: draft.cutoff } : {}),
      ...(draft.shippingDays.length > 0 ? { days: inWeekOrder(draft.shippingDays) } : {}),
      ...(saved.shipping?.fulfillmentDays === undefined ? {} : { fulfillmentDays: saved.shipping.fulfillmentDays }),
      zones
    },
    closures: draft.closures,
    supportHours: hoursOf(draft.support),
    contacts: draft.contacts,
    hours: draft.visitable
      ? draft.hours.filter(({ open }) => open).map(({ day, opens, closes }) => ({ day, opens, closes }))
      : [],
    ...(saved.location ? { location: saved.location } : {})
  }
}

/** A `YYYY-MM-DD` date some days later. */
export function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`)
  moved.setUTCDate(moved.getUTCDate() + days)
  return moved.toISOString().slice(0, 10)
}

export const weekdayOf = (date: string): Weekday => weekdays[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]

/** Today's date in a time zone, as `YYYY-MM-DD`. */
export const todayIn = (timeZone: string, now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)

type DateSpan = Pick<Closure, "startsOn" | "endsOn">

/**
 * The first shipping day after a date that no closure covers. A store that hasn't given its shipping days ships Monday
 * to Friday, as the app embed counts them.
 */
export function nextShipDay(after: string, givenDays: readonly Weekday[], closures: readonly DateSpan[]) {
  const days = givenDays.length > 0 ? givenDays : businessDays
  let date = addDays(after, 1)
  for (let tries = 0; tries < 400; tries += 1) {
    const closed = closures.some(({ startsOn, endsOn }) => startsOn <= date && date <= endsOn)
    if (!closed && days.includes(weekdayOf(date))) {
      return date
    }
    date = addDays(date, 1)
  }
  return undefined
}

/** When orders placed during a closure ship: the date staff set, or the first shipping day after it. */
export const closureShipsOn = (closure: Closure, days: readonly Weekday[], closures: readonly DateSpan[]) =>
  closure.shipsOn ?? nextShipDay(closure.endsOn, days, closures)

/** What staff must fix in a closure before adding it. */
export function closureErrors(closure: Closure): FieldErrors {
  const errors: FieldErrors = {}
  if (!closure.name.trim()) {
    errors.name = "errors.closureName"
  }
  if (!closure.startsOn) {
    errors.startsOn = "errors.date"
  }
  if (!closure.endsOn || closure.endsOn < closure.startsOn) {
    errors.endsOn = "errors.endsOn"
  }
  if (closure.shipsOn !== undefined && (!closure.shipsOn || closure.shipsOn <= closure.endsOn)) {
    errors.shipsOn = "errors.shipsOn"
  }
  return errors
}

/** The vacation Vacation mode saves in `$app:vacation`, which the page shows as one more closure. */
export type Vacation = { startsOn: string; endsOn: string; shipsOn: string }

const isDateText = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)

export function parseVacation(value: unknown): Vacation | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined
  }
  const { version, startsOn, endsOn, shipsOn } = value as Record<string, unknown>
  return version === 1 && isDateText(startsOn) && isDateText(endsOn) && isDateText(shipsOn)
    ? { startsOn, endsOn, shipsOn }
    : undefined
}

/** Days written as a range when they run on, such as Monday to Friday, or listed when they don't. */
export function dayRuns(days: readonly Weekday[]): Weekday[][] {
  const ordered = inWeekOrder(days)
  const runs: Weekday[][] = []
  for (const day of ordered) {
    const run = runs.at(-1)
    if (run && weekdays.indexOf(run.at(-1) ?? day) === weekdays.indexOf(day) - 1) {
      run.push(day)
    } else {
      runs.push([day])
    }
  }
  return runs
}
