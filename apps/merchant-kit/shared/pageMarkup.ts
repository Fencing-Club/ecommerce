/**
 * What one storefront page tells search engines, as the structured data checks read it: each JSON-LD script with where
 * it came from (the theme, another app's block, or Merchant Kit's own embed), the live theme, and which Shopify
 * resource the page shows. See docs/structured-data-issues.md.
 */
import { Parser } from "htmlparser2"
import { type JsonError, jsonError } from "./jsonSyntax"

/** The `id` of the embed's script, which tells it apart from other JSON-LD on a page. */
const embedScriptId = "store-schema-publisher"

/** Where a script came from. Another app is named by its handle in Shopify's app block markers. */
export type ScriptSource = { kind: "unknown" } | { kind: "theme" } | { kind: "embed" } | { kind: "app"; app: string }

export const sourceKey = (source: ScriptSource) => (source.kind === "app" ? `app:${source.app}` : source.kind)

export type JsonLdNode = Record<string, unknown>

/**
 * One JSON-LD script: its nodes when it's valid JSON, or where it stops being JSON, and the ID of the Shopify section it
 * came in, such as `template--123__main`, which tells which theme file wrote it.
 */
export type StoreReference = "organization" | "return-policy" | "shipping"
export type PageScript = {
  source: ScriptSource
  body: string
  section?: string
  supplement?: boolean
  unresolved?: StoreReference[]
} & ({ nodes: JsonLdNode[]; error?: undefined } | { nodes?: undefined; error: JsonError })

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

function parse(body: string): { nodes: JsonLdNode[] } | { error: JsonError } {
  let error: JsonError | undefined
  try {
    error = jsonError(body)
  } catch {
    return { error: { problem: "unexpected", offset: 0, line: 1, column: 1 } }
  }
  if (error) {
    return { error }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return { error: { problem: "unexpected", offset: 0, line: 1, column: 1 } }
  }
  return {
    nodes: list(parsed)
      .flatMap((item) => (isNode(item) && Array.isArray(item["@graph"]) ? item["@graph"] : [item]))
      .filter(isNode)
  }
}

/** Every JSON-LD script on a page, in order, with where it came from. */
export function pageScripts(html: string): PageScript[] {
  return readMarkup(html).scripts
}

// Read a single nested product without fabricating a JSON-LD script. Ignore other vocabularies,
// disconnected scopes, itemref joins and ambiguous repeated values.
function productMicrodata() {
  const scopes: { depth: number; node?: JsonLdNode }[] = []
  const fields = new Set([
    "name",
    "url",
    "image",
    "brand",
    "sku",
    "gtin",
    "gtin8",
    "gtin12",
    "gtin13",
    "gtin14",
    "mpn",
    "isbn",
    "price",
    "lowPrice",
    "priceCurrency",
    "availability",
    "ratingValue",
    "ratingCount",
    "reviewCount",
    "bestRating",
    "worstRating"
  ])
  const children = new Set(["offers", "hasVariant", "aggregateRating", "priceSpecification", "brand"])
  let product: JsonLdNode | undefined
  let uncertain = false
  let capture: { node: JsonLdNode; key: string; depth: number; text: string } | undefined
  let remaining = 1000
  function add(node: JsonLdNode, key: string, value: unknown) {
    if (!Object.hasOwn(node, key)) {
      node[key] = value
    } else if (["hasVariant", "offers", "image"].includes(key)) {
      node[key] = [...list(node[key]), value]
    } else if (node[key] !== value) {
      uncertain = true
    }
  }
  return {
    open(attrs: Record<string, string>, depth: number) {
      if (uncertain) {
        return
      }
      const parent = scopes.at(-1)?.node
      const key = attrs.itemprop?.trim()
      if ("itemscope" in attrs) {
        const type = attrs.itemtype?.match(/^https?:\/\/schema\.org\/(\w+)$/)?.[1]
        const node: JsonLdNode | undefined = type ? { "@type": type } : undefined
        if (parent && node && key && children.has(key)) {
          add(parent, key, node)
        } else if (type === "Product" || type === "ProductGroup") {
          if (product) {
            uncertain = true
          }
          product = node
        } else if (parent && key && children.has(key)) {
          uncertain = true
        }
        scopes.push({ depth, node })
        if (scopes.length > 48 || attrs.itemref || --remaining < 0) {
          uncertain = true
        }
      } else if (parent && key) {
        if (--remaining < 0 || /\s/.test(key)) {
          uncertain = true
          return
        }
        if (!fields.has(key)) {
          return
        }
        const value = attrs.content ?? attrs.href ?? attrs.src ?? attrs.value
        if (value !== undefined) {
          add(parent, key, value.trim())
        } else if (capture) {
          uncertain = true
        } else {
          capture = { node: parent, key, depth, text: "" }
        }
      }
    },
    text(value: string) {
      if (capture) {
        capture.text = (capture.text + value).slice(0, 512)
      }
    },
    close(depth: number) {
      if (capture?.depth === depth) {
        add(capture.node, capture.key, capture.text.trim())
        capture = undefined
      }
      if (scopes.at(-1)?.depth === depth) {
        scopes.pop()
      }
    },
    product() {
      return uncertain || !product || !product.name || (!product.offers && !product.hasVariant) ? undefined : product
    }
  }
}

