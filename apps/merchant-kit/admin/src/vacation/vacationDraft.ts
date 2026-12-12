// The Vacation page's form: what staff are editing, its errors, and the vacation it saves. See docs/vacation.md.
import {
  addDays,
  isIsoDate,
  maxNoticeDays,
  parseVacation,
  type Vacation,
  vacationErrors,
  type VacationOrders
} from "../../../shared/vacation"

export type Draft = {
  startsOn: string
  endsOn: string
  shipsOn: string
  orders: VacationOrders
  message: string
  link: string
  /** The Start showing field's text, a whole number of days once it's checked. */
  daysBefore: string
  email: boolean
}

export type DateField = "startsOn" | "endsOn" | "shipsOn"

export const emptyDraft: Draft = {
  startsOn: "",
  endsOn: "",
  shipsOn: "",
  orders: "keep",
  message: "",
  link: "",
  daysBefore: "7",
  email: true
}

/** The form for a saved vacation, or a blank one. */
export function draftOf(vacation: Vacation | null): Draft {
  if (!vacation) {
    return emptyDraft
  }
  const { startsOn, endsOn, shipsOn, orders, notice, email } = vacation
  return { startsOn, endsOn, shipsOn, orders, ...notice, daysBefore: String(notice.daysBefore), email }
}

export const sameDraft = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b)

/**
 * The form with one date changed. Most stores ship the day they're back, so the last day away suggests the next day
 * as the ship date until staff pick one.
 */
export function withDate(draft: Draft, field: DateField, value: string): Draft {
  const next = { ...draft, [field]: value }
  if (field === "endsOn" && isIsoDate(value) && !draft.shipsOn) {
    next.shipsOn = addDays(value, 1)
  }
  return next
}

export type DraftError = "missing" | "past" | "beforeStart" | "notAfterEnd" | "days"
export type DraftErrors = Partial<Record<DateField | "daysBefore", DraftError>>

const noticeDays = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : Number.NaN)

/**
 * What's wrong with the form, by field. A new first day can't be in the past; a saved one that has passed stays, since
 * the vacation has started. While orders are paused nothing ships, so the ship date isn't checked.
 */
export function draftErrors(draft: Draft, { today, savedStart }: { today: string; savedStart?: string }) {
  const errors: DraftErrors = vacationErrors(draft)
  if (draft.orders === "pause") {
    delete errors.shipsOn
  }
  if (!errors.startsOn && draft.startsOn < today && draft.startsOn !== savedStart) {
    errors.startsOn = "past"
  }
  const days = noticeDays(draft.daysBefore)
  if (!(days >= 0 && days <= maxNoticeDays)) {
    errors.daysBefore = "days"
  }
  return errors
}

/** The vacation a checked form saves, in the store's time zone. While orders are paused they ship the day after. */
export function vacationOf(draft: Draft, timeZone: string): Vacation | null {
  return parseVacation({
    version: 1,
    startsOn: draft.startsOn,
    endsOn: draft.endsOn,
    shipsOn: draft.orders === "pause" ? addDays(draft.endsOn, 1) : draft.shipsOn,
    timeZone,
    orders: draft.orders,
    notice: { daysBefore: noticeDays(draft.daysBefore), message: draft.message, link: draft.link },
    email: draft.email
  })
}

/**
 * The vacation ended today: its last day becomes yesterday, so the page can still say how it went. Ended on its first
 * day, nothing's left to keep, so it's null.
 */
export function endedToday(vacation: Vacation, today: string): Vacation | null {
  return today > vacation.startsOn ? { ...vacation, endsOn: addDays(today, -1) } : null
}
