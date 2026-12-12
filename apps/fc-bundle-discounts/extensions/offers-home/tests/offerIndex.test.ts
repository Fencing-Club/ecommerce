import { describe, expect, it } from "vitest"
import type { BundleDiscount } from "../../../shared/adminApi"
import type { OfferConfig } from "../../../shared/offer"
import { filterRows, offerRows, offersForProduct, overlaps, packSummary } from "../src/offerIndex"

const config = (changes: Partial<OfferConfig> = {}): OfferConfig => ({
  packs: [
    { quantity: 3, percent: 10, label: "" },
    { quantity: 5, percent: 15, label: "" }
  ],
  count: "product",
  defaultQuantity: null,
  includeCollectionIds: ["gid://shopify/Collection/1"],
  includeProductIds: [],
  excludeCollectionIds: [],
  excludeProductIds: [],
  ...changes
})

const discount = (id: number, changes: Partial<BundleDiscount> = {}): BundleDiscount => ({
  id: `gid://shopify/DiscountAutomaticNode/${id}`,
  discountId: `gid://shopify/DiscountAutomaticApp/${id}`,
  title: `Offer ${id}`,
  status: "ACTIVE",
  startsAt: "2026-12-01T00:00:00Z",
  endsAt: null,
  createdAt: `2026-12-0${id}T00:00:00Z`,
  updatedAt: `2026-12-0${id}T00:00:00Z`,
  usageCount: 0,
  functionId: "function",
  config: config(),
  ...changes
})

describe("offerRows", () => {
  it("lists offers newest first and marks one the function can't read", () => {
    const rows = offerRows([discount(1), discount(3, { config: { packs: [] } }), discount(2, { status: "EXPIRED" })])
    expect(rows.map(({ discount: { title }, status }) => [title, status])).toEqual([
      ["Offer 3", "incomplete"],
      ["Offer 2", "expired"],
      ["Offer 1", "active"]
    ])
  })
})

describe("filterRows", () => {
  const rows = offerRows([
    discount(1, { title: "Small parts" }),
    discount(2, { title: "Kids sword kits", status: "SCHEDULED" }),
    discount(3, { title: "Small blades", status: "EXPIRED" })
  ])
  const titles = (search: string, filter: Parameters<typeof filterRows>[2]) =>
    filterRows(rows, search, filter).map(({ discount: { title } }) => title)

  it("matches every word of the search in any order and case", () => {
    expect(titles("SMALL", "all")).toEqual(["Small blades", "Small parts"])
    expect(titles("parts small", "all")).toEqual(["Small parts"])
  })

  it("keeps the offers with the chosen status", () => {
    expect(titles("", "scheduled")).toEqual(["Kids sword kits"])
    expect(titles("small", "expired")).toEqual(["Small blades"])
  })
})

describe("packSummary", () => {
  it("lists packs from smallest to biggest", () => {
    const packs = [
      { quantity: 10, percent: 20, label: "" },
      { quantity: 3, percent: 10, label: "" }
    ]
    expect(packSummary(packs, ({ quantity, percent }) => `${percent}% off ${quantity}+`)).toBe(
      "10% off 3+, 20% off 10+"
    )
  })
})

describe("overlaps", () => {
  it("pairs live offers that include the same collection or product, newer first", () => {
    const found = overlaps([
      discount(1, { config: config({ includeProductIds: ["gid://shopify/Product/7"] }) }),
      discount(2, { config: config({ includeCollectionIds: [], includeProductIds: ["gid://shopify/Product/7"] }) }),
      discount(3, { status: "EXPIRED" })
    ])
    expect(found.map(({ newer, older, shared }) => [newer.discount.title, older.discount.title, shared])).toEqual([
      ["Offer 2", "Offer 1", ["gid://shopify/Product/7"]]
    ])
  })
})

describe("offersForProduct", () => {
  it("lists the live offers that cover a product, newest first", () => {
    const covering = offersForProduct(
      [
        discount(1),
        discount(2, { config: config({ excludeProductIds: ["gid://shopify/Product/7"] }) }),
        discount(3, { status: "SCHEDULED" }),
        discount(4, { status: "EXPIRED" })
      ],
      "gid://shopify/Product/7",
      new Set(["gid://shopify/Collection/1"])
    )
    expect(covering.map(({ discount: { title } }) => title)).toEqual(["Offer 3", "Offer 1"])
  })
})
