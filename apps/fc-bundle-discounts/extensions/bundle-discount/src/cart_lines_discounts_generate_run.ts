import { type OfferConfig, type PackCount, packFor, parseOfferConfig } from "../../../shared/offer"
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
 * Bundle and save: counts the cart lines the offer covers, per variant, per product or all together as the offer
 * says, and takes the percentage of the biggest pack each count reaches off the lines in that count.
 */
export function cartLinesDiscountsGenerateRun(input: CartInput): CartLinesDiscountsGenerateRunResult {
  const offer = parseOfferConfig(input.discount.metafield?.jsonValue)
  if (!offer || !input.discount.discountClasses.includes(DiscountClass.Product)) {
    return { operations: [] }
  }

  const groups = new Map<string, { count: number; lineIds: string[] }>()
  for (const line of input.cart.lines) {
    if (line.merchandise.__typename !== "ProductVariant" || !covers(offer, line.merchandise.product)) {
      continue
    }
    const key = countKey[offer.count](line.merchandise)
    const group = groups.get(key) ?? { count: 0, lineIds: [] }
    group.count += line.quantity
    group.lineIds.push(line.id)
    groups.set(key, group)
  }

  const candidates: ProductDiscountCandidate[] = []
  for (const { count, lineIds } of groups.values()) {
    const pack = packFor(offer.packs, count)
    if (!pack) {
      continue
    }
    candidates.push({
      message: `Buy ${pack.quantity}, save ${pack.percent}%`,
      targets: lineIds.map((id) => ({ cartLine: { id } })),
      value: { percentage: { value: String(pack.percent) } }
    })
  }

  if (candidates.length === 0) {
    return { operations: [] }
  }
  return {
    operations: [{ productDiscountsAdd: { candidates, selectionStrategy: ProductDiscountSelectionStrategy.All } }]
  }
}
