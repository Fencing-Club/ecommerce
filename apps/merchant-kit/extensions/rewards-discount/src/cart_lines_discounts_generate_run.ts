import { parseDiscountConfig, qualifies, toCents } from "../../../shared/rewardsCheckout"
import {
  type CartInput,
  type CartLinesDiscountsGenerateRunResult,
  DiscountClass,
  type ProductDiscountCandidate,
  ProductDiscountSelectionStrategy
} from "../generated/api"

type CartLine = CartInput["cart"]["lines"][number]

/** A gift's cart line carries its tier's ID in the `_reward` line property. */
const tierOf = (line: CartLine) => line.reward?.value ?? null

/** Gifts ship with the order, so gift cards don't count toward them. */
const isGiftCard = (line: CartLine) =>
  line.merchandise.__typename === "ProductVariant" && line.merchandise.product.isGiftCard

/**
 * Rewards: for each gift tier the cart reaches, makes one unit of the first gift line for that tier free. A cart
 * reaches a tier with its subtotal before discounts, leaving out gift lines and gift cards, converted to the cart's currency at
 * checkout's rate. The customer rule and the one gift order per customer come from the customer's tags.
 */
export function cartLinesDiscountsGenerateRun(input: CartInput): CartLinesDiscountsGenerateRunResult {
  const config = parseDiscountConfig(input.discount.metafield?.jsonValue)
  if (!config || !input.discount.discountClasses.includes(DiscountClass.Product)) {
    return { operations: [] }
  }
  const customer = input.cart.buyerIdentity?.customer
  if (!qualifies(config.match, customer?.inRule ?? false) || customer?.limited) {
    return { operations: [] }
  }

  const { lines } = input.cart
  const subtotal = lines
    .filter((line) => tierOf(line) === null && !isGiftCard(line))
    .reduce((sum, line) => sum + toCents(line.cost.subtotalAmount.amount), 0)
  const rate = Number(input.presentmentCurrencyRate)

  const candidates: ProductDiscountCandidate[] = []
  for (const tier of config.tiers) {
    if (subtotal < toCents(tier.minimum, rate)) {
      continue
    }
    const gift = lines.find(
      (line) =>
        tierOf(line) === tier.id &&
        line.merchandise.__typename === "ProductVariant" &&
        tier.variantIds.includes(line.merchandise.id)
    )
    if (gift) {
      candidates.push({
        targets: [{ cartLine: { id: gift.id, quantity: 1 } }],
        value: { percentage: { value: "100" } }
      })
    }
  }

  if (candidates.length === 0) {
    return { operations: [] }
  }
  return {
    operations: [{ productDiscountsAdd: { candidates, selectionStrategy: ProductDiscountSelectionStrategy.All } }]
  }
}
