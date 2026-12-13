/**
 * A store's vacation: from `startsOn` through `endsOn` the store is away, and orders placed then ship on `shipsOn`.
 * Each is a calendar date, `YYYY-MM-DD`, in the store's time zone, `timeZone`. The Vacation page saves it as JSON in
 * the shop metafield below; the checkout functions, the sync Worker, the theme app extension and themes read it, so
 * its shape is a contract: adding a field keeps `version` 1, and changing what one means raises it. See
 * docs/vacation.md.
 */
export interface Vacation {
  version: 1
  startsOn: string
  endsOn: string
  shipsOn: string
  /** The store's IANA time zone when the vacation was saved, for readers that only know the visitor's clock. */
  timeZone: string
  /** Whether customers can still order while the store is away, or checkout closes until it's back. */
  orders: VacationOrders
  notice: VacationNotice
  /** Whether each order placed while away gets the vacation email. */
  email: boolean
}

export type VacationOrders = "keep" | "pause"

/** The storefront notice: shown from `daysBefore` days before the vacation through its last day. */
export interface VacationNotice {
  daysBefore: number
  /** The store's own words in front of the dates, such as "Traveling to our factories". May be empty. */
  message: string
  /** Where the notice's Learn more link goes, such as a page about the trip. Empty for no link. */
  link: string
}

/** The most days before a vacation the notice can start. */
export const maxNoticeDays = 30

export const vacationMetafield = { namespace: "$app", key: "vacation" } as const

const isoDate = /^\d{4}-\d{2}-\d{2}$/

/** Whether a string is a real calendar date in `YYYY-MM-DD` form. */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !isoDate.test(value)) {
    return false
  }
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/** The dates a vacation is checked by. */
export type VacationDates = Pick<Vacation, "startsOn" | "endsOn" | "shipsOn">

/** What's wrong with a vacation's dates, by field. ISO dates compare in order as strings. */
export type VacationErrors = Partial<Record<keyof VacationDates, "missing" | "beforeStart" | "notAfterEnd">>

export function vacationErrors(vacation: Partial<VacationDates>): VacationErrors {
  const errors: VacationErrors = {}
  const { startsOn, endsOn, shipsOn } = vacation
  if (!isIsoDate(startsOn)) {
    errors.startsOn = "missing"
  }
  if (!isIsoDate(endsOn)) {
    errors.endsOn = "missing"
  } else if (isIsoDate(startsOn) && endsOn < startsOn) {
    errors.endsOn = "beforeStart"
  }
  if (!isIsoDate(shipsOn)) {
    errors.shipsOn = "missing"
  } else if (isIsoDate(endsOn) && shipsOn <= endsOn) {
    errors.shipsOn = "notAfterEnd"
  }
  return errors
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null
const text = (value: unknown) => (typeof value === "string" ? value : "")

/** The notice a metafield holds, with anything missing or out of range left at its default. */
function parseNotice(value: unknown): VacationNotice {
  const notice = isRecord(value) ? value : {}
  const days = typeof notice.daysBefore === "number" && Number.isInteger(notice.daysBefore) ? notice.daysBefore : 7
  return {
    daysBefore: Math.min(Math.max(days, 0), maxNoticeDays),
    message: text(notice.message).trim(),
    link: text(notice.link).trim()
  }
}

/** The vacation a metafield holds, or null when it holds none, its version is unknown or its dates don't make sense. */
export function parseVacation(value: unknown): Vacation | null {
  if (!isRecord(value) || value.version !== 1) {
    return null
  }
  const dates = { startsOn: text(value.startsOn), endsOn: text(value.endsOn), shipsOn: text(value.shipsOn) }
  if (Object.keys(vacationErrors(dates)).length > 0) {
    return null
  }
  return {
    version: 1,
    ...dates,
    timeZone: text(value.timeZone),
    orders: value.orders === "pause" ? "pause" : "keep",
    notice: parseNotice(value.notice),
    email: value.email !== false
  }
}

/**
 * Where a date falls against a vacation: before its notice shows, while the notice shows ahead of it, during it, or
 * after its last day.
 */
export type VacationPhase = "upcoming" | "soon" | "away" | "over"

export function vacationPhase(vacation: Pick<Vacation, "startsOn" | "endsOn" | "notice">, date: string): VacationPhase {
  if (date > vacation.endsOn) {
    return "over"
  }
  if (date >= vacation.startsOn) {
    return "away"
  }
  return date >= addDays(vacation.startsOn, -vacation.notice.daysBefore) ? "soon" : "upcoming"
}

/** The calendar date, `YYYY-MM-DD`, of an instant in a time zone, such as the store's. */
export function localDate(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(instant)
  const part = (type: string) => parts.find((each) => each.type === type)?.value ?? ""
  return `${part("year")}-${part("month")}-${part("day")}`
}

/** The date a number of days after another. */
export function addDays(date: string, days: number) {
  const next = new Date(`${date}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + days)
  return next.toISOString().slice(0, 10)
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "Jan 6" for 2027-01-06. Functions have no Intl, so the month names are written out. */
export const shortDate = (date: string) => `${months[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`

/** A vacation email the app sent: the order it was about, and when Resend took it, in milliseconds. */
export type SentVacationEmail = { orderId: string; orderName: string; sentAt: number }

/** One page of a vacation's emails, newest first, and how many the vacation sent in all. */
export type VacationEmailPage = { total: number; emails: SentVacationEmail[] }

/** How many emails the Vacation page lists at a time. */
export const vacationEmailsPerPage = 25
