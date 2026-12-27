import { currencyPrecision, bundleUnits } from "../../../shared/bundleMoney"
import {
  isAmountPack,
  type OfferConfig,
  type Pack,
  type PackCount,
  packFor,
  parseOfferConfig
} from "../../../shared/offer"
import { bundleGift } from "../../../shared/rewardsCheckout"
import {
  type CartInput,
  type CartLinesDiscountsGenerateRunResult,
  DiscountClass,
  type ProductDiscountCandidate,
  ProductDiscountSelectionStrategy
} from "../generated/api"

type CartLine = CartInput["cart"]["lines"][number]
type Variant = Extract<CartLine["merchandise"], { __typename: "ProductVariant" }>
type CoveredProduct = Variant["product"]

/** An offer covers a product in an included collection or picked itself, unless an exclusion names it. */
const covers = (offer: OfferConfig, product: CoveredProduct) =>
  (product.inIncludedCollection || offer.includeProductIds.includes(product.id)) &&
  !product.inExcludedCollection &&
  !offer.excludeProductIds.includes(product.id)

/** The lines that count toward a pack together share a key. */
const countKey: Record<PackCount, (variant: Variant) => string> = {
  variant: (variant) => variant.id,
  product: (variant) => variant.product.id,
  offer: () => "offer"
}

/**
 * What a pack takes off each item and how checkout names it. An amount is in the store's currency, so it's converted
 * to the cart's currency at the rate checkout uses, to the cart currency’s minor unit.
 */
function packDiscount(
  pack: Pack,
  rate: number,
  currencyCode: string
): Pick<ProductDiscountCandidate, "message" | "value"> {
  if (isAmountPack(pack)) {
    const precision = currencyPrecision(currencyCode)
    const scale = 10 ** precision
    const amount = (bundleUnits(pack.amount * rate, scale) / scale).toFixed(precision)
    return {
      message: `Buy ${pack.quantity}, save ${amount} ${currencyCode} each`,
      value: { fixedAmount: { amount, appliesToEachItem: true } }
    }
  }
  return {
    message: `Buy ${pack.quantity}, save ${pack.percent}%`,
    value: { percentage: { value: String(pack.percent) } }
  }
}

/**
 * Bundle and save: counts the cart lines the offer covers, per variant, per product or all together as the offer
 * says, and takes the discount of the biggest pack each count reaches off the lines in that count. A Rewards gift's
 * line, verified against Rewards settings, never counts, so a free gift never completes a pack.
 */
export function cartLinesDiscountsGenerateRun(input: CartInput): CartLinesDiscountsGenerateRunResult {
  const offer = parseOfferConfig(input.discount.metafield?.jsonValue)
  if (!offer || !input.discount.discountClasses.includes(DiscountClass.Product)) {
    return { operations: [] }
  }

  const groups = new Map<string, { count: number; lineIds: string[] }>()
  for (const line of input.cart.lines) {
    if (
      line.merchandise.__typename !== "ProductVariant" ||
      (line.quantity === 1 && bundleGift(input.shop?.rewards?.jsonValue, line.reward?.value, line.merchandise.id)) ||
      !covers(offer, line.merchandise.product)
    ) {
      continue
    }
    const key = countKey[offer.count](line.merchandise)
    const group = groups.get(key) ?? { count: 0, lineIds: [] }
    group.count += line.quantity
    group.lineIds.push(line.id)
    groups.set(key, group)
  }

  const rate = Number(input.presentmentCurrencyRate)
  const { currencyCode } = input.cart.cost.subtotalAmount
  const candidates: ProductDiscountCandidate[] = []
  for (const { count, lineIds } of groups.values()) {
    const pack = packFor(offer.packs, count)
    if (!pack) {
      continue
    }
    candidates.push({ ...packDiscount(pack, rate, currencyCode), targets: lineIds.map((id) => ({ cartLine: { id } })) })
  }

  if (candidates.length === 0) {
    return { operations: [] }
  }
  return {
    operations: [{ productDiscountsAdd: { candidates, selectionStrategy: ProductDiscountSelectionStrategy.All } }]
  }
}