type Market = { country: string; locale: string }

function marketValues(country?: string, locale?: string): Market | undefined {
  if (country && /^[A-Z]{2}$/.test(country) && locale && /^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}$/i.test(locale)) {
    return { country, locale }
  }
}

/** Read only Shopify's literal bootstrap assignments. Never execute scripts or join evidence across scripts. */
function shopifyMarket(shop: string) {
  let bootstrap: Market | undefined
  let ambiguous = false
  let body: string | undefined
  return {
    open(attrs: Record<string, string>) {
      const type = attrs.type?.split(";")[0]?.trim().toLowerCase()
      if (attrs.src === undefined && (!type || /^(?:application|text)\/javascript$/.test(type))) {
        body = ""
      }
    },
    text(value: string) {
      if (body !== undefined && body.length <= 8192) {
        body += value.slice(0, 8193 - body.length)
      }
    },
    close() {
      const script = body
      body = undefined
      // Shopify's payment button also initializes the namespace, without declaring a market.
      if (
        !script ||
        !/^\s*(?:var Shopify\s*=\s*Shopify\s*\|\|\s*\{\s*\}\s*;\s*)?Shopify\.(?:shop|locale|country)\s*=(?!=)/.test(
          script
        )
      ) {
        return
      }
      const header = script.match(
        /^\s*var Shopify\s*=\s*Shopify\s*\|\|\s*\{\s*\}\s*;\s*Shopify\.shop\s*=\s*"([a-z0-9-]+\.myshopify\.com)"\s*;\s*Shopify\.locale\s*=\s*"([\w-]+)"\s*;\s*Shopify\.currency\s*=\s*\{[^;\n]*\}\s*;\s*Shopify\.country\s*=\s*"([A-Z]{2})"\s*;\s*Shopify\.theme\s*=/
      )
      if (
        !header ||
        script.length > 8192 ||
        header[1] !== shop ||
        bootstrap ||
        !liveTheme(script)?.id ||
        /Shopify\.(?:shop|locale|country)\s*=/.test(script.slice(header[0].length))
      ) {
        ambiguous = true
        return
      }
      bootstrap = marketValues(header[3], header[2])
      if (!bootstrap) {
        ambiguous = true
      }
    },
    resolve(marker: string | undefined, embed: Market | undefined) {
      if (
        ambiguous ||
        (marker !== undefined && (!marker || !embed)) ||
        (embed &&
          bootstrap &&
          (embed.country !== bootstrap.country || embed.locale.toLowerCase() !== bootstrap.locale.toLowerCase()))
      ) {
        return
      }
      return embed ?? bootstrap
    }
  }
}

