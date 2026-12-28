import { DomUtils, parseDocument } from "htmlparser2"
import { request, type AdminQuery } from "../../../shared/adminApi"
import { researchSource, type Evidence } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { accessToken, adminQuery } from "../shopify"
import { archiveMatches } from "./archiveStore"
import { catalogEntries } from "./catalog"
import { plain, web } from "./content"
import { verifyResearch } from "./research"
import { type Context, type Source, digest, ensure, put, read, syncEnabled } from "./storage"

export type Entry = Omit<Evidence, "excerpt"> & { text: string }
type Item = { title: string; url: string; text: string; gid?: string }
export type StoreNode = {
  id: string
  title: string
  body?: string
  onlineStoreUrl?: string
  handle?: string
  isPublished?: boolean
  publishedAt?: string
  blog?: { handle: string }
}
export const fields = {
  articles: "id title body handle isPublished publishedAt blog { handle }",
  pages: "id title body handle isPublished publishedAt",
  products: "id title body:description onlineStoreUrl handle publishedAt"
}
export function storeItem(kind: keyof typeof fields, base: string, node: StoreNode): Item | undefined {
  let url = node.onlineStoreUrl
  if (kind === "products" && !url && node.handle && node.publishedAt && Date.parse(node.publishedAt) <= Date.now()) {
    url = base + "/products/" + encodeURIComponent(node.handle)
  }
  if (kind !== "products") {
    if (!node.isPublished || !node.publishedAt || !(Date.parse(node.publishedAt) <= Date.now()) || !node.handle) {
      return
    }
    if (kind === "articles" && !node.blog?.handle) {
      return
    }
    url =
      base +
      (kind === "pages" ? "/pages/" : "/blogs/" + encodeURIComponent(node.blog?.handle ?? "") + "/") +
      encodeURIComponent(node.handle)
  }
  if (!url) {
    return
  }
  return { gid: node.id, title: node.title, text: plain(node.body ?? "") || node.title, url: web(url) }
}
function allowed(ctx: Context, url: string) {
  const address = new URL(web(url))
  ensure(
    address.protocol === "https:" &&
      !address.port &&
      !address.search &&
      !address.hash &&
      ctx.env.BLOG_FEEDS?.split(",").includes(address.href),
    "feed"
  )
  return address
}
/** The operator allowlist contains complete reviewed public URLs. Never follow a feed into another request. */
export async function fetchFeed(ctx: Context, url: string, limit: number, exclude: string) {
  const address = allowed(ctx, url)
  const response = await fetch(address.href, {
    redirect: "manual",
    signal: AbortSignal.timeout(12000),
    headers: { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" }
  })
  ensure(response.ok && response.body, "feed")
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let xml = ""
  let bytes = 0
  for (;;) {
    const part = await reader.read()
    if (part.done) {
      break
    }
    bytes += part.value.length
    if (bytes > 1500000) {
      await reader.cancel()
      ensure(false, "feed")
    }
    xml += decoder.decode(part.value, { stream: true })
  }
  xml += decoder.decode()
  ensure(!/<!DOCTYPE|<!ENTITY/iu.test(xml), "feed")
  const root = parseDocument(xml, { xmlMode: true })
  const entries = DomUtils.findAll((node) => node.name === "entry" || node.name === "item", root.children)
  const items: Item[] = []
  const seen = new Set<string>()
  for (const node of entries) {
    const find = (tag: string) => DomUtils.findOne((n) => n.name === tag, node.children, false)
    const text = (tag: string) => {
      const child = find(tag)
      return child ? DomUtils.textContent(child).trim() : ""
    }
    const href = find("link")?.attribs.href || text("link")
    const title = plain(text("title"))
    const content = plain(text("content:encoded") || text("content") || text("description") || text("summary"))
    if (!href || !title || !content || !URL.canParse(href, address)) {
      continue
    }
    const link = new URL(href, address)
    if (link.origin !== address.origin || link.username || link.password) {
      continue
    }
    link.hash = ""
    link.search = ""
    if (
      seen.has(link.href) ||
      (exclude && [title, link.href].join(" ").toLowerCase().includes(exclude.toLowerCase()))
    ) {
      continue
    }
    seen.add(link.href)
    items.push({ title, text: content, url: link.href })
    if (items.length === limit) {
      break
    }
  }
  ensure(items.length, "feed")
  return { items, removed: [], skipped: entries.length - items.length, next: undefined }
}
export async function entry(source: Source, item: Item): Promise<Entry> {
  const text = item.text.slice(0, 12000)
  const title = item.title.slice(0, 250)
  return {
    title,
    url: item.url,
    text,
    kind: source.kind,
    source: source.id,
    id: item.gid ?? (await digest(item.url)),
    version: await digest(JSON.stringify([title, item.url, text]))
  }
}
export async function background(ctx: Context) {
  const token = await accessToken(ctx.env, ctx.row.shop)
  ensure(token, "denied")
  return adminQuery(ctx.row.shop, token)
}
export async function refresh(ctx: Context, s: Source) {
  ensure(syncEnabled(ctx.row.manifest, s), "paused")
  ensure(s.kind === "feed")
  s.attempted = Date.now()
  const page = await fetchFeed(ctx, s.url, s.limit, s.exclude)
  s.fetched = Date.now()
  s.skipped = page.skipped
  const docs = (await Promise.all(page.items.map((item) => entry(s, item)))).sort((a, b) => a.id.localeCompare(b.id))
  const last = s.index ? await read<Entry[]>(ctx, s.index) : []
  if (
    !s.index ||
    docs.length !== last.length ||
    docs.some((doc, i) => doc.version !== last[i].version || doc.id !== last[i].id)
  ) {
    const saved = await put(ctx, docs, s.id)
    s.index = saved.key
    s.bytes = saved.bytes
    s.changed = Date.now()
  }
  s.count = docs.length
  s.completed = s.attempted
  s.full = s.completed
  s.unavailable = false
  s.retry = undefined
  return true
}
export function permitted(s: Source, products: boolean, content: boolean) {
  return !s.unavailable && (s.kind === "feed" || (s.kind === "products" ? products : content))
}
export async function search(
  ctx: Context,
  term: string,
  products: boolean,
  content: boolean,
  requested?: unknown,
  query?: AdminQuery,
  related = false
) {
  ensure(!requested || (Array.isArray(requested) && requested.length <= 8))
  const selected = Array.isArray(requested)
    ? requested.map((v: unknown) => {
        ensure(isRecord(v))
        return v
      })
    : undefined
  const words = [
    ...new Set(
      term
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/gu)
        .filter((w) =>
          related
            ? w.length > 2 &&
              !/^(?:and|the|how|for|with|your|from|are|our|what|why|when|where|you|can|that|this)$/u.test(w)
            : w.length > 1
        )
    )
  ].slice(0, 10)
  const results: { match: Evidence; rank: number }[] = related ? [] : await archiveMatches(ctx, term, selected)
  for (const s of ctx.row.manifest.sources) {
    if (related && s.kind !== "products" && s.kind !== "articles") {
      continue
    }
    if (
      (!s.index && !s.catalog) ||
      !permitted(s, products, content) ||
      (selected && !selected.some((v) => v.source === s.id))
    ) {
      continue
    }
    if (s.kind === "feed") {
      allowed(ctx, s.url)
    }
    const ids = selected?.flatMap((p) => (p.source === s.id && typeof p.id === "string" ? [p.id] : []))
    const docs = await catalogEntries(ctx, s, ids ? [] : words, ids, 40)
    for (const doc of docs) {
      const pin = selected?.find((v) => v.id === doc.id && v.source === s.id && v.version === doc.version)
      if (selected && !pin) {
        continue
      }
      const { text, ...metadata } = doc
      const title = doc.title.toLowerCase()
      const lower = text.toLowerCase()
      const rank = words.reduce((total, w) => total + (title.includes(w) ? 3 : 0) + (lower.includes(w) ? 1 : 0), 0)
      if (!selected && words.length && !rank) {
        continue
      }
      const offset = Math.max(0, lower.indexOf(words.find((word) => lower.includes(word)) ?? "") - 80)
      const excerpt =
        typeof pin?.excerpt === "string" && pin.excerpt.length <= 1200 && pin.excerpt && text.includes(pin.excerpt)
          ? pin.excerpt
          : text.slice(offset, offset + 1200)
      results.push({ rank, match: { ...metadata, excerpt } })
    }
  }
  if (selected) {
    for (const pin of selected.filter((item) => item.source === researchSource)) {
      const match = await verifyResearch(ctx, pin)
      ensure(!results.some((entry) => entry.match.id === match.id), "stale")
      results.push({ rank: 0, match })
    }
    ensure(selected.length === results.length, "stale")
  }
  const ranked = results.toSorted((a, b) => b.rank - a.rank).map((r) => r.match)
  if (related) {
    if (!words.length) {
      return []
    }
    const productsFound = ranked.filter((r) => r.kind === "products")
    const articlesFound = ranked.filter((r) => r.kind === "articles")
    const paired: Evidence[] = []
    for (let i = 0; i < 20; i++) {
      if (productsFound[i]) {
        paired.push(productsFound[i])
      }
      if (articlesFound[i]) {
        paired.push(articlesFound[i])
      }
    }
    return paired.slice(0, 20)
  }
  const matches = ranked.slice(0, 20)
  if (selected && query) {
    await live(matches, query)
  }
  return matches
}
export async function live(matches: Evidence[], query: AdminQuery) {
  for (const match of matches) {
    const kind = match.kind
    if (kind === "feed") {
      continue
    }
    const data = await request<{ shop: { primaryDomain: { url: string } }; node: StoreNode | null }>(
      query,
      `query WriterCheck($id:ID!){shop{primaryDomain{url}} node(id:$id){...on ${{ products: "Product", articles: "Article", pages: "Page" }[kind]}{${fields[kind]}}}}`,
      { id: match.id }
    )
    const item = data.node && storeItem(kind, data.shop.primaryDomain.url, data.node)
    ensure(
      item &&
        item.gid === match.id &&
        item.url === match.url &&
        match.version ===
          (await digest(JSON.stringify([item.title.slice(0, 250), item.url, item.text.slice(0, 12000)]))),
      "stale"
    )
  }
}
