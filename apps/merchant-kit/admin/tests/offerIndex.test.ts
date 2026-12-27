import { describe, expect, it } from "vitest"
import type { AdminQuery, BundleDiscount } from "../../shared/adminApi"
import type { OfferConfig } from "../../shared/offer"
import { liveOffers } from "../../shared/storefrontOffers"
import {
  assertCurrent,
  fetchCombinations,
  fetchProductCollections,
  saveScopes,
  StaleOfferError
} from "../src/offers/homeApi"
import {
  filterRows,
  groupConflicts,
  keepPlan,
  offerRows,
  offersForProduct,
  packSummary,
  scopeChange,
  shippingBlockers
} from "../src/offers/offerIndex"

const config = (changes: Partial<OfferConfig> = {}): OfferConfig => ({
  packs: [
    { quantity: 3, percent: 10 },
    { quantity: 5, percent: 15 }
  ],
  count: "product",
  defaultQuantity: null,
  popularQuantity: null,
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
  combinesWithShipping: true,
  combinesWithOrderDiscounts: false,
  config: config(),
  ...changes
})

describe("offerRows", () => {
  it("lists offers newest first and marks one the function can't read", () => {
    const rows = offerRows([discount(1), discount(3, { config: { packs: [] } }), discount(2, { status: "EXPIRED" })])
    expect(filterRows(rows, "", "incomplete").map((row) => row.discount.title)).toEqual(["Offer 3"])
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
      { quantity: 10, percent: 20 },
      { quantity: 3, percent: 10 }
    ]
    expect(packSummary(packs, ({ quantity }) => `${quantity}+`)).toBe("3+, 10+")
  })
})

