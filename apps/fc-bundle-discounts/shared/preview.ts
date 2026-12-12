import { isAmountPack, type Pack } from "./offer"

/** What one pack costs a customer for a product at `unitPrice`, before tax and any other discount. */
export type PackPrice = { pack: Pack; each: number; total: number; saving: number }

/** Rounds to the cent, half up. The epsilon keeps amounts such as 1.005 from rounding down. */
const cents = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100

/**
 * What a pack takes off: a percentage of the pack's price, which checkout rounds to the cent once per cart line, or an
 * amount off each item, never more than the item costs.
 */
const packSaving = (pack: Pack, unitPrice: number) =>
  isAmountPack(pack)
    ? cents(Math.min(pack.amount, unitPrice) * pack.quantity)
    : cents((unitPrice * pack.quantity * pack.percent) / 100)

/**
 * Prices each pack for a product, smallest pack first. The saving is rounded first and the total follows from it, as
 * at checkout. `each` is the total shared out, so with a percentage it can differ from the total by a cent once
 * multiplied back.
 */
export function packPrices(packs: readonly Pack[], unitPrice: number): PackPrice[] {
  return [...packs]
    .sort((a, b) => a.quantity - b.quantity)
    .map((pack) => {
      const saving = packSaving(pack, unitPrice)
      const total = cents(unitPrice * pack.quantity - saving)
      return { pack, each: cents(total / pack.quantity), total, saving }
    })
}
