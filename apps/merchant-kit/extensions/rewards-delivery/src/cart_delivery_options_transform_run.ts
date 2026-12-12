import { parseDeliveryConfig, qualifies } from "../../../shared/rewardsCheckout"
import type { CartDeliveryOptionsTransformRunResult, CartInput } from "../generated/api"

/**
 * Free shipping's customer rule: hides the free rate, by its name, from customers the rule leaves out. A guest has no
 * tags. The rate's minimum and dates are the rate's own, so this only decides who sees it.
 */
export function cartDeliveryOptionsTransformRun(input: CartInput): CartDeliveryOptionsTransformRunResult {
  const config = parseDeliveryConfig(input.deliveryCustomization.metafield?.jsonValue)
  if (!config || qualifies(config.match, input.cart.buyerIdentity?.customer?.inRule ?? false)) {
    return { operations: [] }
  }
  return {
    operations: input.cart.deliveryGroups.flatMap((group) =>
      group.deliveryOptions
        .filter((option) => option.title === config.rateName)
        .map((option) => ({ deliveryOptionHide: { deliveryOptionHandle: option.handle } }))
    )
  }
}
