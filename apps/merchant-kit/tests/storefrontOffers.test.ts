import { describe, expect, it } from "vitest"
import type { AdminQuery, BundleDiscount } from "../shared/adminApi"
import { syncStorefrontOffers, toStorefrontOffers } from "../shared/storefrontOffers"

const smallParts = {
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
} satisfies BundleDiscount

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

  it("copies the Buy 1 label and every tier label", () => {
    const packs = [
      { quantity: 3, amount: 1, label: "Starter" },
      { quantity: 5, amount: 2, label: "Team price" }
    ]
    const config = { ...smallParts.config, singleLabel: "Trial", popularQuantity: null, packs }
    expect(toStorefrontOffers([offer(1, { config })])[0]).toMatchObject({ singleLabel: "Trial", packs })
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

describe("syncStorefrontOffers", () => {
  const ownerId = "gid://shopify/Shop/1"
  const current = toStorefrontOffers([smallParts])
  const stored = (jsonValue: unknown, compareDigest: string) => ({
    data: { shop: { id: ownerId, bundleOffers: { jsonValue, compareDigest } } }
  })
  const listing = {
    data: {
      discountNodes: {
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [
          {
            id: smallParts.id,
            configuration: { jsonValue: smallParts.config },
            discount: {
              ...smallParts,
              __typename: "DiscountAutomaticApp",
              appDiscountType: { functionId: smallParts.functionId },
              asyncUsageCount: smallParts.usageCount,
              combinesWith: { shippingDiscounts: true, orderDiscounts: false }
            }
          }
        ]
      }
    }
  }

  function responses(...steps: unknown[]) {
    const calls: { document: string; variables: Record<string, unknown> | undefined }[] = []
    const query: AdminQuery = async (document, options) => {
      if (document.includes("query BundleCollections")) {
        if (!String(options?.variables?.query).includes("published_status:published")) {
          throw new Error("Missing publication filter")
        }
        return Response.json({
          data: {
            collections: {
              nodes: [{ id: "gid://shopify/Collection/123", handle: "parts" }],
              pageInfo: { hasNextPage: false }
            }
          }
        }).json()
      }
      calls.push({ document, variables: options?.variables })
      return Response.json(steps.shift()).json()
    }
    return { calls, query }
  }

  it("re-reads the store before replacing a stale list and skips a duplicate delivery", async () => {
    const { calls, query } = responses(
      { data: { shop: { id: ownerId, bundleOffers: null } } },
      listing,
      { data: { metafieldsSet: { userErrors: [] } } },
      stored(current, "published"),
      listing
    )
    await syncStorefrontOffers(query, [offer(1, { title: "Old title" })])
    await syncStorefrontOffers(query)
    expect(calls[0]?.document).toContain("compareDigest")
    expect(calls[1]?.document).toContain("query BundleDiscounts")
    expect(calls[2]?.variables).toMatchObject({
      metafields: [{ ownerId, compareDigest: null, value: JSON.stringify(current) }]
    })
    expect(calls.filter(({ document }) => document.includes("mutation"))).toHaveLength(1)
  })

  it("rebuilds only the app-owned copy and omits an unpublished exclusion", async () => {
    const withExclusion = structuredClone(listing)
    withExclusion.data.discountNodes.nodes.forEach((node) => {
      Object.assign(node.configuration.jsonValue, { excludeCollectionIds: ["gid://shopify/Collection/12"] })
    })
    const { calls, query } = responses(stored(current, "owned"), withExclusion, {
      data: { metafieldsSet: { userErrors: [] } }
    })
    await syncStorefrontOffers(query)
    expect(calls[0]?.document).toContain('namespace: "$app", key: "storefront-bundles"')
    expect(calls.at(-1)?.variables).toMatchObject({
      metafields: [{ ownerId, namespace: "$app", key: "storefront-bundles", compareDigest: "owned", value: "[]" }]
    })
  })

  it("keeps directly selected products when their included collection is unpublished", async () => {
    const source = structuredClone(listing)
    source.data.discountNodes.nodes[0].configuration.jsonValue.includeCollectionIds = ["gid://shopify/Collection/987"]
    const { calls, query } = responses(stored(current, "owned"), source, {
      data: { metafieldsSet: { userErrors: [] } }
    })
    await syncStorefrontOffers(query)
    const saved = calls.at(-1)?.variables?.metafields
    if (!Array.isArray(saved)) {
      throw new Error("Missing publication")
    }
    expect(JSON.parse(saved[0].value)).toEqual([{ ...current[0], include: { products: ["456"], collections: [] } }])
  })
  it("withholds a collection-only offer until its collection is published", async () => {
    const source = structuredClone(listing)
    Object.assign(source.data.discountNodes.nodes[0].configuration.jsonValue, {
      includeCollectionIds: ["gid://shopify/Collection/987"],
      includeProductIds: []
    })
    const { calls, query } = responses(stored(current, "owned"), source, {
      data: { metafieldsSet: { userErrors: [] } }
    })
    await syncStorefrontOffers(query)
    expect(calls.at(-1)?.variables).toMatchObject({ metafields: [{ value: "[]" }] })
  })
  it("does not create an empty field on first install", async () => {
    const { calls, query } = responses(
      { data: { shop: { id: ownerId, bundleOffers: null } } },
      { data: { discountNodes: { nodes: [], pageInfo: { hasNextPage: false } } } }
    )
    await syncStorefrontOffers(query)
    expect(calls).toHaveLength(2)
  })

  it("rejects a concurrent write and reads the new digest on the next attempt", async () => {
    const { calls, query } = responses(
      stored([], "initial"),
      listing,
      { data: { metafieldsSet: { userErrors: [{ message: "Version conflict" }] } } },
      stored(current, "changed"),
      listing
    )
    await expect(syncStorefrontOffers(query)).rejects.toThrow("Version conflict")
    expect(calls[2]?.variables).toMatchObject({ metafields: [{ ownerId, compareDigest: "initial" }] })
    await syncStorefrontOffers(query)
    expect(calls[3]?.document).toContain("query ShopBundleOffers")
    expect(calls).toHaveLength(5)
  })

  it("leaves the published offers alone after a denied or partial read", async () => {
    const { calls, query } = responses(stored(current, "published"), {
      ...listing,
      errors: [{ message: "Access denied" }]
    })
    await expect(syncStorefrontOffers(query, [])).rejects.toThrow("Access denied")
    expect(calls).toHaveLength(2)
    expect(calls.some(({ document }) => document.includes("mutation"))).toBe(false)
  })
})
