import { type AdminQuery, numericId, request } from "./adminApi"

/** Only Online Store collections appear in product.collections. Check both sides of each offer. */
export async function publishedBundleCollections(query: AdminQuery, ids: readonly string[]) {
  const visible = new Map<string, string>()
  const requested = [...new Set(ids)]
  const document = `#graphql
  query BundleCollections($query: String!) {
    collections(first: 50, query: $query) {
      nodes { id handle }
      pageInfo { hasNextPage }
    }
  }
  `
  for (let i = 0; i < requested.length; i += 50) {
    const chunk = requested.slice(i, i + 50)
    const numbers = chunk.map(numericId)
    if (!numbers.every((id) => /^\d+$/.test(id))) {
      throw new Error("Invalid collection identifier")
    }
    const filter = "published_status:published AND (" + numbers.map((id) => "id:" + id).join(" OR ") + ")"
    const { collections } = await request<{
      collections: { nodes: { id: string; handle: string }[]; pageInfo: { hasNextPage: boolean } }
    }>(query, document, { query: filter })
    if (collections.pageInfo.hasNextPage) {
      throw new Error("Incomplete collection check")
    }
    for (const { id, handle } of collections.nodes) {
      const key = numericId(id)
      if (numbers.includes(key) && handle) {
        visible.set(key, handle)
      }
    }
  }
  return visible
}
