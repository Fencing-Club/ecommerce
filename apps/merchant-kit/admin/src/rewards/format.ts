import { localTime } from "../../../shared/rewards"
import type { I18n } from "../adminApi"

/** The words and formats every part of the Rewards page shares, in the admin user's language. */
export type Format = {
  t: I18n["translate"]
  /** An amount in the store's currency. */
  money(amount: number): string
  /** An amount in another currency, such as "CA$250.00". */
  moneyIn(amount: number, currency: string): string
  /** A currency's name, such as "Canadian Dollar". */
  currencyName(currency: string): string
  /** A currency's symbol, for its amount fields, such as "CA$". */
  currencySymbol(currency: string): string
  /** A UTC time as a date and time in the store's time zone, such as "Dec 1, 2026, 12:00 AM". */
  dateTime(time: string): string
  /** A UTC time as a date in the store's time zone, such as "Dec 1, 2026". */
  date(time: string): string
  /** A date without its year when it's this year, such as "Dec 24". */
  shortDate(time: string, now?: number): string
  /** Two dates as a range, the first without its year when both share one: "Jan 5 to Jan 31, 2027". */
  dateRange(start: string, end: string): string
  /** Items joined with "or", such as "Journal, Point Protectors, or Club Socks". */
  or(items: readonly string[]): string
  /** Items joined with "and". */
  and(items: readonly string[]): string
  /** Items joined with commas alone, such as "2 used carrier-calculated shipping, 1 had a gift with no cost". */
  list(items: readonly string[]): string
  /** A whole number, such as "1,200". */
  number(value: number): string
  /** A share as a percentage to one decimal place, such as "4.1%" from 0.041. */
  percent(share: number): string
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
  const year = (time: string | number) => localTime(new Date(time).toISOString(), timeZone).slice(0, 4)
  const monthDay = (time: string) => i18n.formatDate(new Date(time), { month: "short", day: "numeric", timeZone })
  const date = (time: string) => i18n.formatDate(new Date(time), { dateStyle: "medium", timeZone })
  return {
    t,
    money: (amount) => i18n.formatCurrency(amount, { currency }),
    moneyIn: (amount, other) => i18n.formatCurrency(amount, { currency: other }),
    currencyName: (other) => new Intl.DisplayNames(i18n.locale, { type: "currency" }).of(other) ?? other,
    currencySymbol: (other) =>
      new Intl.NumberFormat(i18n.locale, { style: "currency", currency: other })
        .formatToParts(0)
        .find(({ type }) => type === "currency")?.value ?? other,
    dateTime: (time) => i18n.formatDate(new Date(time), { dateStyle: "medium", timeStyle: "short", timeZone }),
    date,
    shortDate: (time, now = Date.now()) => (year(time) === year(now) ? monthDay(time) : date(time)),
    dateRange: (start, end) =>
      t("rewards.dates.range", { start: year(start) === year(end) ? monthDay(start) : date(start), end: date(end) }),
    or: (items) => i18n.formatList(items, { type: "disjunction" }),
    and: (items) => i18n.formatList(items),
    list: (items) => i18n.formatList(items, { type: "unit" }),
    number: (value) => i18n.formatNumber(value),
    percent: (share) =>
      i18n.formatNumber(share, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    listParts: i18n.listParts,
    countries: (codes) => {
      if (codes.includes("*")) {
        return t("rewards.freeShipping.restOfWorld")
      }
      return codes.length > 3
        ? t("rewards.freeShipping.manyCountries", { count: codes.length })
        : i18n.formatList(codes.map((code) => i18n.formatCountry(code)))
    },
    timeZoneName: i18n.formatTimeZone(timeZone),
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
