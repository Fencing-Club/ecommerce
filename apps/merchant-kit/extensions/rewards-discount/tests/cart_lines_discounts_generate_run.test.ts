import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import type { RewardsDiscountConfig } from "../../../shared/rewardsCheckout"
import { type CartInput, type CurrencyCode, DiscountClass } from "../generated/api"
import { cartLinesDiscountsGenerateRun } from "../src/cart_lines_discounts_generate_run"

/** A sample cart from tests/inputs, which `shopify app function run` also takes. */
const sampleInput = (name: string): CartInput =>
  JSON.parse(readFileSync(new URL(`inputs/${name}.json`, import.meta.url), "utf8"))

const tier = {
  id: "t1",
  minimum: 175,
  amounts: {},
  customers: null,
  products: [{ id: "g1", variantId: "gid://shopify/ProductVariant/11" }]
}

const config: RewardsDiscountConfig = {
  tiers: [tier],
  match: null,
  customerTags: [],
  limitTags: [],
  tags: [],
  counting: "all",
  collectionIds: []
}

type Line = {
  id: number
  amount: string
  reward?: string
  variant?: number
  quantity?: number
  giftCard?: boolean
  /** Whether the product is in any of the counting collections. */
  inCollections?: boolean
}

/**
 * A cart of these lines, for the one-tier config unless another is given. `tags` are the signed-in customer's, as
 * checkout answers `hasTags`; without them the shopper is a guest.
 */
type Options = Partial<RewardsDiscountConfig> & { rate?: string; currency?: string; tags?: string[] }

function cart(lines: Line[], options: Options = {}): CartInput {
  const { rate = "1.0", currency = "USD", tags, ...overrides } = options
  return {
    presentmentCurrencyRate: rate,
    cart: {
      buyerIdentity: tags ? { customer: { tagged: tags.map((tag) => ({ tag, hasTag: true })) } } : null,
      cost: { subtotalAmount: { currencyCode: currency as CurrencyCode } },
      lines: lines.map(
        ({ id, amount, reward, variant = id, quantity = 1, giftCard = false, inCollections = false }) => ({
          id: `gid://shopify/CartLine/${id}`,
          quantity,
          reward: reward ? { value: reward } : null,
          cost: { subtotalAmount: { amount } },
          merchandise: {
            __typename: "ProductVariant",
            id: `gid://shopify/ProductVariant/${variant}`,
            product: { isGiftCard: giftCard, inCollections }
          }
        })
      )
    },
    discount: { discountClasses: [DiscountClass.Product], metafield: { jsonValue: { ...config, ...overrides } } }
  }
}

const freeLines = (result: ReturnType<typeof cartLinesDiscountsGenerateRun>) =>
  result.operations.flatMap((operation) =>
    "productDiscountsAdd" in operation && operation.productDiscountsAdd
      ? operation.productDiscountsAdd.candidates.flatMap((candidate) => candidate.targets)
      : []
  )

const gift = { id: 2, amount: "15.0", reward: "t1:g1", variant: 11 }

