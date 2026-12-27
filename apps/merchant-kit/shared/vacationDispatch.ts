import { isIsoDate } from "./vacation"

const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

// A vacation date is an explicit dispatch day. Never move it silently to a different day.
// Trust may compute a later estimate when another closure or a non-shipping day intervenes.
export function dispatchConflict(date: string, facts: unknown): boolean {
  if (!facts) {
    return false
  }
  if (!isIsoDate(date) || typeof facts !== "object" || !("version" in facts) || facts.version !== 1) {
    return true
  }
  if ("shipping" in facts && facts.shipping && typeof facts.shipping === "object" && "days" in facts.shipping) {
    const shippingDays = facts.shipping.days
    if (
      Array.isArray(shippingDays) &&
      shippingDays.length &&
      !shippingDays.includes(days[new Date(date + "T12:00:00Z").getUTCDay()])
    ) {
      return true
    }
  }
  if (!("closures" in facts)) {
    return false
  }
  if (!Array.isArray(facts.closures) || facts.closures.length > 50) {
    return true
  }
  return facts.closures.some((closure: unknown) => {
    if (
      !closure ||
      typeof closure !== "object" ||
      !("startsOn" in closure) ||
      !isIsoDate(closure.startsOn) ||
      !("endsOn" in closure) ||
      !isIsoDate(closure.endsOn)
    ) {
      return true
    }
    return (
      closure.startsOn <= date &&
      (date <= closure.endsOn || ("shipsOn" in closure && isIsoDate(closure.shipsOn) && date < closure.shipsOn))
    )
  })
}
