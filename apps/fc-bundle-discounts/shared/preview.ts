import type { Pack } from "./offer"

/** What one pack costs a customer for a product at `unitPrice`, before tax and any other discount. */
export type PackPrice = { pack: Pack; each: number; total: number; saving: number }

const cents = (amount: number) => Math.round(amount * 100) / 100

/**
 * Prices each pack for a product, smallest pack first, as the admin previews them. Checkout rounds the discount on
 * each cart line, so a total there can differ from this by a cent.
 */
export function packPrices(packs: readonly Pack[], unitPrice: number): PackPrice[] {
  return [...packs]
    .sort((a, b) => a.quantity - b.quantity)
    .map((pack) => {
      const full = unitPrice * pack.quantity
      const total = cents(full * (1 - pack.percent / 100))
      return { pack, each: cents(total / pack.quantity), total, saving: cents(full - total) }
    })
}
