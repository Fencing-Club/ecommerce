import { type AdminQuery, request } from "../../../shared/adminApi"
import type { DocBody } from "../../../shared/blogWriter"

export type StoreKind = "products" | "pages" | "articles"
export type Reference = DocBody["references"][number]
type PageInfo = { hasNextPage: boolean; endCursor: string | null }
type Source = { id: string; title: string; handle: string; isPublished: boolean; publishedAt: string | null }
type StoreResult<T> = { nodes: T[]; pageInfo: PageInfo }
type Content<T> = { shop: { primaryDomain: { url: string } }; results: StoreResult<T> }

export function safeUrl(value: string) {
  try {
    const url = new URL(value)
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) {
      return url.href
    }
  } catch {
    return undefined
  }
}

export function sourceKind(value: string): value is StoreKind {
  return value === "articles" || value === "products" || value === "pages"
}

const products = `query WritingProducts($q:String!,$after:String) {
  results:products(first:8,after:$after,query:$q,sortKey:TITLE) {
    nodes { id title onlineStoreUrl }
    pageInfo { hasNextPage endCursor }
  }
}`
const pages = `query WritingPages($q:String!,$after:String) {
  shop {primaryDomain {url}}
  results:pages(first:8,after:$after,query:$q,sortKey:TITLE) {
    nodes { id title handle isPublished publishedAt }
    pageInfo { hasNextPage endCursor }
  }
}`
const articles = `query WritingArticles($q:String!,$after:String) {
  shop {primaryDomain {url}}
  results:articles(first:8,after:$after,query:$q,sortKey:TITLE) {
    nodes { id title handle isPublished publishedAt blog {handle} }
    pageInfo { hasNextPage endCursor }
  }
}`

export async function searchSources(
  query: AdminQuery,
  kind: StoreKind,
  term: string,
  after: string | null
): Promise<{ items: Reference[]; next: string | null }> {
  const phrase = term.trim().replace(/["\\():]/g, "\\$&")
  const variables = { after, q: "published_status:published" + (phrase ? ' AND title:"' + phrase + '"' : "") }
  const items: Reference[] = []
  let page: PageInfo
  if (kind === "products") {
    const { results } = await request<{
      results: StoreResult<{ id: string; title: string; onlineStoreUrl: string | null }>
    }>(query, products, variables)
    page = results.pageInfo
    for (const { id, title, onlineStoreUrl } of results.nodes) {
      const url = onlineStoreUrl && safeUrl(onlineStoreUrl)
      if (url) {
        items.push({ id, kind, title, url })
      }
    }
  } else {
    const { shop, results } = await request<Content<Source & { blog?: { handle: string } }>>(
      query,
      kind === "articles" ? articles : pages,
      variables
    )
    page = results.pageInfo
    for (const item of results.nodes) {
      if (!item.isPublished || !item.publishedAt || !(Date.parse(item.publishedAt) <= Date.now()) || !item.handle) {
        continue
      }
      if (kind === "articles" && !item.blog?.handle) {
        continue
      }
      const path = kind === "articles" ? "/blogs/" + encodeURIComponent(item.blog?.handle ?? "") + "/" : "/pages/"
      const url = safeUrl(shop.primaryDomain.url + path + encodeURIComponent(item.handle))
      if (url) {
        items.push({ id: item.id, kind, title: item.title, url })
      }
    }
  }
  if (page.hasNextPage && (!page.endCursor || page.endCursor === after)) {
    throw new Error("Invalid source cursor")
  }
  return { items, next: page.hasNextPage ? page.endCursor : null }
}
