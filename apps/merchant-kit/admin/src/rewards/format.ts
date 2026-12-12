import type { I18n } from "../adminApi"

/** The words and formats every part of the Rewards page shares, in the admin user's language. */
export type Format = {
  t: I18n["translate"]
  /** An amount in the store's currency. */
  money(amount: number): string
  /** A UTC time as a date and time in the store's time zone, such as "Dec 1, 2026, 12:00 AM". */
  dateTime(time: string): string
  /** A UTC time as a date in the store's time zone, such as "Dec 1, 2026". */
  date(time: string): string
  /** Items joined with "or", such as "Journal, Point Protectors, or Club Socks". */
  or(items: readonly string[]): string
  /** Items joined with "and". */
  and(items: readonly string[]): string
  /** Items joined with "or" or "and", in parts, so each item can be drawn as a link. */
  listParts: I18n["listParts"]
  /** A zone's countries: one to three named, or how many past that. */
  countries(codes: readonly string[]): string
  /** The store's time zone by name, such as "Pacific Time". */
  timeZoneName: string
  /** A half-hour time of day, such as "12:30 AM", from "00:30". */
  timeOfDay(time: string): string
}

export function createFormat(i18n: I18n, currency: string, timeZone: string): Format {
  const t = i18n.translate
  const zoneName =
    new Intl.DateTimeFormat(undefined, { timeZone, timeZoneName: "longGeneric" })
      .formatToParts(new Date())
      .find((part) => part.type === "timeZoneName")?.value ?? timeZone
  return {
    t,
    money: (amount) => i18n.formatCurrency(amount, { currency }),
    dateTime: (time) => i18n.formatDate(new Date(time), { dateStyle: "medium", timeStyle: "short", timeZone }),
    date: (time) => i18n.formatDate(new Date(time), { dateStyle: "medium", timeZone }),
    or: (items) => i18n.formatList(items, "disjunction"),
    and: (items) => i18n.formatList(items, "conjunction"),
    listParts: i18n.listParts,
    countries: (codes) => {
      if (codes.includes("*")) {
        return t("rewards.freeShipping.restOfWorld")
      }
      return codes.length > 3
        ? t("rewards.freeShipping.manyCountries", { count: codes.length })
        : i18n.formatList(codes.map(i18n.regionName), "conjunction")
    },
    timeZoneName: zoneName,
    timeOfDay: (time) => {
      const [hour, minute] = time.split(":").map(Number)
      return i18n.formatDate(new Date(Date.UTC(2000, 0, 1, hour, minute)), { timeStyle: "short", timeZone: "UTC" })
    }
  }
}

/** Every half hour of the day, as the time menus offer them. */
export const halfHours = Array.from(
  { length: 48 },
  (_, index) => `${String(Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`
)
