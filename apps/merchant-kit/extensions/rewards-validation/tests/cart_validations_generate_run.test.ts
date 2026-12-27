import { describe, expect, it } from "vitest"
import type { TagRule } from "../../../shared/rewardsCheckout"
import { BuyerJourneyStep, type CartInput, type CurrencyCode } from "../generated/api"
import { cartValidationsGenerateRun } from "../src/cart_validations_generate_run"

type Line = {
  id: number
  amount: string
  reward?: string
  variant?: number
  quantity?: number
  free?: boolean
  giftCard?: boolean
  /** Whether the product is in any of the counting collections. */
  inCollections?: boolean
}

const tier = {
  id: "t1",
  minimum: 175,
  amounts: {} as Record<string, number>,
  customers: null as TagRule | null,
  products: [{ id: "g1", variantId: "gid://shopify/ProductVariant/11" }],
  customGifts: ["socks-id"],
  attribute: "mk_rewards:t1"
}

type Options = {
  step?: BuyerJourneyStep
  custom?: string
  /** The signed-in customer's tags, as checkout answers `hasTags`. Without them the shopper is a guest. */
  tags?: string[]
  match?: "any" | "none" | null
  limited?: boolean
  inDates?: boolean
  counting?: "all" | "except" | "only"
  currency?: string
  rate?: string
  tiers?: (typeof tier)[]
}

/** A cart of these lines against one tier, at checkout unless another step is given. */
function cart(lines: Line[], options: Options = {}): CartInput {
  const { step = BuyerJourneyStep.CheckoutCompletion, custom, tags, match = null, inDates = true } = options
  const { limited = false, counting = "all", currency = "USD", rate = "1.0", tiers = [tier] } = options
  const rules = {
    match,
    customerTags: match ? ["VIP"] : [],
    limitTags: limited ? ["Rewards gift"] : [],
    tags: ["VIP", "Rewards gift", "Club member"],
    counting,
    collectionIds: counting === "all" ? [] : ["gid://shopify/Collection/9"]
  }
  return {
    presentmentCurrencyRate: rate,
    buyerJourney: { step },
    shop: { localTime: { inDates } },
    cart: {
      buyerIdentity: tags ? { customer: { tagged: tags.map((tag) => ({ tag, hasTag: true })) } } : null,
      cost: { subtotalAmount: { currencyCode: currency as CurrencyCode } },
      custom1: custom ? { value: custom } : null,
      lines: lines.map(
        ({ id, amount, reward, variant = id, quantity = 1, free = true, giftCard = false, inCollections = false }) => ({
          quantity,
          reward: reward ? { value: reward } : null,
          cost: { subtotalAmount: { amount: String(Number(amount) * quantity) } },
          discountAllocations: [{ discountedAmount: { amount: free ? amount : "1.0" } }],
          merchandise: {
            __typename: "ProductVariant",
            id: `gid://shopify/ProductVariant/${variant}`,
            product: { title: "Point Protectors", isGiftCard: giftCard, inCollections }
          }
        })
      )
    },
    validation: { metafield: { jsonValue: { ...rules, tiers } } }
  }
}

const messages = (input: CartInput) =>
  cartValidationsGenerateRun(input).operations.flatMap((operation) => operation.validationAdd?.errors ?? [])

const order = { id: 1, amount: "200.0" }
const gift = { id: 2, amount: "15.0", reward: "t1:g1", variant: 11 }

describe("cartValidationsGenerateRun", () => {
  it("rejects mixed and split choices even when another discount covers both product lines", () => {
    for (const input of [cart([order, gift], { custom: "socks-id" }), cart([order, gift, { ...gift, id: 3 }])]) {
      expect(messages(input)).toEqual([{ target: "$.cart", message: expect.stringContaining("one gift per tier") }])
    }
  })
  it("stops an inactive exact gift without affecting another line", () => {
    const tiers = [{ ...tier, products: [], inactive: tier.products }]
    expect(messages(cart([order, gift], { tiers }))).toHaveLength(1)
    expect(messages(cart([order, { ...gift, variant: 12 }], { tiers }))).toEqual([])
  })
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

  it("ignores unproven markers and wrong variants", () => {
    expect(messages(cart([order, { ...gift, variant: 12 }]))).toHaveLength(0)
    expect(messages(cart([order, { ...gift, reward: "t9:g1", free: false }]))).toHaveLength(0)
    expect(messages(cart([order, { ...gift, reward: "t1", free: false }]))).toHaveLength(0)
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
    expect(messages(cart([order], { custom: "socks-id" }))).toEqual([])
  })

  it("stops a custom gift below its tier, off, outside the dates or for a customer the rule leaves out", () => {
    const stopped = {
      message: "Your cart no longer qualifies for your chosen gift. Remove the gift to check out.",
      target: "$.cart"
    }
    expect(messages(cart([{ id: 1, amount: "100.0" }], { custom: "socks-id" }))).toEqual([stopped])
    expect(messages(cart([order], { custom: "Club Hat" }))).toHaveLength(0)
    expect(messages(cart([order], { custom: "socks-id", inDates: false }))).toEqual([stopped])
    expect(messages(cart([order], { custom: "socks-id", match: "any" }))).toEqual([stopped])
    expect(messages(cart([order], { custom: "socks-id", tags: ["Rewards gift"], limited: true }))).toEqual([stopped])
  })

  it("stops a custom gift no longer offered, as when its stock ran out", () => {
    const outOfStock = { ...tier, customGifts: [], inactiveCustom: ["socks-id"] }
    expect(messages(cart([order], { custom: "socks-id", tiers: [outOfStock] }))).toHaveLength(1)
  })

  it("counts only the lines the counting collections allow", () => {
    const sale = { id: 3, amount: "100.0", inCollections: true }
    const lines = [{ id: 1, amount: "100.0" }, sale, gift]
    expect(messages(cart(lines))).toEqual([])
    expect(messages(cart(lines, { counting: "except" }))).toHaveLength(1)
    expect(messages(cart(lines, { counting: "only" }))).toHaveLength(1)
  })

  it("compares a tier's own amount in the cart's currency with the subtotal, without converting", () => {
    const own = { tiers: [{ ...tier, amounts: { CAD: 250 } }], currency: "CAD", rate: "1.35" }
    expect(messages(cart([{ id: 1, amount: "249.99" }, gift], own))).toHaveLength(1)
    expect(messages(cart([{ id: 1, amount: "250.0" }, gift], own))).toEqual([])
  })

  it("stops a tier's gift for a customer its own rule leaves out", () => {
    const club = { tiers: [{ ...tier, customers: { match: "any" as const, tags: ["Club member"] } }] }
    expect(messages(cart([order, gift], { ...club, tags: ["Club member"] }))).toEqual([])
    expect(messages(cart([order, gift], club))).toHaveLength(1)
    expect(messages(cart([order], { ...club, custom: "socks-id", tags: ["VIP"] }))).toHaveLength(1)
  })
})