describe("groupConflicts", () => {
  it("groups products by the offers that cover them", () => {
    const live = liveOffers([discount(1), discount(2), discount(3)])
    const offers = (...titles: string[]) => live.filter(({ discount: { title } }) => titles.includes(title))
    const product = (id: number) => ({
      id: `gid://shopify/Product/${id}`,
      title: `Product ${id}`,
      price: 10,
      collectionIds: new Set<string>()
    })
    const groups = groupConflicts([
      { product: product(7), offers: offers("Offer 3", "Offer 2") },
      { product: product(8), offers: offers("Offer 3", "Offer 1") },
      { product: product(9), offers: offers("Offer 3", "Offer 2") }
    ])
    expect(
      groups.map((group) => [group.offers.map((o) => o.discount.title), group.products.map((p) => p.title)])
    ).toEqual([
      [
        ["Offer 3", "Offer 2"],
        ["Product 7", "Product 9"]
      ],
      [["Offer 3", "Offer 1"], ["Product 8"]]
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

describe("keepPlan", () => {
  const parts = "gid://shopify/Collection/1"
  const brandedParts = "gid://shopify/Collection/2"
  const product = (id: number, collectionIds: string[]) => ({
    id: `gid://shopify/Product/${id}`,
    title: `Product ${id}`,
    price: 10,
    collectionIds: new Set(collectionIds)
  })
  const cord = product(7, [parts])
  const tape = product(8, [parts, brandedParts])
  const [branded, bulk, standard] = liveOffers([
    discount(1, { title: "Standard", config: config({ includeCollectionIds: [], includeProductIds: [cord.id] }) }),
    discount(2, { title: "Bulk", config: config({ includeCollectionIds: [parts] }) }),
    discount(3, { title: "Branded", config: config({ includeCollectionIds: [brandedParts] }) })
  ])

  it("takes each group's products out of every offer but the one chosen, building on earlier groups", () => {
    const plan = keepPlan(
      [
        { group: { offers: [bulk, standard], products: [cord] }, keep: standard },
        { group: { offers: [branded, bulk], products: [tape] }, keep: branded }
      ],
      [cord, tape]
    )
    expect(
      plan.map(({ live, scope }) => [live.discount.title, scope.excludeProductIds, scope.excludeCollectionIds])
    ).toEqual([["Bulk", [cord.id], [brandedParts]]])
  })

  it("describes what a plan changes", () => {
    const before = config({ includeProductIds: ["gid://shopify/Product/9"] })
    const after = config({ excludeCollectionIds: [brandedParts], excludeProductIds: [cord.id, tape.id] })
    expect(scopeChange(before, after)).toEqual({
      excludedCollectionIds: [brandedParts],
      excludedProducts: 2,
      droppedProducts: 1
    })
  })
})

describe("shippingBlockers", () => {
  it("lists active offers that don't combine with shipping discounts", () => {
    const rows = offerRows([
      discount(1, { combinesWithShipping: false }),
      discount(2, { combinesWithShipping: false, status: "EXPIRED" }),
      discount(3)
    ])
    expect(shippingBlockers(rows).map(({ discount: { title } }) => title)).toEqual(["Offer 1"])
  })
})
function shopify(...responses: unknown[]) {
  const calls: Record<string, unknown>[] = []
  const query: AdminQuery = async (_document, options) => {
    calls.push(options?.variables ?? {})
    return Response.json(responses.shift()).json()
  }
  return { query, calls }
}

describe("offer mutations", () => {
  const stored = discount(1)
  const current = {
    id: stored.id,
    automaticDiscount: stored,
    configuration: { compareDigest: "before", jsonValue: stored.config }
  }
  const live = { discount: stored, offer: config() }
  const scope = { ...live.offer, excludeProductIds: ["gid://shopify/Product/2"] }
  it("protects save and undo against another tab changing the metafield", async () => {
    const { query, calls } = shopify(
      { data: { nodes: [current] } },
      { data: { metafieldsSet: { userErrors: [], metafields: [{ compareDigest: "after" }] } } },
      { data: { metafieldsSet: { userErrors: [{ message: "conflict" }], metafields: null } } }
    )
    const undo = await saveScopes(query, [{ live, scope }])
    expect(calls[1]).toMatchObject({
      metafields: [
        {
          compareDigest: "before",
          ownerId: stored.id
        }
      ]
    })
    await expect(saveScopes(query, undo)).rejects.toThrow(StaleOfferError)
    expect(calls[2]).toMatchObject({
      metafields: [
        {
          compareDigest: "after",
          value: JSON.stringify(live.offer)
        }
      ]
    })
  })
  it("checks an unchanged keeper before removing products from another offer", async () => {
    const kept = discount(2)
    const { query, calls } = shopify({ data: { nodes: [current, null] } })
    await expect(saveScopes(query, [{ live, scope }], [kept, kept])).rejects.toThrow(StaleOfferError)
    expect(calls[0]).toEqual({ ids: [stored.id, kept.id] })
    expect(calls).toHaveLength(1)
  })
  it("checks the Rewards side of product combinations even when the offer opts in", async () => {
    const node = (id: string, productDiscounts: boolean) => ({ id, discount: { combinesWith: { productDiscounts } } })
    const { query } = shopify({
      data: {
        discountNodes: {
          nodes: [node(stored.id, true), { ...node("gift", false), rewards: { id: "present" } }],
          pageInfo: { hasNextPage: false, endCursor: null }
        }
      }
    })
    const result = await fetchCombinations(query)
    expect(result.blockedByRewards).toBe(true)
    expect(result.products.get(stored.id)).toBe(true)
  })
  it("blocks direct actions if the stored version is stale", async () => {
    const { query, calls } = shopify({
      data: { nodes: [{ ...current, configuration: { compareDigest: "new", jsonValue: scope } }] }
    })
    await expect(assertCurrent(query, stored)).rejects.toThrow(StaleOfferError)
    expect(calls).toHaveLength(1)
  })
  it("rejects changed lifetimes, missing nodes and unversioned configurations before bulk updates", async () => {
    for (const node of [
      null,
      { ...current, configuration: null },
      { ...current, automaticDiscount: { ...stored, status: "EXPIRED" } }
    ]) {
      const { query, calls } = shopify({ data: { nodes: [node] } })
      await expect(saveScopes(query, [{ live, scope }])).rejects.toThrow(StaleOfferError)
      expect(calls).toHaveLength(1)
    }
  })
  it("never sends a partial or oversized change set", async () => {
    const { query, calls } = shopify()
    await expect(saveScopes(query, [{ live, scope: { ...scope, includeCollectionIds: [] } }])).rejects.toThrow(
      StaleOfferError
    )
    await expect(
      saveScopes(
        query,
        Array.from({ length: 26 }, () => ({ live, scope }))
      )
    ).rejects.toThrow(StaleOfferError)
    expect(calls).toHaveLength(0)
  })
  it("checks every collection and surfaces failed reads", async () => {
    const page = (id: string, hasNextPage: boolean) => ({
      data: { product: { collections: { nodes: [{ id }], pageInfo: { hasNextPage, endCursor: id } } } }
    })
    const { query, calls } = shopify(page("a", true), page("b", false), { data: { product: null } })
    expect(await fetchProductCollections(query, "p")).toEqual(new Set(["a", "b"]))
    expect(calls[1]?.after).toBe("a")
    await expect(fetchProductCollections(query, "p")).rejects.toThrow("Missing product")
  })
})
