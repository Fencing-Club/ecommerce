import { parseVacation, vacationPhase } from "../../../shared/vacation"
import {
  type CartDeliveryOptionsTransformRunResult,
  type CartInput,
  DeliveryMethod,
  type Operation
} from "../generated/api"

/** The ways of delivering that send a parcel, so they wait for the store to come back. Pickup and local delivery don't. */
const shippedMethods = new Set<DeliveryMethod>([DeliveryMethod.Shipping, DeliveryMethod.PickupPoint])

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "Jan 6" for 2027-01-06. Functions have no Intl, so the month names are written out. */
const shortDate = (date: string) => `${months[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`

/**
 * While the store is away, renames each shipping option to say when orders ship: "Ground Advantage, ships Jan 6".
 * Checkout puts the carrier's name in front. Prices and every other option stay as they are.
 */
export function cartDeliveryOptionsTransformRun(input: CartInput): CartDeliveryOptionsTransformRunResult {
  const vacation = parseVacation(input.shop.vacation?.jsonValue)
  if (!vacation || vacationPhase(vacation, input.shop.localTime.date) !== "away") {
    return { operations: [] }
  }
  const shipsOn = shortDate(vacation.shipsOn)
  const operations: Operation[] = input.cart.deliveryGroups.flatMap((group) =>
    group.deliveryOptions
      .filter((option) => option.title && shippedMethods.has(option.deliveryMethodType))
      .map((option) => ({
        deliveryOptionRename: { deliveryOptionHandle: option.handle, title: `${option.title}, ships ${shipsOn}` }
      }))
  )
  return { operations }
}
