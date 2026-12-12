import { parseVacation, shortDate, vacationPhase } from "../../../shared/vacation"
import {
  type CartDeliveryOptionsTransformRunResult,
  type CartInput,
  DeliveryMethod,
  type Operation
} from "../generated/api"

/** What each way of delivering adds to its name while the store is away: when the parcel leaves or can be collected. */
const waitWords: Partial<Record<DeliveryMethod, string>> = {
  [DeliveryMethod.Shipping]: "ships",
  [DeliveryMethod.PickupPoint]: "ships",
  [DeliveryMethod.PickUp]: "ready",
  [DeliveryMethod.Local]: "from"
}

/**
 * While the store is away and still taking orders, renames each delivery option to say when the order goes out:
 * "Ground Advantage, ships Jan 6", "Pick up in store, ready Jan 6". Checkout puts the carrier's name in front. Prices
 * stay as they are. When orders are paused, the checkout rule stops the order instead (see vacation-checkout).
 */
export function cartDeliveryOptionsTransformRun(input: CartInput): CartDeliveryOptionsTransformRunResult {
  const vacation = parseVacation(input.shop.vacation?.jsonValue)
  if (!vacation || vacation.orders !== "keep" || vacationPhase(vacation, input.shop.localTime.date) !== "away") {
    return { operations: [] }
  }
  const shipsOn = shortDate(vacation.shipsOn)
  const operations: Operation[] = input.cart.deliveryGroups.flatMap((group) =>
    group.deliveryOptions.flatMap((option) => {
      const words = waitWords[option.deliveryMethodType]
      return option.title && words
        ? [
            {
              deliveryOptionRename: {
                deliveryOptionHandle: option.handle,
                title: `${option.title}, ${words} ${shipsOn}`
              }
            }
          ]
        : []
    })
  )
  return { operations }
}
