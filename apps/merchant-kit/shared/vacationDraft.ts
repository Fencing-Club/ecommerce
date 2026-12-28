// The Vacation page's form: what staff are editing, its errors, and the vacation it saves. See docs/vacation.md.
import {
  addDays,
  isIsoDate,
  maxNoticeDays,
  parseVacation,
  type Vacation,
  vacationErrors,
  type VacationOrders
} from "./vacation"
import { dispatchConflict } from "./vacationDispatch"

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
  if (field === "endsOn" && isIsoDate(value) && !draft.shipsOn && value < "9999-12-31") {
    next.shipsOn = addDays(value, 1)
  }
  return next
}

export type DraftError =
  | "missing"
  | "past"
  | "beforeStart"
  | "notAfterEnd"
  | "days"
  | "link"
  | "message"
  | "closed"
  | "locked"
  | "range"
export type DraftErrors = Partial<Record<DateField | "daysBefore" | "link" | "message", DraftError>>

const noticeDays = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : Number.NaN)

/**
 * What's wrong with the form, by field. A new first day can't be in the past; a saved one that has passed stays, since
 * the vacation has started. While orders are paused nothing ships, so the ship date isn't checked.
 */
export function draftErrors(
  draft: Draft,
  { today, savedStart, storeFacts }: { today: string; savedStart?: string; storeFacts?: unknown }
) {
  const errors: DraftErrors = vacationErrors(draft)
  if (draft.orders === "pause") {
    delete errors.shipsOn
  } else if (!errors.shipsOn && dispatchConflict(draft.shipsOn, storeFacts)) {
    errors.shipsOn = "closed"
  }
  if (!errors.startsOn && draft.startsOn < today && draft.startsOn !== savedStart) {
    errors.startsOn = "past"
  }
  if (savedStart && savedStart <= today && draft.startsOn !== savedStart) {
    errors.startsOn = "locked"
  }
  if (!errors.endsOn && draft.endsOn < today) {
    errors.endsOn = "past"
  }
  if (draft.endsOn === "9999-12-31") {
    errors.endsOn = "range"
  }
  if (draft.message.trim().length > 140) {
    errors.message = "message"
  }
  if (!validLink(draft.link.trim())) {
    errors.link = "link"
  }
  const days = noticeDays(draft.daysBefore)
  if (!(days >= 0 && days <= maxNoticeDays)) {
    errors.daysBefore = "days"
  }
  return errors
}

/** The vacation a checked form saves, in the store's time zone. While orders are paused they ship the day after. */
export function vacationOf(draft: Draft, timeZone: string): Vacation | null {
  if (!isIsoDate(draft.endsOn) || draft.endsOn === "9999-12-31") {
    return null
  }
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

function validLink(value: string) {
  if (!value) {
    return true
  }
  if (value.length > 2048 || /[\s\\]/.test(value) || Array.from(value).some((char) => char.charCodeAt(0) < 32)) {
    return false
  }
  if (value.startsWith("/")) {
    return !value.startsWith("//")
  }
  if (!/^https:\/\/[^/]/i.test(value) || !URL.canParse(value)) {
    return false
  }
  const url = new URL(value)
  return !url.username && !url.password
}

/** Accept only the editable fields. Store identity, time zone and current date come from Shopify. */
export function readDraft(input: unknown): Draft | null {
  if (!input || typeof input !== "object") {
    return null
  }
  if (
    !(
      "orders" in input &&
      (input.orders === "keep" || input.orders === "pause") &&
      "email" in input &&
      typeof input.email === "boolean" &&
      "startsOn" in input &&
      typeof input.startsOn === "string" &&
      "endsOn" in input &&
      typeof input.endsOn === "string" &&
      "shipsOn" in input &&
      typeof input.shipsOn === "string" &&
      "message" in input &&
      typeof input.message === "string" &&
      "link" in input &&
      typeof input.link === "string" &&
      "daysBefore" in input &&
      typeof input.daysBefore === "string"
    )
  ) {
    return null
  }
  const { orders, email, startsOn, endsOn, shipsOn, message, link, daysBefore } = input
  return { orders, email, startsOn, endsOn, shipsOn, message, link, daysBefore }
}
