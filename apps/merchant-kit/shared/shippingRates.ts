import { currencyPrecision } from "./bundleMoney"
import { canonicalJson } from "./canonicalJson"
import { isRate, maxDays, type Money, type PackageWeight, type Rate } from "./storeFacts"

type Weight = { value: number; unit: string }
/** Google's DefinedRegion.addressRegion support, independent of the merchant's actual destinations.
 * https://developers.google.com/search/docs/appearance/structured-data/shipping-policy
 */
export function supportedShippingRegion(code: string) {
  return /^(?:US-[A-Z]{2}|AU-[A-Z]{2,3}|JP-\d{2})$/.test(code)
}
export type ShippingTier = {
  price: Money
  minValue?: Money | null
  maxValue?: Money | null
  minWeight?: Weight | null
  maxWeight?: Weight | null
  transitTimeMinSeconds?: number | null
  transitTimeMaxSeconds?: number | null
}

function packageWeight(weight: Weight) {
  if (!Number.isFinite(weight.value) || weight.value < 0) {
    return
  }
  switch (weight.unit) {
    case "KILOGRAMS":
      return { unitCode: "KGM", value: weight.value } as const
    case "GRAMS":
      return { unitCode: "KGM", value: weight.value / 1000 } as const
    case "POUNDS":
      return { unitCode: "LBR", value: weight.value } as const
    case "OUNCES":
      return { unitCode: "LBR", value: weight.value / 16 } as const
  }
}

function bounds(tier: ShippingTier, currency: string): Rate | undefined {
  const {
    price,
    minValue,
    maxValue,
    minWeight,
    maxWeight,
    transitTimeMinSeconds: low,
    transitTimeMaxSeconds: high
  } = tier
  if (!price || price.currencyCode !== currency || !isRate(price)) {
    return
  }
  const rate: Rate = { amount: price.amount, currencyCode: currency }
  if (minValue) {
    if (minValue.currencyCode !== currency || !isRate(minValue)) {
      return
    }
    if (Number(minValue.amount) > 0) {
      rate.minOrder = minValue
    }
  }
  if (maxValue) {
    rate.maxOrder = maxValue
  }
  if (minWeight || maxWeight) {
    const min = minWeight && packageWeight(minWeight)
    const max = maxWeight && packageWeight(maxWeight)
    const unitCode = min?.unitCode ?? max?.unitCode
    if (!unitCode || (minWeight && !min) || (maxWeight && !max) || (min && max && min.unitCode !== max.unitCode)) {
      return
    }
    const weight: PackageWeight = { unitCode }
    if (min) {
      weight.minValue = min.value
    }
    if (max) {
      weight.maxValue = max.value
    }
    rate.weight = weight
  }
  if (
    typeof low === "number" &&
    typeof high === "number" &&
    low >= 0 &&
    low <= high &&
    high <= maxDays * 86400 &&
    low % 86400 === 0 &&
    high % 86400 === 0
  ) {
    rate.transit = { min: low / 86400, max: high / 86400 }
  }
  return isRate(rate) ? rate : undefined
}

/** A free-delivery override divides the same option into disjoint ranges. Never round a threshold. */
export function shippingTier(tier: ShippingTier, currency: string, free: Money | null = null): Rate[] {
  const rate = bounds(tier, currency)
  if (!rate) {
    return []
  }
  if (!free) {
    return [rate]
  }
  if (!isRate(free) || free.currencyCode !== currency) {
    return []
  }
  const minimum = Number(free.amount)
  if (rate.maxOrder && Number(rate.maxOrder.amount) < minimum) {
    return [rate]
  }
  if (Number(rate.minOrder?.amount ?? 0) >= minimum) {
    return [{ ...rate, amount: "0" }]
  }
  const digits = currencyPrecision(currency)
  const factor = 10 ** digits
  const units = Math.round(minimum * factor)
  if (!Number.isSafeInteger(units) || units / factor !== minimum) {
    return []
  }
  const paid = { ...rate, maxOrder: { amount: ((units - 1) / factor).toFixed(digits), currencyCode: currency } }
  const zero = { ...rate, amount: "0", minOrder: free }
  return [paid, zero].filter(isRate)
}

/** Keep the cheapest rate for identical eligibility. Different weight, amount or currency rules remain distinct. */
export function distinctRates(rates: Rate[]) {
  const choices = new Map<string, Rate>()
  for (const rate of rates) {
    const signature = canonicalJson([
      rate.currencyCode,
      rate.minOrder?.amount ?? null,
      rate.maxOrder?.amount ?? null,
      rate.weight ?? null
    ])
    const existing = choices.get(signature)
    if (!existing || Number(rate.amount) < Number(existing.amount)) {
      choices.set(signature, rate)
    }
  }
  return [...choices.values()]
}
