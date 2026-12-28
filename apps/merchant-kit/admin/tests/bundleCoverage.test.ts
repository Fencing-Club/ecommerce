import { expect, it } from "vitest"
import type { AdminQuery } from "../../shared/adminApi"
import { fetchMembers, maxMembers } from "../../shared/coverage"
import { createI18n } from "../src/adminApi"
import { fetchProductCollections, fetchVariant } from "../src/offers/homeApi"

const scope = { includeCollectionIds: ["c"], includeProductIds: [], excludeProductIds: [], excludeCollectionIds: [] }
it("bounds a 2,100 product scan and keeps template assignments", async () => {
  let requests = 0
  const query: AdminQuery = async (_doc, options) => {
    const start = Number(options?.variables?.after ?? 0)
    requests++
    const nodes = Array.from({ length: 100 }, (_, i) => ({
      id: String(start + i),
      title: "Item",
      templateSuffix: "team",
      c0: true
    }))
    return Response.json({
      data: {
        collection: { products: { nodes, pageInfo: { hasNextPage: start < 2000, endCursor: String(start + 100) } } }
      }
    }).json()
  }
  const rows = await fetchMembers(query, [scope], ["c"])
  expect(rows).toHaveLength(maxMembers)
  expect(rows.at(-1)?.template).toBe("product.team")
  expect(requests).toBe(20)
})
it("fails closed on deleted products and collections", async () => {
  const query: AdminQuery = async () => Response.json({ data: { collection: null, nodes: [null] } }).json()
  await expect(fetchMembers(query, [scope], ["c"])).rejects.toThrow("Missing collection")
  await expect(
    fetchMembers(query, [{ ...scope, includeProductIds: ["p"], includeCollectionIds: [] }], [])
  ).rejects.toThrow("Missing product")
})
it("previews the exact selected variant and preserves the market URL", async () => {
  const query: AdminQuery = async () =>
    Response.json({
      data: {
        shop: { currencyCode: "EUR" },
        productVariant: {
          price: "2.00",
          availableForSale: true,
          inventoryPolicy: "CONTINUE",
          product: {
            templateSuffix: "club",
            onlineStoreUrl: "https://example.com/fr/products/sample?view=shop&variant=1"
          }
        }
      }
    }).json()
  const product = await fetchVariant(query, "gid://shopify/ProductVariant/24")
  expect(product.url).toBe("https://example.com/fr/products/sample?view=shop&variant=24")
  expect(product.template).toBe("product.club")
})

it("stops a cycling cursor on both membership paths", async () => {
  let page = 0
  const query: AdminQuery = async () => {
    const list = { nodes: [], pageInfo: { hasNextPage: page < 4, endCursor: page++ % 2 ? "b" : "a" } }
    return Response.json({ data: { collection: { products: list }, product: { collections: list } } }).json()
  }
  await expect(fetchMembers(query, [scope], ["c"])).rejects.toThrow("cursor")
  page = 0
  await expect(fetchProductCollections(query, "p")).rejects.toThrow("cursor")
})
it("respects the shop timezone across both daylight saving transitions", () => {
  const { formatDate } = createI18n("en-US")
  const local = (iso: string) =>
    formatDate(new Date(iso), { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  expect(local("2026-03-08T09:59:00Z")).toBe("01:59")
  expect(local("2026-03-08T10:00:00Z")).toBe("03:00")
  expect(local("2026-11-01T08:59:00Z")).toBe("01:59")
  expect(local("2026-11-01T09:00:00Z")).toBe("01:00")
})
