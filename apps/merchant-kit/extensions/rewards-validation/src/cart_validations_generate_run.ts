import {
  productTier,
  countsTowardTiers,
  giftsFor,
  maxTiers,
  parseValidationConfig,
  tierCents,
  tierFor,
  toCents,
  type ValidationTier
} from "../../../shared/rewardsCheckout"
import {
  BuyerJourneyStep,
  type CartInput,
  type CartValidationsGenerateRunResult,
  type ValidationError
} from "../generated/api"

type Cart = CartInput["cart"]
type CartLine = Cart["lines"][number]

const productOf = (line: CartLine) =>
  line.merchandise.__typename === "ProductVariant" ? line.merchandise.product : null

/** The custom gift a shopper chose for the tier at this index, from the attribute its input variable names. */
const customGiftAt = (cart: Cart, index: number) =>
  [
    cart.custom1,
    cart.custom2,
    cart.custom3,
    cart.custom4,
    cart.custom5,
    cart.custom6,
    cart.custom7,
    cart.custom8,
    cart.custom9,
    cart.custom10
  ][index]?.value || null

/**
 * How much discounts take off a line, in cents. The Rewards discount makes a gift free; another discount that does is
 * as good. Telling them apart would mean reading each discount's metafield, which the input query can't afford.
 */
const lineDiscount = (line: CartLine) =>
  line.discountAllocations.reduce((sum, allocation) => sum + toCents(allocation.discountedAmount.amount), 0)

/** A gift named as "the free … gift", so plural names such as Point Protectors read well. */
const theGift = (name: string) => `the free ${name} gift`

const giftName = (line: CartLine) =>
  line.merchandise.__typename === "ProductVariant" ? theGift(line.merchandise.product.title) : "a free gift"

/** The message for a gift the cart no longer earns. */
const noLonger = (gift: string) => `Your cart no longer qualifies for ${gift}. Remove the gift to check out.`

/** The steps checkout is checked at. The cart itself is never stopped, so a shopper can always change it. */
const checkedSteps = new Set<BuyerJourneyStep | null | undefined>([
  BuyerJourneyStep.CheckoutInteraction,
  BuyerJourneyStep.CheckoutCompletion
])

/**
 * The Rewards checkout rule: stops checkout when a gift no longer earns its place. A gift line must be for a gift
 * that's on, in a tier the cart reaches, one unit, and free, which the Rewards discount decides with the dates and the
 * customer rules. A custom gift's cart attribute must name a gift that's on and in stock, in a tier the cart reaches,
 * within the dates, for a customer the rules allow. A tier outside its own dates offers no gifts in its settings. The
 * storefront removes such gifts itself; this is the backstop.
 */
export function cartValidationsGenerateRun(input: CartInput): CartValidationsGenerateRunResult {
  const config = parseValidationConfig(input.validation.metafield?.jsonValue)
  if (!config || !checkedSteps.has(input.buyerJourney.step)) {
    return { operations: [] }
  }
  const { cart } = input
  const tierOf = (line: CartLine) =>
    productTier(
      config.tiers,
      line.reward?.value,
      line.merchandise.__typename === "ProductVariant" ? line.merchandise.id : null
    )
  const inactive = config.tiers
    .filter((tier) => tier.inactive?.length)
    .map((tier) => ({ ...tier, products: tier.inactive ?? [] }))
  const tags = cart.buyerIdentity?.customer?.tagged ?? []
  const giftsEarned = giftsFor(config, tags) && input.shop.localTime.inDates
  const rate = Number(input.presentmentCurrencyRate)
  const currency = cart.cost.subtotalAmount.currencyCode
  const subtotal = cart.lines
    .filter((line) => tierOf(line) === null && countsTowardTiers(config.counting, productOf(line)))
    .reduce((sum, line) => sum + toCents(line.cost.subtotalAmount.amount), 0)
  /** Whether the cart earns a tier's gift: the gifts' rules, the tier's own rule, and its amount. */
  const earns = (tier: ValidationTier) =>
    giftsEarned && tierFor(tier, tags) && subtotal >= tierCents(tier, currency, rate)

  const errors: ValidationError[] = []
  const stop = (message: string) => errors.push({ message, target: "$.cart" })

  const claimed = new Set<string>()
  const duplicate = () => stop("Choose one gift per tier. Return to your cart and remove the extra gift.")
  for (const line of cart.lines) {
    const tierId = tierOf(line)
    if (tierId === null) {
      if (
        inactive.length &&
        line.merchandise.__typename === "ProductVariant" &&
        productTier(inactive, line.reward?.value, line.merchandise.id)
      ) {
        stop(noLonger(giftName(line)))
      }
      continue
    }
    // The Rewards discount checks the dates and the customer rule too, but saying so here names the real reason.
    const tier = config.tiers.find(({ id }) => id === tierId)
    const name = giftName(line)
    if (!tier || !earns(tier)) {
      stop(noLonger(name))
    } else if (claimed.has(tierId)) {
      duplicate()
    } else if (line.quantity > 1) {
      stop(`Change the quantity of ${name} to 1 to check out.`)
    } else if (lineDiscount(line) < toCents(line.cost.subtotalAmount.amount)) {
      stop(`Your discount code doesn't combine with ${name}. Remove the gift or the code to check out.`)
    } else {
      claimed.add(tierId)
    }
  }

  config.tiers.slice(0, maxTiers).forEach((tier, index) => {
    const chosen = customGiftAt(cart, index)
    if (chosen === null || (!tier.customGifts.includes(chosen) && !tier.inactiveCustom?.includes(chosen))) {
      return
    }
    if (!tier.customGifts.includes(chosen) || !earns(tier)) {
      stop(noLonger("your chosen gift"))
    } else if (claimed.has(tier.id)) {
      duplicate()
    }
  })

  return errors.length > 0 ? { operations: [{ validationAdd: { errors } }] } : { operations: [] }
}
