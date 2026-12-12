import { describe, expect, it } from "vitest"
import type { BundleDiscount } from "../shared/adminApi"
import { toStorefrontOffers } from "../shared/storefrontOffers"

const smallParts: BundleDiscount = {
  id: "gid://shopify/DiscountAutomaticNode/1",
  discountId: "gid://shopify/DiscountAutomaticApp/1",
  title: "Small parts",
  status: "ACTIVE",
  startsAt: "2026-12-12T08:00:00Z",
  endsAt: null,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-02T00:00:00Z",
  usageCount: 4,
  functionId: "01a268c8-a0ce-720a-a453-355d9327b3a7",
  combinesWithShipping: true,
  combinesWithOrderDiscounts: false,
  config: {
    packs: [
      { quantity: 3, percent: 10 },
      { quantity: 5, percent: 15 },
      { quantity: 10, percent: 20 }
    ],
    count: "product",
    defaultQuantity: 5,
    popularQuantity: 5,
    includeCollectionIds: ["gid://shopify/Collection/123"],
    includeProductIds: ["gid://shopify/Product/456"],
    excludeCollectionIds: [],
    excludeProductIds: ["gid://shopify/Product/789"]
  }
}

const offer = (id: number, changes: Partial<BundleDiscount>): BundleDiscount => ({
  ...smallParts,
  id: `gid://shopify/DiscountAutomaticNode/${id}`,
  ...changes
})

describe("toStorefrontOffers", () => {
  it("copies an offer in the shape the theme reads, with numeric IDs", () => {
    expect(toStorefrontOffers([smallParts])).toEqual([
      {
        id: "gid://shopify/DiscountAutomaticNode/1",
        title: "Small parts",
        startsAt: "2026-12-12T08:00:00Z",
        endsAt: null,
        packs: [
          { quantity: 3, percent: 10 },
          { quantity: 5, percent: 15 },
          { quantity: 10, percent: 20 }
        ],
        count: "product",
        defaultQuantity: 5,
        popularQuantity: 5,
        combinesWithOrderDiscounts: false,
        include: { collections: ["123"], products: ["456"] },
        exclude: { collections: [], products: ["789"] }
      }
    ])
  })

  it("lists active and scheduled offers, newest first", () => {
    const offers = toStorefrontOffers([
      offer(1, { createdAt: "2026-12-01T00:00:00Z" }),
      offer(2, { createdAt: "2026-12-03T00:00:00Z", status: "SCHEDULED" }),
      offer(3, { createdAt: "2026-12-04T00:00:00Z", status: "EXPIRED" }),
      offer(4, { createdAt: "2026-12-02T00:00:00Z" })
    ])
    expect(offers.map(({ id }) => id)).toEqual([
      "gid://shopify/DiscountAutomaticNode/2",
      "gid://shopify/DiscountAutomaticNode/4",
      "gid://shopify/DiscountAutomaticNode/1"
    ])
  })

  it("leaves out an offer that takes nothing off", () => {
    expect(toStorefrontOffers([offer(2, { config: { packs: [] } })])).toEqual([])
  })
})
