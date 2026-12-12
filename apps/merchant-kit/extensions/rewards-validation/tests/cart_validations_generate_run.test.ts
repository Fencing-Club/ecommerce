import { describe, expect, it } from "vitest"
import { BuyerJourneyStep, type CartInput } from "../generated/api"
import { cartValidationsGenerateRun } from "../src/cart_validations_generate_run"

type Line = {
  id: number
  amount: string
  reward?: string
  variant?: number
  quantity?: number
  free?: boolean
  giftCard?: boolean
}

const tiers = [
  {
    id: "t1",
    minimum: 175,
    variantIds: ["gid://shopify/ProductVariant/11"],
    customGifts: ["Club Socks"],
    attribute: "Free gift at $175"
  }
]

type Options = {
  step?: BuyerJourneyStep
  custom?: string
  customer?: { inRule: boolean; limited: boolean }
  match?: "any" | "none" | null
  inDates?: boolean
}

/** A cart of these lines against one tier, at checkout unless another step is given. */
function cart(lines: Line[], options: Options = {}): CartInput {
  const { step = BuyerJourneyStep.CheckoutCompletion, custom, customer, match = null, inDates = true } = options
  return {
    presentmentCurrencyRate: "1.0",
    buyerJourney: { step },
    shop: { localTime: { inDates } },
    cart: {
      buyerIdentity: customer ? { customer } : null,
      custom1: custom ? { value: custom } : null,
      lines: lines.map(({ id, amount, reward, variant = id, quantity = 1, free = true, giftCard = false }) => ({
        id: `gid://shopify/CartLine/${id}`,
        quantity,
        reward: reward ? { value: reward } : null,
        cost: { amountPerQuantity: { amount }, subtotalAmount: { amount: String(Number(amount) * quantity) } },
        discountAllocations: free
          ? [{ discountedAmount: { amount }, discountApplication: { rewards: { type: "json" } } }]
          : [{ discountedAmount: { amount: "1.0" }, discountApplication: { rewards: null } }],
        merchandise: {
          __typename: "ProductVariant",
          id: `gid://shopify/ProductVariant/${variant}`,
          product: { title: "Point Protectors", isGiftCard: giftCard }
        }
      }))
    },
    validation: { metafield: { jsonValue: { tiers, match } } }
  }
}

const messages = (input: CartInput) =>
  cartValidationsGenerateRun(input).operations.flatMap((operation) => operation.validationAdd?.errors ?? [])

const order = { id: 1, amount: "200.0" }
const gift = { id: 2, amount: "15.0", reward: "t1", variant: 11 }

describe("cartValidationsGenerateRun", () => {
  it("lets a free gift through in a tier the cart reaches", () => {
    expect(messages(cart([order, gift]))).toEqual([])
  })

  it("never stops the cart itself, only checkout", () => {
    expect(messages(cart([{ id: 1, amount: "20.0" }, gift], { step: BuyerJourneyStep.CartInteraction }))).toEqual([])
  })

  it("leaves gift cards out of the amount the cart reaches", () => {
    expect(messages(cart([{ id: 1, amount: "200.0", giftCard: true }, gift]))).toHaveLength(1)
  })

  it("stops a gift whose cart dropped below its tier", () => {
    expect(messages(cart([{ id: 1, amount: "100.0" }, gift]))).toEqual([
      {
        message: "Your cart no longer qualifies for the free Point Protectors gift. Remove the gift to check out.",
        target: "$.cart"
      }
    ])
  })

  it("stops a gift that's off or in a tier that's gone", () => {
    expect(messages(cart([order, { ...gift, variant: 12 }]))).toHaveLength(1)
    expect(messages(cart([order, { ...gift, reward: "t9" }]))).toHaveLength(1)
  })

  it("stops a gift line with more than one unit", () => {
    expect(messages(cart([order, { ...gift, quantity: 2 }]))).toEqual([
      { message: "Change the quantity of the free Point Protectors gift to 1 to check out.", target: "$.cart" }
    ])
  })

  it("stops a gift outside the dates or for a customer the rule leaves out, saying the cart no longer qualifies", () => {
    const belowTier = messages(cart([{ id: 1, amount: "100.0" }, gift]))
    expect(messages(cart([order, { ...gift, free: false }], { inDates: false }))).toEqual(belowTier)
    expect(messages(cart([order, { ...gift, free: false }], { match: "any" }))).toEqual(belowTier)
  })

  it("stops a gift that isn't free, such as when a code replaced the Rewards discount", () => {
    expect(messages(cart([order, { ...gift, free: false }]))).toEqual([
      {
        message:
          "Your discount code doesn't combine with the free Point Protectors gift. Remove the gift or the code to check out.",
        target: "$.cart"
      }
    ])
  })

  it("lets a custom gift through that's on, in a tier the cart reaches, within the dates", () => {
    expect(messages(cart([order], { custom: "Club Socks" }))).toEqual([])
  })

  it("stops a custom gift below its tier, off, outside the dates or for a customer the rule leaves out", () => {
    const stopped = {
      message: "Your cart no longer qualifies for the free Club Socks gift. Remove the gift to check out.",
      target: "$.cart"
    }
    expect(messages(cart([{ id: 1, amount: "100.0" }], { custom: "Club Socks" }))).toEqual([stopped])
    expect(messages(cart([order], { custom: "Club Hat" }))).toHaveLength(1)
    expect(messages(cart([order], { custom: "Club Socks", inDates: false }))).toEqual([stopped])
    expect(messages(cart([order], { custom: "Club Socks", match: "any" }))).toEqual([stopped])
    expect(messages(cart([order], { custom: "Club Socks", customer: { inRule: false, limited: true } }))).toEqual([
      stopped
    ])
  })
})
