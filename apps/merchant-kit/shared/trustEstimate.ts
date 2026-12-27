import type { StoreFacts } from "./storeFacts"
import { restrictedShipping } from "./trustSignalValues"
import type { Vacation } from "./vacation"

const iso = (date: Date) => date.toISOString().slice(0, 10)
const advance = (date: Date) => date.setUTCDate(date.getUTCDate() + 1)
const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" })
export function shopClock(now: Date, zone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: zone
  }).formatToParts(now)
  const get = (type: string) => parts.find((part) => part.type === type)?.value
  return get("year") + "-" + get("month") + "-" + get("day") + "T" + get("hour") + ":" + get("minute")
}

/** Local dates are calendar days, never elapsed 24-hour periods across daylight saving changes. */
export function estimate(
  facts: StoreFacts | undefined,
  vacation: Vacation | null,
  clock: string,
  country: string,
  locale: string
): { dispatch?: string; shipDay?: string; arrival?: string; countdown?: string } {
  const shipping = facts?.shipping
  const [date, time] = clock.split("T")
  if (
    (facts?.closures.length ?? 0) > 50 ||
    !shipping?.cutoff ||
    !shipping.days?.length ||
    shipping.fulfillmentDays === undefined ||
    !time
  ) {
    return {}
  }
  const days = shipping.days
  const closures = [...(facts?.closures ?? []), ...(vacation ? [vacation] : [])]
  const away = vacation && vacation.startsOn <= date && date <= vacation.endsOn
  if (away && vacation.orders === "pause") {
    return {}
  }
  const closed = (day: string) => closures.some((c) => c.startsOn <= day && day < (c.shipsOn ?? c.endsOn + "Z"))
  const ships = (day: Date) => days.some((name) => name === weekday.format(day)) && !closed(iso(day))
  const current = new Date(date + "T12:00:00Z")
  if (!Number.isFinite(current.getTime())) {
    return {}
  }
  const open = ships(current) && time < shipping.cutoff
  const minutes = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5))
  const remaining = minutes(shipping.cutoff) - minutes(time)
  let handling = shipping.fulfillmentDays
  const promised = closures
    .filter((c) => c.startsOn <= date && date <= c.endsOn && c.shipsOn)
    .map((c) => c.shipsOn)
    .sort()
    .at(-1)
  if (promised) {
    current.setTime(Date.parse(promised + "T12:00:00Z"))
    handling = 0
  } else if (!open) {
    advance(current)
  }
  // Liquid can examine at most 50 dates, including today and the dispatch date.
  for (let i = !promised && !open ? 1 : 0; i < 50; i++, advance(current)) {
    if (!ships(current)) {
      continue
    }
    if (handling-- > 0) {
      continue
    }
    const format = (day: Date) => day.toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC" })
    const dispatch = iso(current)
    const shipDay =
      !promised && (current.getTime() - Date.parse(date + "T12:00:00Z")) / 86400000 < 7
        ? current.toLocaleDateString(locale, { weekday: "long", timeZone: "UTC" })
        : format(current)
    const matching = shipping.zones.filter((zone) => zone.countries.includes(country))
    const transit =
      country && shipping.zones.length <= 50 && matching.length === 1 && !restrictedShipping(matching[0])
        ? matching[0].transit
        : undefined
    const countdown =
      open && shipping.fulfillmentDays === 0
        ? (remaining >= 60 ? Math.floor(remaining / 60) + "h " : "") + String(remaining % 60) + "m"
        : undefined
    const result = { dispatch, shipDay, countdown }
    if (!transit || transit.min < 0 || transit.min > transit.max) {
      return result
    }
    const arrived = new Date(current)
    let start = transit.min === 0 ? format(current) : ""
    let count = 0
    for (let j = 0; j < 49 && count < transit.max; j++) {
      advance(arrived)
      if (
        arrived.getUTCDay() % 6 === 0 ||
        facts?.closures.some((c) => c.startsOn <= iso(arrived) && iso(arrived) <= c.endsOn)
      ) {
        continue
      }
      count++
      if (count === transit.min) {
        start = format(arrived)
      }
    }
    return {
      ...result,
      arrival:
        count === transit.max && start
          ? start + (transit.min === transit.max ? "" : " – " + format(arrived))
          : undefined
    }
  }
  return {}
}
