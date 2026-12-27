import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { BuyerJourneyStep, type CartValidationsGenerateRunInput } from "../generated/api"
import { cartValidationsGenerateRun } from "../src/cart_validations_generate_run"

/** The sample cart in tests/inputs, which `shopify app function run` also takes: a store paused until Jan 4. */
const pausedInput = (): CartValidationsGenerateRunInput =>
  JSON.parse(readFileSync(new URL("inputs/paused.json", import.meta.url), "utf8"))

const on = (date: string): CartValidationsGenerateRunInput => {
  const input = pausedInput()
  return { ...input, shop: { ...input.shop, localTime: { date } } }
}

const closed = {
  operations: [
    {
      validationAdd: {
        errors: [{ message: "Checkout for physical items reopens Jan 5.", target: "$.cart" }]
      }
    }
  ]
}

describe("cartValidationsGenerateRun", () => {
  it("closes checkout while the store is away with orders paused", () => {
    expect(cartValidationsGenerateRun(pausedInput())).toEqual(closed)
  })

  it("closes it from the first day away through the last", () => {
    expect(cartValidationsGenerateRun(on("2026-12-24"))).toEqual(closed)
    expect(cartValidationsGenerateRun(on("2027-01-04"))).toEqual(closed)
    expect(cartValidationsGenerateRun(on("2026-12-23"))).toEqual({ operations: [] })
    expect(cartValidationsGenerateRun(on("2027-01-05"))).toEqual({ operations: [] })
  })

  it("lets customers add to and change their cart", () => {
    const input = pausedInput()
    expect(cartValidationsGenerateRun({ ...input, buyerJourney: { step: BuyerJourneyStep.CartInteraction } })).toEqual({
      operations: []
    })
  })

  it("lets a cart with nothing to ship check out", () => {
    const input = pausedInput()
    const digital = { lines: [{ merchandise: { __typename: "ProductVariant" as const, requiresShipping: false } }] }
    expect(cartValidationsGenerateRun({ ...input, cart: digital })).toEqual({ operations: [] })
  })

  it("leaves checkout open when the store keeps taking orders or has no vacation", () => {
    const input = pausedInput()
    const vacation = input.shop.vacation?.jsonValue
    const keep = typeof vacation === "object" ? { ...vacation, orders: "keep" } : null
    expect(cartValidationsGenerateRun({ ...input, shop: { ...input.shop, vacation: { jsonValue: keep } } })).toEqual({
      operations: []
    })
    expect(cartValidationsGenerateRun({ ...input, shop: { ...input.shop, vacation: null } })).toEqual({
      operations: []
    })
  })
  it("keeps the pause for a mixed checkout even with a digital line", () => {
    const input = pausedInput()
    input.cart.lines.unshift({ merchandise: { __typename: "ProductVariant", requiresShipping: false } })
    expect(cartValidationsGenerateRun(input)).toEqual(closed)
  })
})
