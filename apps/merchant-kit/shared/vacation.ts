/**
 * A store's vacation: from `startsOn` through `endsOn` the store is away, and orders placed then ship on `shipsOn`.
 * Each is a calendar date, `YYYY-MM-DD`, in the store's time zone. The Vacation page saves it as JSON in the shop
 * metafield below; the delivery customization function, the sync Worker and the theme read it. See docs/vacation.md.
 */
export type Vacation = { startsOn: string; endsOn: string; shipsOn: string }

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

/** What's wrong with a vacation's dates, by field. ISO dates compare in order as strings. */
export type VacationErrors = Partial<Record<keyof Vacation, "missing" | "beforeStart" | "notAfterEnd">>

export function vacationErrors(vacation: Partial<Vacation>): VacationErrors {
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

/** The vacation a metafield holds, or null when it holds none or its dates don't make sense. */
export function parseVacation(value: unknown): Vacation | null {
  if (typeof value !== "object" || value === null) {
    return null
  }
  const vacation: Partial<Vacation> = {
    startsOn: "startsOn" in value && typeof value.startsOn === "string" ? value.startsOn : undefined,
    endsOn: "endsOn" in value && typeof value.endsOn === "string" ? value.endsOn : undefined,
    shipsOn: "shipsOn" in value && typeof value.shipsOn === "string" ? value.shipsOn : undefined
  }
  if (Object.keys(vacationErrors(vacation)).length > 0) {
    return null
  }
  const { startsOn = "", endsOn = "", shipsOn = "" } = vacation
  return { startsOn, endsOn, shipsOn }
}

/** Where a date falls against a vacation: before it, during it, or after its last day. */
export type VacationPhase = "upcoming" | "away" | "over"

export function vacationPhase(vacation: Vacation, date: string): VacationPhase {
  if (date < vacation.startsOn) {
    return "upcoming"
  }
  return date <= vacation.endsOn ? "away" : "over"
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
