import { describe, expect, it } from "vitest"
import type { CartInput } from "../generated/api"
import { cartDeliveryOptionsTransformRun } from "../src/cart_delivery_options_transform_run"

const options = [
  { handle: "standard", title: "Standard" },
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
  it("hides the free rate from customers the rule leaves out", () => {
    expect(cartDeliveryOptionsTransformRun(cart({ inRule: true }))).toEqual({
      operations: [{ deliveryOptionHide: { deliveryOptionHandle: "free" } }]
    })
  })

  it("leaves it for customers the rule allows, guests included when the rule leaves out tags", () => {
    expect(cartDeliveryOptionsTransformRun(cart({ inRule: false }))).toEqual({ operations: [] })
    expect(cartDeliveryOptionsTransformRun(cart(null))).toEqual({ operations: [] })
  })

  it("hides it from guests when the rule needs a tag", () => {
    expect(cartDeliveryOptionsTransformRun(cart(null, { rateName: "Free shipping", match: "any" }))).toEqual({
      operations: [{ deliveryOptionHide: { deliveryOptionHandle: "free" } }]
    })
  })

  it("hides nothing without valid settings", () => {
    expect(cartDeliveryOptionsTransformRun(cart({ inRule: true }, null))).toEqual({ operations: [] })
  })
})
