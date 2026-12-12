/**
 * What one storefront page tells search engines, as the structured data checks read it: each JSON-LD script with where
 * it came from (the theme, another app's block, or Merchant Kit's own embed), the live theme, and which Shopify
 * resource the page shows. See docs/structured-data-issues.md.
 */
import { type JsonError, jsonError } from "./jsonSyntax"

/** The `id` of the embed's script, which tells it apart from other JSON-LD on a page. */
const embedScriptId = "merchant-kit-structured-data"

/** Where a script came from. Another app is named by its handle in Shopify's app block markers. */
export type ScriptSource = { kind: "theme" } | { kind: "embed" } | { kind: "app"; app: string }

export type JsonLdNode = Record<string, unknown>

/**
 * One JSON-LD script: its nodes when it's valid JSON, or where it stops being JSON, and the ID of the Shopify section it
 * came in, such as `template--123__main`, which tells which theme file wrote it.
 */
export type PageScript = { source: ScriptSource; body: string; section?: string } & (
  | { nodes: JsonLdNode[]; error?: undefined }
  | { nodes?: undefined; error: JsonError }
)

/** The kinds of page the checks tell apart, which the Issues page filters by. */
export const pageKinds = ["home", "product", "collection", "page", "article"] as const
export type PageKind = (typeof pageKinds)[number]

export const isNode = (value: unknown): value is JsonLdNode =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** A schema.org value that may be one item or several. */
export function list(value: unknown): unknown[] {
  if (value === undefined || value === null) {
    return []
  }
  return Array.isArray(value) ? value : [value]
}

export const nodeTypes = (node: JsonLdNode) =>
  list(node["@type"]).filter((type): type is string => typeof type === "string")

/** The kind of page a storefront path is, or undefined for one the checks skip, such as a blog's own list. */
export function pageKind(path: string): PageKind | undefined {
  const parts = path.split(/[?#]/)[0]?.split("/").filter(Boolean) ?? []
  if (parts.length === 0) {
    return "home"
  }
  // A language or market prefix, such as /fr/products/foil, comes before the page's own path.
  if (
    /^[a-z]{2}(?:-[a-z]{2})?$/i.test(parts[0] ?? "") &&
    ["products", "collections", "pages", "blogs"].includes(parts[1] ?? "")
  ) {
    parts.shift()
  }
  const [area, handle, child] = parts
  if (area === "products" && handle && !child) {
    return "product"
  }
  if (area === "collections" && handle && !child) {
    return "collection"
  }
  if (area === "pages" && handle && !child) {
    return "page"
  }
  if (area === "blogs" && handle && child && parts.length === 3) {
    return "article"
  }
  return undefined
}

const scriptPattern = /<script\b([^>]*)type=["']?application\/ld\+json["']?([^>]*)>([\s\S]*?)<\/script>/gi
const appBlockPattern = /<!--\s*(BEGIN|END) app block(?::\s*shopify:\/\/apps\/([a-z0-9-]+)\/)?[^>]*?-->/gi
const sectionPattern = /<[a-z]+\b[^>]*\bid=["']shopify-section-([^"']+)["']/gi

/** The app whose block surrounds each offset, from Shopify's BEGIN and END app block comments. */
function appRegions(html: string) {
  const regions: { start: number; end: number; app: string }[] = []
  const open: { start: number; app: string }[] = []
  for (const match of html.matchAll(appBlockPattern)) {
    if (match[1]?.toUpperCase() === "BEGIN" && match[2]) {
      open.push({ start: match.index, app: match[2] })
    } else if (match[1]?.toUpperCase() === "END") {
      const begun = open.pop()
      if (begun) {
        regions.push({ ...begun, end: match.index })
      }
    }
  }
  return regions
}

function parse(body: string): { nodes: JsonLdNode[] } | { error: JsonError } {
  const error = jsonError(body)
  if (error) {
    return { error }
  }
  const parsed: unknown = JSON.parse(body)
  return {
    nodes: list(parsed)
      .flatMap((item) => (isNode(item) && Array.isArray(item["@graph"]) ? item["@graph"] : [item]))
      .filter(isNode)
  }
}

/** Every JSON-LD script on a page, in order, with where it came from. */
export function pageScripts(html: string): PageScript[] {
  const regions = appRegions(html)
  // Sections follow each other, so a script is in the last one that started before it.
  const sections = [...html.matchAll(sectionPattern)].map((match) => ({ start: match.index, id: match[1] ?? "" }))
  return [...html.matchAll(scriptPattern)].map((match) => {
    const [, before = "", after = "", raw = ""] = match
    const body = raw.trim()
    const region = regions.findLast(({ start, end }) => start <= match.index && match.index < end)
    let source: ScriptSource = { kind: "theme" }
    if (new RegExp(`\\bid=["']?${embedScriptId}["'\\s>]`).test(`${before} ${after}>`)) {
      source = { kind: "embed" }
    } else if (region) {
      source = { kind: "app", app: region.app }
    }
    const section = sections.findLast(({ start }) => start < match.index)?.id
    return { source, body, ...(section ? { section } : {}), ...parse(body) }
  })
}

/** The live theme's name and ID, from the `Shopify.theme` object Shopify adds to every storefront page. */
export function liveTheme(html: string): { name: string; id: string | undefined } | undefined {
  const theme = html.match(/Shopify\.theme\s*=\s*(\{[^\n;]*\})\s*;/)?.[1]
  if (!theme) {
    return undefined
  }
  try {
    const parsed: unknown = JSON.parse(theme)
    if (!isNode(parsed) || typeof parsed.name !== "string") {
      return undefined
    }
    const id = typeof parsed.id === "number" || typeof parsed.id === "string" ? String(parsed.id) : undefined
    return { name: parsed.name, id }
  } catch {
    return undefined
  }
}

/** The Shopify resource a page shows, such as a product's ID, from the analytics meta Shopify adds to each page. */
export function pageResource(html: string): { type: string; id: string } | undefined {
  const match = html.match(/"resourceType"\s*:\s*"(\w+)"\s*,\s*"resourceId"\s*:\s*(\d+)/)
  return match?.[1] && match[2] ? { type: match[1], id: match[2] } : undefined
}

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

/** Text from HTML, with its character references decoded. */
export function decodeHtml(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (reference, name: string) => {
    if (name.startsWith("#x") || name.startsWith("#X")) {
      return String.fromCodePoint(Number.parseInt(name.slice(2), 16))
    }
    if (name.startsWith("#")) {
      return String.fromCodePoint(Number.parseInt(name.slice(1), 10))
    }
    return entities[name.toLowerCase()] ?? reference
  })
}

const metaContent = (html: string, property: string) =>
  html.match(new RegExp(`<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']*)["']`, "i"))?.[1] ??
  html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+property=["']${property}["']`, "i"))?.[1]

/** The page's own title and image, as it gives them to social sites, or else its `<title>`. */
export function pageSummary(html: string): { title: string | undefined; image: string | undefined } {
  const title = metaContent(html, "og:title") ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
  const image = metaContent(html, "og:image:secure_url") ?? metaContent(html, "og:image")
  return {
    title: title ? decodeHtml(title).replace(/\s+/g, " ").trim() || undefined : undefined,
    image: image ? decodeHtml(image) : undefined
  }
}
