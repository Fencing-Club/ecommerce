import { currencyPrecision, bundleUnits } from "./bundleMoney"
import { isAmountPack, type Pack, packFor } from "./offer"

/** What one pack costs a customer for a product at `unitPrice`, before tax and any other discount. */
export type PackPrice = { pack: Pack; each: number; total: number; saving: number }

/** Percentage savings are estimated per item in whole minor units. */
const itemSaving = (pack: Pack, unit: number, scale: number) =>
  isAmountPack(pack) ? Math.min(bundleUnits(pack.amount, scale), unit) : Math.floor((unit * pack.percent) / 100)

/**
 * Prices each pack for a product, smallest pack first. Checkout takes the saving off each item, so a pack's total is
 * its price per item times its count.
 */
export function packPrices(packs: readonly Pack[], unitPrice: number, currency = ""): PackPrice[] {
  const scale = 10 ** currencyPrecision(currency)
  const unit = bundleUnits(unitPrice, scale)
  return [...packs]
    .sort((a, b) => a.quantity - b.quantity)
    .map((pack) => {
      const each = unit - itemSaving(pack, unit, scale)
      return {
        pack,
        each: each / scale,
        total: (each * pack.quantity) / scale,
        saving: ((unit - each) * pack.quantity) / scale
      }
    })
}

/** Use the reached tier's per-item saving for the whole quantity, including units between thresholds. */
export function estimatePack(packs: readonly Pack[], unitPrice: number, quantity: number, currency = "") {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999_999) {
    return undefined
  }
  const reached = packFor(packs, quantity)
  const next = [...packs].sort((a, b) => a.quantity - b.quantity).find((pack) => pack.quantity > quantity)
  const scale = 10 ** currencyPrecision(currency)
  const unit = bundleUnits(unitPrice, scale)
  const saving = reached ? itemSaving(reached, unit, scale) : 0
  return { reached, next, total: ((unit - saving) * quantity) / scale, saving: (saving * quantity) / scale }
}

export function hasLowerSaving(packs: readonly Pack[]) {
  const discounts = [...packs]
    .sort((a, b) => a.quantity - b.quantity)
    .map((pack) => (isAmountPack(pack) ? pack.amount : pack.percent))
  return discounts.some((amount, index) => index > 0 && amount < discounts[index - 1])
}