export function readMarkup(html: string, marketShop?: string) {
  const evidence = marketShop ? shopifyMarket(marketShop) : undefined
  let embedMarket: Market | undefined
  const microdata = productMicrodata()
  const inline = new Set<string>()
  let baseHref: string | undefined
  let canonical: string | undefined
  let market: string | undefined
  let productMarkup = false
  let expectsStoreLinks = false
  let remaining = 512000
  let exceeded = false
  const scripts: PageScript[] = []
  const blocks: (string | undefined)[] = []
  const sections = new Map<number, string>()
  let depth = 0
  let inert = 0
  let pending: { body: string; source: ScriptSource; section?: string } | undefined
  const parser = new Parser({
    oncomment(comment) {
      if (inert || pending) {
        return
      }
      const match = /^\s*(BEGIN|END) app block(?::\s*shopify:\/\/apps\/([a-z0-9-]+)\/|\s*$)/i.exec(comment)
      if (match?.[1]?.toLowerCase() === "begin") {
        blocks.push(match[2])
      } else if (match && (!match[2] || match[2] === blocks.at(-1))) {
        blocks.pop()
      }
    },
    onopentag(tag, attrs) {
      depth++
      if (tag === "template" || tag === "noscript") {
        inert++
      }
      if (inert) {
        return
      }
      if (tag === "base" && baseHref === undefined) {
        baseHref = attrs.href
      }
      if (tag === "link" && attrs.rel?.toLowerCase() === "canonical") {
        canonical = canonical === undefined ? (attrs.href ?? "") : ""
      }
      if (tag === "meta" && attrs.name === "store-schema-facts" && attrs.content === "v1") {
        embedMarket = marketValues(attrs["data-country"], attrs["data-locale"])
        productMarkup = attrs["data-product-markup"] === "v1"
        market =
          market === undefined && attrs["data-template"] && attrs["data-country"] && attrs["data-locale"]
            ? JSON.stringify([attrs["data-template"], attrs["data-country"], attrs["data-locale"]])
            : ""
      }
      microdata.open(attrs, depth)
      for (const name of [attrs.itemtype, attrs.typeof, attrs.itemprop, attrs.property]) {
        if (!name) {
          continue
        }
        for (const item of name.split(/\s+/)) {
          const local = item.replace(/^https?:\/\/schema\.org\/|^schema:/i, "")
          if (/^[a-zA-Z0-9]\w{0,80}$/.test(local)) {
            inline.add(local)
          }
        }
      }
      if (attrs.id?.startsWith("shopify-section-")) {
        sections.set(depth, attrs.id.slice(16))
      }
      if (tag !== "script") {
        return
      }
      if (attrs.type?.split(";")[0]?.trim().toLowerCase() !== "application/ld+json") {
        evidence?.open(attrs)
        return
      }
      const app = blocks.at(-1)
      if (attrs["data-store-schema-references"] === "v1") {
        expectsStoreLinks = true
      }
      let source: ScriptSource = { kind: "unknown" }
      const supplement = attrs.id === "store-schema-supplement" && attrs["data-store-schema"] === "coverage-v1"
      // Static links belong to the original response. Only a later supplement can prove a gap was filled.
      const links = attrs.id === "store-schema-offer-links" && attrs["data-store-schema-references"] === "v1"
      if ((attrs.id === embedScriptId && attrs["data-store-schema"] === "store-facts-v1") || links || supplement) {
        source = { kind: "embed" }
      } else if (app) {
        source = { kind: "app", app }
      }
      pending = {
        source,
        body: "",
        section: [...sections.values()].at(-1),
        ...(supplement ? { supplement: true } : {})
      }
    },
    ontext(text) {
      if (!inert && !pending) {
        evidence?.text(text)
        microdata.text(text)
      }
      if (pending) {
        remaining -= text.length
        if (remaining < 0 || scripts.length >= 80) {
          exceeded = true
        }
        if (!exceeded) {
          pending.body += text
        }
      }
    },
    onclosetag(tag) {
      microdata.close(depth)
      sections.delete(depth--)
      if (tag === "template" || tag === "noscript") {
        inert--
      }
      if (tag === "script" && !inert && !pending) {
        evidence?.close()
      }
      if (tag === "script" && pending) {
        if (exceeded || scripts.length >= 80) {
          exceeded = true
          pending = undefined
          return
        }
        const body = pending.body.trim()
        scripts.push({ ...pending, body, ...parse(body) })
        pending = undefined
      }
    }
  })
  parser.end(html)
  return {
    scripts,
    inline,
    baseHref,
    canonical,
    listingMarket: evidence?.resolve(market, embedMarket),
    market,
    productMarkup: Boolean(market) && productMarkup,
    exceeded,
    inlineProduct: microdata.product(),
    expectsStoreLinks: expectsStoreLinks || market !== undefined
  }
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
    if (parsed.role !== undefined && parsed.role !== "main") {
      return undefined
    }
    const id =
      parsed.role === "main" &&
      (typeof parsed.id === "number" || typeof parsed.id === "string") &&
      /^\d+$/.test(String(parsed.id))
        ? String(parsed.id)
        : undefined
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

const character = (n: number) => (n <= 0x10ffff ? String.fromCodePoint(n) : "�")
const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

/** Text from HTML, with its character references decoded. */
export function decodeHtml(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (reference, name: string) => {
    if (name.startsWith("#x") || name.startsWith("#X")) {
      return character(Number.parseInt(name.slice(2), 16))
    }
    if (name.startsWith("#")) {
      return character(Number.parseInt(name.slice(1), 10))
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

/** Keep JSON structure and line numbers without copying URL credentials or access tokens into reports. */
export function safeEvidence(value: string) {
  return value
    .replace(/\\\//g, "/")
    .replace(/(https?:\/\/)[^/\s"<>]*@/gi, "$1")
    .replace(/(https?:\/\/[^\s"<>?]+)\?[^"\s<>]*/gi, "$1")
    .replace(
      /("(?:password|access[_-]?token|authorization|api[_-]?key|secret|cookie)"\s*:\s*)"(?:[^"\\]|\\.)*"/gi,
      '$1"[redacted]"'
    )
    .replace(/\bBearer\s+[\w.~+/-]+=*/gi, "[redacted]")
}

/** Keep review text and personal identifiers out of stored and historical code samples. */
export function scriptEvidence(body: string, sensitive = false) {
  if (
    sensitive ||
    /"(?:[^"]{0,90}[:/#])?(?:author|creator|contributor|reviews?|reviewBody|Person|[A-Za-z]*Review)"/i.test(body)
  ) {
    return "[redacted]"
  }
  return safeEvidence(body)
}
