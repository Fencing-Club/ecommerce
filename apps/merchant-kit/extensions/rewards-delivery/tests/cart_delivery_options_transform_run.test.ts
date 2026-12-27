import { describe, expect, it } from "vitest"
import type { CartInput } from "../generated/api"
import { cartDeliveryOptionsTransformRun } from "../src/cart_delivery_options_transform_run"

const options = [
  { handle: "standard", title: "Standard" },
  { handle: "paid", title: "Free shipping" },
  { handle: "pickup", title: "Free shipping" },
  { handle: "translated", title: "Livraison gratuite" },
  { handle: "free", title: "Free shipping" }
]

function cart(
  customer: { inRule: boolean } | null,
  config: unknown = { rateName: "Free shipping", match: "none" }
): CartInput {
  return {
    cart: { buyerIdentity: customer ? { customer } : null, deliveryGroups: [{ deliveryOptions: options }] },
    deliveryCustomization: { metafield: { jsonValue: config } }
  }
}

describe("cartDeliveryOptionsTransformRun", () => {
  it("preserves every unproven rate from customers the rule leaves out", () => {
    expect(cartDeliveryOptionsTransformRun(cart({ inRule: true }))).toEqual({
      operations: []
    })
  })

  it("leaves it for customers the rule allows, guests included when the rule leaves out tags", () => {
    expect(cartDeliveryOptionsTransformRun(cart({ inRule: false }))).toEqual({ operations: [] })
    expect(cartDeliveryOptionsTransformRun(cart(null))).toEqual({ operations: [] })
  })

  it("preserves options for guests when the rule needs a tag", () => {
    expect(cartDeliveryOptionsTransformRun(cart(null, { rateName: "Free shipping", match: "any" }))).toEqual({
      operations: []
    })
  })

  it("hides nothing without valid settings", () => {
    expect(cartDeliveryOptionsTransformRun(cart({ inRule: true }, null))).toEqual({ operations: [] })
  })
})
