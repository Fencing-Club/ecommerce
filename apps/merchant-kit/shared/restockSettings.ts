// How a shop paces back-in-stock alerts, and the limits on each setting, which the Back in stock page checks as staff
// type and the Worker checks again. See docs/back-in-stock.md.

export type RestockSettings = {
  enabled: boolean
  /** The fewest units for sale before alerts go out. */
  minimumStock: number
  /** Shoppers emailed per unit for sale in each round, or null to email everyone waiting at once. */
  alertsPerUnit: number | null
  hoursBetweenRounds: number
}

/** How a shop sends alerts until staff change it: to everyone waiting, as soon as one unit is for sale. */
export const defaultRestockSettings: RestockSettings = {
  enabled: true,
  minimumStock: 1,
  alertsPerUnit: null,
  hoursBetweenRounds: 24
}

export const restockLimits = {
  minimumStock: { min: 1, max: 10_000 },
  alertsPerUnit: { min: 0.1, max: 100 },
  hoursBetweenRounds: { min: 1, max: 168 }
} as const

const isWholeNumber = (value: unknown, { min, max }: { min: number; max: number }): value is number =>
  Number.isInteger(value) && Number(value) >= min && Number(value) <= max

export const isValidMinimumStock = (value: unknown): value is number => isWholeNumber(value, restockLimits.minimumStock)

export const isValidHoursBetweenRounds = (value: unknown): value is number =>
  isWholeNumber(value, restockLimits.hoursBetweenRounds)

export const isValidAlertsPerUnit = (value: unknown): value is number | null =>
  value === null ||
  (typeof value === "number" && value >= restockLimits.alertsPerUnit.min && value <= restockLimits.alertsPerUnit.max)

/** Settings as the Back in stock page sends them, or null when any is missing or out of range. */
export function parseRestockSettings(input: unknown): RestockSettings | null {
  if (typeof input !== "object" || input === null) {
    return null
  }
  const field = (key: keyof RestockSettings): unknown => Reflect.get(input, key)
  const [enabled, minimumStock, alertsPerUnit, hoursBetweenRounds] = [
    field("enabled"),
    field("minimumStock"),
    field("alertsPerUnit"),
    field("hoursBetweenRounds")
  ]
  if (
    typeof enabled !== "boolean" ||
    !isValidMinimumStock(minimumStock) ||
    !isValidAlertsPerUnit(alertsPerUnit) ||
    !isValidHoursBetweenRounds(hoursBetweenRounds)
  ) {
    return null
  }
  return { enabled, minimumStock, alertsPerUnit, hoursBetweenRounds }
}