describe("cartLinesDiscountsGenerateRun", () => {
  it("makes one unit of a gift free for each tier the cart reaches", () => {
    expect(cartLinesDiscountsGenerateRun(sampleInput("two-tiers"))).toEqual({
      operations: [
        {
          productDiscountsAdd: {
            selectionStrategy: "ALL",
            candidates: [
              {
                targets: [{ cartLine: { id: "gid://shopify/CartLine/2", quantity: 1 } }],
                value: { percentage: { value: "100" } }
              },
              {
                targets: [{ cartLine: { id: "gid://shopify/CartLine/3", quantity: 1 } }],
                value: { percentage: { value: "100" } }
              }
            ]
          }
        }
      ]
    })
  })

  it("leaves gift lines out of the amount the cart reaches", () => {
    expect(freeLines(cartLinesDiscountsGenerateRun(cart([{ id: 1, amount: "170.0" }, gift])))).toEqual([])
    expect(freeLines(cartLinesDiscountsGenerateRun(cart([{ id: 1, amount: "175.0" }, gift])))).toHaveLength(1)
  })

  it("leaves gift cards out of the amount the cart reaches", () => {
    const giftCard = { id: 3, amount: "100.0", giftCard: true }
    expect(freeLines(cartLinesDiscountsGenerateRun(cart([{ id: 1, amount: "100.0" }, giftCard, gift])))).toEqual([])
  })

  it("converts tier amounts to the cart's currency at checkout's rate", () => {
    const below = cart([{ id: 1, amount: "236.24" }, gift], { rate: "1.35" })
    const reached = cart([{ id: 1, amount: "236.25" }, gift], { rate: "1.35" })
    expect(freeLines(cartLinesDiscountsGenerateRun(below))).toEqual([])
    expect(freeLines(cartLinesDiscountsGenerateRun(reached))).toHaveLength(1)
  })

  it("gives nothing for a line that isn't one of its tier's gifts", () => {
    const otherVariant = cart([
      { id: 1, amount: "200.0" },
      { ...gift, variant: 99 }
    ])
    const otherTier = cart([
      { id: 1, amount: "200.0" },
      { ...gift, reward: "t9:g1" }
    ])
    expect(freeLines(cartLinesDiscountsGenerateRun(otherVariant))).toEqual([])
    expect(freeLines(cartLinesDiscountsGenerateRun(otherTier))).toEqual([])
  })

  it("compares a tier's own amount in the cart's currency with the subtotal, without converting", () => {
    const own = { tiers: [{ ...tier, amounts: { CAD: 250 } }] }
    const below = cart([{ id: 1, amount: "249.99" }, gift], { ...own, rate: "1.35", currency: "CAD" })
    const reached = cart([{ id: 1, amount: "250.0" }, gift], { ...own, rate: "1.35", currency: "CAD" })
    expect(freeLines(cartLinesDiscountsGenerateRun(below))).toEqual([])
    expect(freeLines(cartLinesDiscountsGenerateRun(reached))).toHaveLength(1)
    const euros = cart([{ id: 1, amount: "236.25" }, gift], { ...own, rate: "1.35", currency: "EUR" })
    expect(freeLines(cartLinesDiscountsGenerateRun(euros))).toHaveLength(1)
  })

  it("counts only the lines the counting collections allow", () => {
    const sale = { id: 3, amount: "100.0", inCollections: true }
    const lines = [{ id: 1, amount: "100.0" }, sale, gift]
    const except = { counting: "except" as const, collectionIds: ["gid://shopify/Collection/9"] }
    const only = { counting: "only" as const, collectionIds: ["gid://shopify/Collection/9"] }
    expect(freeLines(cartLinesDiscountsGenerateRun(cart(lines)))).toHaveLength(1)
    expect(freeLines(cartLinesDiscountsGenerateRun(cart(lines, except)))).toEqual([])
    expect(freeLines(cartLinesDiscountsGenerateRun(cart(lines, only)))).toEqual([])
    const allSale = [{ ...sale, id: 1, amount: "175.0" }, gift]
    expect(freeLines(cartLinesDiscountsGenerateRun(cart(allSale, only)))).toHaveLength(1)
  })

  it("gives gifts only to customers the rule allows, treating guests as having no tags", () => {
    const lines = [{ id: 1, amount: "200.0" }, gift]
    const anyTag = { match: "any" as const, customerTags: ["VIP"], tags: ["VIP"] }
    const noTag = { match: "none" as const, customerTags: ["Wholesale"], tags: ["Wholesale"] }
    expect(freeLines(cartLinesDiscountsGenerateRun(cart(lines, { ...anyTag, tags: ["VIP"] })))).toHaveLength(1)
    expect(freeLines(cartLinesDiscountsGenerateRun(cart(lines, { ...anyTag, tags: undefined })))).toEqual([])
    expect(freeLines(cartLinesDiscountsGenerateRun(cart(lines, { ...noTag, tags: ["Wholesale"] })))).toEqual([])
    expect(freeLines(cartLinesDiscountsGenerateRun(cart(lines, { ...noTag, tags: undefined })))).toHaveLength(1)
  })

  it("gives a tier with its own customer rule only to the customers it allows", () => {
    const club = { tiers: [{ ...tier, customers: { match: "any" as const, tags: ["Club member"] } }] }
    const lines = [{ id: 1, amount: "200.0" }, gift]
    expect(freeLines(cartLinesDiscountsGenerateRun(cart(lines, { ...club, tags: ["Club member"] })))).toHaveLength(1)
    expect(freeLines(cartLinesDiscountsGenerateRun(cart(lines, { ...club, tags: ["VIP"] })))).toEqual([])
    expect(freeLines(cartLinesDiscountsGenerateRun(cart(lines, club)))).toEqual([])
  })

  it("gives no gift to a customer who already got one, when gifts are one order per customer", () => {
    const limited = cart([{ id: 1, amount: "200.0" }, gift], { limitTags: ["Rewards gift"], tags: ["Rewards gift"] })
    expect(freeLines(cartLinesDiscountsGenerateRun(limited))).toEqual([])
  })

  it("gives nothing without valid settings or as anything but a product discount", () => {
    const missing = cart([{ id: 1, amount: "200.0" }, gift])
    missing.discount = { ...missing.discount, metafield: { jsonValue: { tiers: "t1" } } }
    const orderOnly = cart([{ id: 1, amount: "200.0" }, gift])
    orderOnly.discount = { ...orderOnly.discount, discountClasses: [DiscountClass.Order] }
    expect(cartLinesDiscountsGenerateRun(missing)).toEqual({ operations: [] })
    expect(cartLinesDiscountsGenerateRun(orderOnly)).toEqual({ operations: [] })
  })
})
