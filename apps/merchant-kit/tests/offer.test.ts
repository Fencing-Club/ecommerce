import { describe, expect, it } from "vitest"
import { discountTypeOf, type OfferConfig, offerCovers, packFor, parseOfferConfig } from "../shared/offer"

const smallParts: OfferConfig = {
  packs: [
    { quantity: 3, percent: 10 },
    { quantity: 5, percent: 15 },
    { quantity: 10, percent: 20 }
  ],
  count: "product",
  defaultQuantity: 5,
  popularQuantity: 10,
  includeCollectionIds: ["gid://shopify/Collection/1"],
  includeProductIds: ["gid://shopify/Product/2"],
  excludeCollectionIds: ["gid://shopify/Collection/9"],
  excludeProductIds: ["gid://shopify/Product/3"]
}

const { excludeProductIds: _, ...withoutExcludedProducts } = smallParts

describe("parseOfferConfig", () => {
  it("accepts individual labels and rejects invalid storefront text", () => {
    const config = {
      ...smallParts,
      singleLabel: "Sample",
      packs: smallParts.packs.map((p) => ({ ...p, label: "Two & more" }))
    }
    expect(parseOfferConfig(config)).toEqual(config)
    for (const label of [null, 5, [], " ", "one\ntwo", "x".repeat(41)]) {
      expect(parseOfferConfig({ ...config, singleLabel: label })).toBeUndefined()
      expect(parseOfferConfig({ ...config, packs: config.packs.map((p) => ({ ...p, label })) })).toBeUndefined()
    }
  })

  it("reads a complete offer", () => {
    expect(parseOfferConfig(smallParts)).toEqual(smallParts)
  })

  it("reads an offer that takes an amount off each item", () => {
    const packs = [
      { quantity: 3, amount: 2 },
      { quantity: 5, amount: 3.75 }
    ]
    expect(parseOfferConfig({ ...smallParts, packs, defaultQuantity: 3, popularQuantity: 5 })?.packs).toEqual(packs)
  })

  it("reads an offer that preselects no pack", () => {
    expect(parseOfferConfig({ ...smallParts, defaultQuantity: null })).toEqual({ ...smallParts, defaultQuantity: null })
  })

  it("reads an offer that marks no pack Most popular", () => {
    expect(parseOfferConfig({ ...smallParts, popularQuantity: null })).toEqual({ ...smallParts, popularQuantity: null })
  })

  it.each([
    ["no packs", { ...smallParts, packs: [] }],
    ["a pack of 1", { ...smallParts, packs: [{ quantity: 1, percent: 10 }] }],
    ["a fractional quantity", { ...smallParts, packs: [{ quantity: 2.5, percent: 10 }] }],
    ["0% off", { ...smallParts, packs: [{ quantity: 3, percent: 0 }] }],
    ["100% off", { ...smallParts, packs: [{ quantity: 3, percent: 100 }] }],
    [
      "two packs of the same quantity",
      {
        ...smallParts,
        packs: [
          { quantity: 3, percent: 10 },
          { quantity: 3, percent: 15 }
        ]
      }
    ],
    ["no amount off", { ...smallParts, packs: [{ quantity: 3, amount: 0 }] }],
    ["an amount off in fractions of a cent", { ...smallParts, packs: [{ quantity: 3, amount: 2.505 }] }],
    ["a pack with a percent and an amount", { ...smallParts, packs: [{ quantity: 3, percent: 10, amount: 2 }] }],
    [
      "packs of both kinds",
      {
        ...smallParts,
        packs: [
          { quantity: 3, percent: 10 },
          { quantity: 5, amount: 2 }
        ]
      }
    ],
    ["an unknown way to count", { ...smallParts, count: "collection" }],
    ["a preselected pack the offer doesn't have", { ...smallParts, defaultQuantity: 4 }],
    ["no preselected pack setting", { ...smallParts, defaultQuantity: undefined }],
    ["a Most popular pack the offer doesn't have", { ...smallParts, popularQuantity: 4 }],
    ["no Most popular pack setting", { ...smallParts, popularQuantity: undefined }],
    ["a missing ID list", withoutExcludedProducts],
    ["an ID that isn't text", { ...smallParts, includeProductIds: [2] }],
    ["no offer at all", null]
  ])("takes nothing off for %s", (_, value) => {
    expect(parseOfferConfig(value)).toBeUndefined()
  })
})

describe("packFor", () => {
  it.each([
    [2, undefined],
    [3, 3],
    [4, 3],
    [5, 5],
    [9, 5],
    [10, 10],
    [40, 10]
  ])("gives %i items the biggest pack they reach: the %s-pack", (count, quantity) => {
    expect(packFor(smallParts.packs, count)?.quantity).toBe(quantity)
  })

  it("doesn't depend on the order of the packs", () => {
    expect(packFor(smallParts.packs.toReversed(), 7)?.quantity).toBe(5)
  })
})

describe("discountTypeOf", () => {
  it("tells an offer's discount type from its packs", () => {
    expect(discountTypeOf(smallParts.packs)).toBe("percentage")
    expect(discountTypeOf([{ quantity: 3, amount: 2 }])).toBe("amount")
  })
})

describe("offerCovers", () => {
  const collections = (...ids: number[]) => new Set(ids.map((id) => `gid://shopify/Collection/${id}`))

  it.each([
    ["a product in an included collection", "gid://shopify/Product/7", collections(1), true],
    ["an included product outside every collection", "gid://shopify/Product/2", collections(), true],
    ["a product in no included collection", "gid://shopify/Product/7", collections(4), false],
    ["a product also in an excluded collection", "gid://shopify/Product/7", collections(1, 9), false],
    ["an excluded product in an included collection", "gid://shopify/Product/3", collections(1), false]
  ])("covers %s: %s", (_, productId, collectionIds, covered) => {
    expect(offerCovers(smallParts, productId, collectionIds)).toBe(covered)
  })
})
