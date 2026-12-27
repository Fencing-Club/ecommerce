import { expect, it } from "vitest"
import type { AdminQuery } from "../../shared/adminApi"
import { createI18n } from "../src/adminApi"
import { draftFile, readDraft } from "../src/blogWriter/draft"
import { safeUrl, searchSources } from "../src/blogWriter/references"
import { scoreLabel, parseIdeas } from "../src/blogWriter/workspace"

it("keeps references with the working draft and rejects invalid imports", () => {
  const draft = {
    title: "Coffee",
    body: "<p>An example</p>",
    references: [{ title: "Coffee guide", kind: "url" as const, url: "https://example.com/guide" }]
  }
  expect(readDraft(draftFile(draft))).toEqual(draft)
  expect(() => readDraft("{}")).toThrow("Invalid draft")
  expect(() => readDraft(draftFile(draft).replace("https:", "data:"))).toThrow("Invalid URL")
})
it.each(["javascript:alert(1)", "file:///test", "https://login:pass@example.com", "//example.com", "example.com"])(
  "rejects %s",
  (value) => {
    expect(safeUrl(value)).toBeUndefined()
  }
)
const source = {
  title: "Coffee",
  handle: "coffee",
  isPublished: true,
  publishedAt: "2025-01-01T00:00:00Z",
  blog: { handle: "news" }
}
function results(nodes: unknown[]): AdminQuery {
  return async () =>
    Response.json({
      data: {
        shop: { primaryDomain: { url: "https://example.org" } },
        results: { nodes, pageInfo: { hasNextPage: true, endCursor: "next" } }
      }
    }).json()
}
it("links to the article’s own blog and never suggests private or scheduled posts", async () => {
  const query = results([source, { ...source, isPublished: false }, { ...source, publishedAt: "2099-01-01T00:00:00Z" }])
  expect(await searchSources(query, "articles", "coffee", null)).toEqual({
    next: "next",
    items: [{ kind: "articles", title: "Coffee", url: "https://example.org/blogs/news/coffee" }]
  })
})
it("searches published products, escaping search input and excluding missing storefront URLs", async () => {
  let sent
  const query: AdminQuery = async (doc, options) => {
    sent = options?.variables
    return results([
      { ...source, id: "gid://shopify/Product/18", onlineStoreUrl: "https://example.org/products/coffee" },
      { ...source, onlineStoreUrl: null }
    ])(doc, options)
  }
  const { items } = await searchSources(query, "products", 'a"b', "first")
  expect(sent).toEqual({ q: 'published_status:published AND title:"a\\"b"', after: "first" })
  expect(items).toEqual([
    { id: "gid://shopify/Product/18", kind: "products", title: "Coffee", url: "https://example.org/products/coffee" }
  ])
  expect(readDraft(draftFile({ title: "Test", body: "<p></p>", references: items })).references).toEqual(items)
})
it("keeps published page links separate from posts", async () => {
  const { items } = await searchSources(results([source, { ...source, publishedAt: null }]), "pages", "", null)
  expect(items).toEqual([{ kind: "pages", title: "Coffee", url: "https://example.org/pages/coffee" }])
})
it("keeps original five-level scores separate from ten-point feedback", () => {
  const t = (key: string, args?: Record<string, string | number>) =>
    createI18n("en-US").translate("blogWriter.workspace." + key, args)
  for (const value of [1, 4, 9, 10]) {
    expect(scoreLabel({ name: "bw-link-fit", value, scale: "1-10" }, t)).toBe(value + " of 10")
  }
  const original = { name: "bw-writing", value: 4 }
  expect(scoreLabel(original, t)).toBe("5 of 5")
  expect(scoreLabel({ ...original, scale: "0-4" }, t)).toBe("5 of 5")
  expect(scoreLabel({ ...original, scale: "1-10" }, t)).toBe("4 of 10")
  expect(original.value).toBe(4)
  expect(scoreLabel({ name: "custom", value: 0 }, t)).toBe("0")
})
it("imports optional article types without guessing an invalid format", () => {
  const { rows, invalid } = parseIdeas(
    "Studio conversation,Focus,Brief,Interview\nOpen subject\nClock portrait,Focus,Brief,unrecognized",
    []
  )
  expect(rows.map((r) => r.format)).toEqual(["interview", "any"])
  expect(invalid).toEqual([3])
})
