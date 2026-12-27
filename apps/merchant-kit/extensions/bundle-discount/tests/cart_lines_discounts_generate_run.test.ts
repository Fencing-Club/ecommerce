import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { parseOfferConfig } from "../../../shared/offer"
import { type CartInput, CurrencyCode, DiscountClass } from "../generated/api"
import { cartLinesDiscountsGenerateRun } from "../src/cart_lines_discounts_generate_run"

/** A sample cart from tests/inputs, which `shopify app function run` also takes. */
const sampleInput = (name: string): CartInput =>
  JSON.parse(readFileSync(new URL(`inputs/${name}.json`, import.meta.url), "utf8"))

const lines = (...ids: number[]) => ids.map((id) => ({ cartLine: { id: `gid://shopify/CartLine/${id}` } }))

describe("cartLinesDiscountsGenerateRun", () => {
  it("counts a product's variants together", () => {
    expect(cartLinesDiscountsGenerateRun(sampleInput("by-product"))).toEqual({
      operations: [
        {
          productDiscountsAdd: {
            selectionStrategy: "ALL",
            candidates: [
              { message: "Buy 3, save 10%", targets: lines(1, 2), value: { percentage: { value: "10" } } },
              { message: "Buy 5, save 15%", targets: lines(4), value: { percentage: { value: "15" } } }
            ]
          }
        }
      ]
    })
  })

  it("counts everything the offer covers together, across products", () => {
    expect(cartLinesDiscountsGenerateRun(sampleInput("by-offer"))).toEqual({
      operations: [
        {
          productDiscountsAdd: {
            selectionStrategy: "ALL",
            candidates: [
              { message: "Buy 10, save 20%", targets: lines(1, 2, 4, 5), value: { percentage: { value: "20" } } }
            ]
          }
        }
      ]
    })
  })

  it("counts each variant on its own, and skips excluded products", () => {
    expect(cartLinesDiscountsGenerateRun(sampleInput("by-variant-with-exclusions"))).toEqual({
      operations: [
        {
          productDiscountsAdd: {
            selectionStrategy: "ALL",
            candidates: [
              { message: "Buy 2, save 5%", targets: lines(1), value: { percentage: { value: "5" } } },
              { message: "Buy 4, save 10%", targets: lines(2), value: { percentage: { value: "10" } } },
              { message: "Buy 2, save 5%", targets: lines(5, 6), value: { percentage: { value: "5" } } }
            ]
          }
        }
      ]
    })
  })

  it("takes an amount off each item, converted to the cart's currency", () => {
    const input = sampleInput("by-product")
    const packs = [
      { quantity: 3, amount: 2 },
      { quantity: 5, amount: 3.5 }
    ]
    const offer = { ...parseOfferConfig(input.discount.metafield?.jsonValue), packs, defaultQuantity: null }
    const discount = { ...input.discount, metafield: { jsonValue: offer } }
    const cart = { ...input.cart, cost: { subtotalAmount: { currencyCode: CurrencyCode.Cad } } }
    expect(cartLinesDiscountsGenerateRun({ ...input, presentmentCurrencyRate: "1.37", cart, discount })).toEqual({
      operations: [
        {
          productDiscountsAdd: {
            selectionStrategy: "ALL",
            candidates: [
              {
                message: "Buy 3, save 2.74 CAD each",
                targets: lines(1, 2),
                value: { fixedAmount: { amount: "2.74", appliesToEachItem: true } }
              },
              {
                message: "Buy 5, save 4.80 CAD each",
                targets: lines(4),
                value: { fixedAmount: { amount: "4.80", appliesToEachItem: true } }
              }
            ]
          }
        }
      ]
    })
  })

  it("takes nothing off when no product reaches the smallest pack", () => {
    const input = sampleInput("by-product")
    const cart = { ...input.cart, lines: input.cart.lines.map((line) => ({ ...line, quantity: 1 })) }
    expect(cartLinesDiscountsGenerateRun({ ...input, cart })).toEqual({ operations: [] })
  })

  it("takes nothing off without a valid offer", () => {
    const input = sampleInput("by-product")
    const invalid = { jsonValue: { packs: [{ quantity: 3, percent: 0 }] } }
    expect(cartLinesDiscountsGenerateRun({ ...input, discount: { ...input.discount, metafield: null } })).toEqual({
      operations: []
    })
    expect(cartLinesDiscountsGenerateRun({ ...input, discount: { ...input.discount, metafield: invalid } })).toEqual({
      operations: []
    })
  })

  it("takes nothing off when the discount isn't a product discount", () => {
    const input = sampleInput("by-product")
    const discount = { ...input.discount, discountClasses: [DiscountClass.Order] }
    expect(cartLinesDiscountsGenerateRun({ ...input, discount })).toEqual({ operations: [] })
  })
})

it("counts foreign and ordinary purchases while excluding only the chosen gift variant", () => {
  const input = sampleInput("by-product")
  const line = input.cart.lines[1]
  line.quantity = 1
  const gift = {
    id: "g1",
    on: true,
    type: "product",
    variantId: line.merchandise.__typename === "ProductVariant" ? line.merchandise.id : ""
  }
  input.shop = { rewards: { jsonValue: { gifts: { on: true, tiers: [{ id: "t1", gifts: [gift] }] } } } }
  const ordinary = cartLinesDiscountsGenerateRun(input)
  line.reward = { value: "other-program" }
  expect(cartLinesDiscountsGenerateRun(input)).toEqual(ordinary)
  line.reward = { value: "t1:g1" }
  expect(cartLinesDiscountsGenerateRun(input)).not.toEqual(ordinary)
  gift.on = false
  expect(cartLinesDiscountsGenerateRun(input)).toEqual(ordinary)
})

it.each([
  [CurrencyCode.Kwd, "0.3075", "0.308"],
  [CurrencyCode.Jpy, "152.5", "153"],
  [CurrencyCode.Usd, "1.005", "1.01"]
])("rounds converted fixed packs in %s", (currencyCode, rate, amount) => {
  const input = sampleInput("by-product")
  const offer = {
    ...parseOfferConfig(input.discount.metafield?.jsonValue),
    packs: [{ quantity: 3, amount: 1 }],
    popularQuantity: null,
    defaultQuantity: null
  }
  const discount = { ...input.discount, metafield: { jsonValue: offer } }
  const cart = { ...input.cart, cost: { subtotalAmount: { currencyCode } } }
  const result = cartLinesDiscountsGenerateRun({ ...input, presentmentCurrencyRate: rate, cart, discount })
  expect(result.operations[0]?.productDiscountsAdd?.candidates[0]?.value.fixedAmount?.amount).toBe(amount)
})
