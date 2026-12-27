// How a shop paces back-in-stock alerts, and the limits on each setting, which the Back in stock page checks as staff
// type and the Worker checks again. See docs/back-in-stock.md.

export type RestockSettings = {
  enabled: boolean
  review?: boolean
  minimums?: Record<string, number>
  markets?: Record<string, string>
  /** The fewest units for sale before alerts go out. */
  minimumStock: number
  /** Shoppers emailed per unit for sale in each round, or null to email everyone waiting at once. */
  alertsPerUnit: number | null
  hoursBetweenRounds: number
}

/** How a shop sends alerts until staff change it: to everyone waiting, as soon as one unit is for sale. */
export const defaultRestockSettings: RestockSettings = {
  enabled: true,
  review: false,
  minimums: {},
  markets: {},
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
  const review = field("review") ?? false
  const minimums = field("minimums") ?? {}
  const markets = field("markets") ?? {}
  if (
    typeof review !== "boolean" ||
    !validMap<number>(
      minimums,
      (id, n) => /^gid:\/\/shopify\/ProductVariant\/\d+$/.test(id) && isValidMinimumStock(n)
    ) ||
    !validMap<string>(
      markets,
      (key, name) =>
        /^[A-Z]{2}$/.test(key) && typeof name === "string" && /^gid:\/\/shopify\/Location\/[1-9]\d*$/.test(name)
    ) ||
    new Set(Object.values(markets)).size !== Object.keys(markets).length
  ) {
    return null
  }
  return { enabled, minimumStock, alertsPerUnit, hoursBetweenRounds, review, minimums, markets }
}

function validMap<T>(value: unknown, check: (key: string, v: unknown) => boolean): value is Record<string, T> {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.entries(value).every(([key, v]) => check(key, v))
  )
}

export function roundLimit(stock: number | null, minimum: number, pace: number | null, waiting: number) {
  if (stock === null || stock < minimum) {
    return 0
  }
  return pace === null ? waiting : Math.min(waiting, Math.floor(stock * pace))
}

export type Level = {
  location: { id?: string; name: string; fulfillsOnlineOrders: boolean }
  quantities: { quantity: number }[]
}
export function marketStock(stock: number | null, levels: Level[], location?: string) {
  if (stock === null || !Number.isFinite(stock)) {
    return null
  }
  if (!location) {
    return stock
  }
  const matches = levels.filter((l) => l.location.id === location && l.location.fulfillsOnlineOrders)
  const quantity = matches[0]?.quantities[0]?.quantity
  if (matches.length !== 1 || !Number.isFinite(quantity)) {
    return null
  }
  return Math.max(0, quantity)
}
