import { isAmountPack, type Pack } from "./offer"

/** What one pack costs a customer for a product at `unitPrice`, before tax and any other discount. */
export type PackPrice = { pack: Pack; each: number; total: number; saving: number }

/** An amount in whole cents, so the arithmetic below stays exact. */
const toCents = (amount: number) => Math.round(amount * 100)

/**
 * What a pack takes off each item, in cents, as checkout takes it: an amount, never more than the item costs, or a
 * percentage of the item's price rounded down to the cent.
 */
const itemSaving = (pack: Pack, unitCents: number) =>
  isAmountPack(pack) ? Math.min(toCents(pack.amount), unitCents) : Math.floor((unitCents * pack.percent) / 100)

/**
 * Prices each pack for a product, smallest pack first. Checkout takes the saving off each item, so a pack's total is
 * its price per item times its count.
 */
export function packPrices(packs: readonly Pack[], unitPrice: number): PackPrice[] {
  const unit = toCents(unitPrice)
  return [...packs]
    .sort((a, b) => a.quantity - b.quantity)
    .map((pack) => {
      const each = unit - itemSaving(pack, unit)
      return {
        pack,
        each: each / 100,
        total: (each * pack.quantity) / 100,
        saving: ((unit - each) * pack.quantity) / 100
      }
    })
}
