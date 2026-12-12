import { addDays, parseVacation, shortDate, vacationPhase } from "../../../shared/vacation"
import {
  BuyerJourneyStep,
  type CartValidationsGenerateRunInput,
  type CartValidationsGenerateRunResult
} from "../generated/api"

/**
 * While the store is away with orders paused, closes checkout until the day after its last day away. Every way of
 * ordering online runs this rule: the cart, Buy it now, Shop Pay and links to saved carts. Carts with nothing to
 * ship, such as gift cards and digital products, still check out. Shopify also runs it when items are added to or
 * removed from the cart, and an error there stops the change, so the cart stays open.
 */
export function cartValidationsGenerateRun(input: CartValidationsGenerateRunInput): CartValidationsGenerateRunResult {
  if (input.buyerJourney.step === BuyerJourneyStep.CartInteraction) {
    return { operations: [] }
  }
  const vacation = parseVacation(input.shop.vacation?.jsonValue)
  if (!vacation || vacation.orders !== "pause" || vacationPhase(vacation, input.shop.localTime.date) !== "away") {
    return { operations: [] }
  }
  const ships = input.cart.lines.some(
    ({ merchandise }) => merchandise.__typename === "ProductVariant" && merchandise.requiresShipping
  )
  if (!ships) {
    return { operations: [] }
  }
  const message = `We're away through ${shortDate(vacation.endsOn)}, so checkout is closed. It opens again on ${shortDate(addDays(vacation.endsOn, 1))}.`
  return { operations: [{ validationAdd: { errors: [{ message, target: "$.cart" }] } }] }
}
