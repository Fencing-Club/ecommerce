import { DomUtils, parseDocument } from "htmlparser2"
import { retryAfter } from "../busyStore"
import type { Env } from "../shopify"
import { ensure, type Source } from "./storage"

export class CrawlFailure extends Error {
  constructor(
    reason: string,
    readonly wait = 0,
    readonly status?: number
  ) {
    super(reason)
  }
}

export function approvedSeed(env: Env, href: string) {
  const seed = new URL(href)
  ensure(
    seed.protocol === "https:" &&
      !seed.port &&
      !seed.username &&
      !seed.password &&
      !seed.hash &&
      !seed.search &&
      env.BLOG_FEEDS?.split(",").includes(seed.href),
    "feed"
  )
  return seed
}
export function normalizeLink(seed: URL, value: string, prefix = "/") {
  if (!value || value.length > 2048 || !URL.canParse(value, seed)) {
    return
  }
  const url = new URL(value, seed)
  if (url.protocol === "http:" && url.host === seed.host && seed.protocol === "https:") {
    url.protocol = "https:"
  }
  if (
    url.origin !== seed.origin ||
    url.username ||
    url.password ||
    !url.pathname.startsWith(prefix) ||
    /%(?:2f|5c|00|25)/iu.test(url.pathname)
  ) {
    return
  }
  url.hash = ""
  for (const key of new Set(url.searchParams.keys())) {
    if (/^(?:utm_.+|gclid|fbclid|mc_cid|mc_eid)$/iu.test(key)) {
      url.searchParams.delete(key)
    }
  }
  url.searchParams.sort()
  return url.href
}
type Rule = NonNullable<Source["robots"]>[number]
export function parsePolicy(text: string) {
  let delay = 0
  const rules: Rule[] = []
  const specific: Rule[] = []
  // Some publishers omit the agent line entirely. Honor their restrictions for all crawlers.
  let agents: string[] = /^\s*user-agent\s*:/imu.test(text) ? [] : ["*"],
    started = false
  for (const raw of text.split(/\r?\n/u)) {
    const row = raw.split("#")[0].trim()
    const sep = row.indexOf(":")
    if (sep < 0) {
      continue
    }
    const name = row.slice(0, sep).toLowerCase().trim()
    const value = row.slice(sep + 1).trim()
    if (name === "user-agent") {
      if (started) {
        agents = []
      }
      agents.push(value.toLowerCase())
      started = false
    } else if (name === "crawl-delay" && (agents.includes("*") || agents.includes("merchantkitbot"))) {
      delay = Math.max(delay, Math.ceil(Number(value)))
      ensure(Number.isSafeInteger(delay) && delay <= 43200, "feed")
      started = true
    } else if (name === "allow" || name === "disallow") {
      started = true
      const rule = { allow: name === "allow", path: value }
      if (agents.includes("merchantkitbot")) {
        specific.push(rule)
      } else if (agents.includes("*")) {
        rules.push(rule)
      }
    }
  }
  const active = (specific.length ? specific : rules).filter((r) => r.path)
  ensure(active.length <= 500 && JSON.stringify(active).length < 36000, "feed")
  return { rules: active, delay }
}
function matches(path: string, pattern: string) {
  const end = pattern.endsWith("$")
  const parts = (end ? pattern.slice(0, -1) : pattern).split("*")
  if (parts.length === 1) {
    return end ? path === pattern.slice(0, -1) : path.startsWith(pattern)
  }
  if (!path.startsWith(parts[0])) {
    return false
  }
  let at = parts[0].length
  const tail = parts.pop() ?? ""
  for (const part of parts.slice(1)) {
    const next = path.indexOf(part, at)
    if (next < 0) {
      return false
    }
    at = next + part.length
  }
  return end ? path.slice(at).endsWith(tail) : path.includes(tail, at)
}
export function permittedPath(url: URL, rules: Rule[]) {
  let best: Rule | undefined
  for (const rule of rules) {
    if (
      matches(url.pathname + url.search, rule.path) &&
      (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow))
    ) {
      best = rule
    }
  }
  return best?.allow ?? true
}
export async function fetchPublic(seed: URL, url: URL, mode: "robots" | "map" | "page", etag?: string | null) {
  ensure(url.origin === seed.origin && !url.username && !url.password, "feed")
  const response = await fetch(url.href, {
    redirect: "manual",
    credentials: "omit",
    signal: AbortSignal.timeout(18000),
    headers: {
      "User-Agent": "MerchantKitBot/1.0 (+https://merchantkit.io)",
      Accept:
        mode === "page"
          ? "text/html, application/xhtml+xml"
          : "application/xml, text/xml, application/rss+xml, application/atom+xml, text/plain, application/gzip",
      ...(etag ? { "If-None-Match": etag } : {})
    }
  })
  if (mode === "robots" && response.status === 404) {
    return { text: "", etag: null, unchanged: false }
  }
  if (response.status === 304 && etag) {
    return { text: "", etag, unchanged: true }
  }
  if (response.status === 429 || response.status >= 500) {
    const wait = Math.max(30, Math.min(86400, retryAfter(response) ?? 30))
    if (mode !== "page") {
      console.warn("Publication refresh deferred", { mode, status: response.status, wait })
    }
    throw new CrawlFailure("busy", wait, response.status)
  }
  if (!response.ok || !response.body) {
    throw new CrawlFailure(response.status === 404 || response.status === 410 ? "gone" : "denied")
  }
  const type = response.headers.get("content-type") ?? ""
  if (mode === "page" && type && !/^(?:text\/html|application\/xhtml\+xml)\b/iu.test(type)) {
    throw new CrawlFailure("format")
  }
  const directives = response.headers.get("x-robots-tag") ?? ""
  if (
    /\b(?:none|noai)\b/iu.test(directives) ||
    (mode === "page" ? /\bnoindex\b/iu : /\bnofollow\b/iu).test(directives)
  ) {
    throw new CrawlFailure("restricted")
  }
  const zipped =
    mode === "map" && !response.headers.get("content-encoding") && (/gzip/iu.test(type) || url.pathname.endsWith(".gz"))
  const reader = (zipped ? response.body.pipeThrough(new DecompressionStream("gzip")) : response.body).getReader()
  const decoder = new TextDecoder()
  const limit = { robots: 512000, map: 52428800, page: 3000000 }[mode]
  let text = "",
    bytes = 0
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) {
      break
    }
    bytes += chunk.value.byteLength
    if (bytes > limit) {
      await reader.cancel()
      throw new CrawlFailure("size")
    }
    text += decoder.decode(chunk.value, { stream: true })
  }
  text += decoder.decode()
  return { text, etag: response.headers.get("etag")?.slice(0, 450) ?? null, unchanged: false }
}
// Fetch a known language variant directly. Redirect targets never become crawl candidates.
export function languageVariant(url: URL, language?: string) {
  if (!language) {
    return url
  }
  ensure(/^[\w-]{1,48}$/u.test(language) && !url.searchParams.has("lang"), "feed")
  const variant = new URL(url)
  variant.searchParams.set("lang", language)
  return variant
}
export async function policy(env: Env, url: string, language?: string) {
  const seed = approvedSeed(env, url)
  const robots = languageVariant(new URL("/robots.txt", seed), language)
  const { rules, delay } = parsePolicy((await fetchPublic(seed, robots, "robots")).text)
  ensure(permittedPath(seed, rules), "feed")
  return { rules, delay }
}

function headlines(html: string) {
  const root = parseDocument(html)
  const restricted = DomUtils.findOne(
    (n) =>
      n.name === "meta" &&
      /^(?:robots|merchantkitbot)$/iu.test(n.attribs.name ?? "") &&
      /\b(?:none|noai|noindex|nofollow)\b/iu.test(n.attribs.content ?? ""),
    root.children
  )
  if (restricted) {
    throw new CrawlFailure("restricted")
  }
  const posts = DomUtils.findAll(
    (n) => n.name === "article" || /(?:^|\s)blog[-_]?(?:post|item|box)(?:$|\s)/iu.test(n.attribs.class ?? ""),
    root.children
  )
  const links: string[] = []
  for (const post of posts) {
    const heading = DomUtils.findOne((n) => /^h[1-3]$/u.test(n.name), post.children)
    const anchor = post.name === "a" ? post : heading && DomUtils.findOne((n) => n.name === "a", heading.children)
    if (anchor?.attribs.href && !/\b(?:nofollow|ugc|sponsored)\b/iu.test(anchor.attribs.rel ?? "")) {
      links.push(anchor.attribs.href)
    }
  }
  return links
}

export type Location = { url: string; kind: "map" | "page"; modified?: string }
export function locations(
  xml: string,
  seed: URL,
  prefix: string,
  exclude: string,
  publication?: Source["publication"]
) {
  if (!publication?.headlines && /<!DOCTYPE|<!ENTITY/iu.test(xml)) {
    throw new CrawlFailure("format")
  }
  const found = new Map<string, Location>()
  let skipped = 0
  function add(value: string, kind: Location["kind"], stamp?: string) {
    const url = normalizeLink(seed, value, kind === "map" ? "/" : prefix)
    const path = url && new URL(url).pathname
    if (
      !url ||
      !path ||
      url === seed.href ||
      (kind === "page" &&
        (publication?.excludedPaths?.includes(path) ||
          (publication?.directChildren && !/^[^/]+\/?$/u.test(path.slice(prefix.length))) ||
          (exclude && url.toLowerCase().includes(exclude.toLowerCase())) ||
          /\.(?:png|jpg|jpeg|webp|gif|pdf|mp4|svg|zip)(?:\?|$)/iu.test(url)))
    ) {
      skipped++
      return
    }
    const modified = stamp && Number.isFinite(Date.parse(stamp)) ? new Date(stamp).toISOString() : undefined
    if (!found.has(url)) {
      found.set(url, { kind, url, modified })
    }
    if (found.size > 50000) {
      throw new CrawlFailure("size")
    }
  }
  if (publication?.headlines) {
    for (const href of headlines(xml)) {
      add(href, "page")
    }
  } else if (/^\s*(?:<\?xml[^>]*>\s*)?<(?:rss|feed|rdf:RDF)\b/iu.test(xml)) {
    const root = parseDocument(xml, { xmlMode: true })
    for (const item of DomUtils.findAll((n) => n.name === "entry" || n.name === "item", root.children)) {
      const link = DomUtils.findOne(
        (n) => n.name === "link" && (!n.attribs.rel || n.attribs.rel === "alternate"),
        item.children,
        false
      )
      if (link) {
        add(link.attribs.href || DomUtils.textContent(link).trim(), "page")
      }
    }
  } else {
    // Parse each entry independently so large sitemaps never build a 50,000-node tree.
    if (!/<(?:\w+:)?(?:urlset|sitemapindex)\b/iu.test(xml) || !/<\/(?:\w+:)?(?:urlset|sitemapindex)>/iu.test(xml)) {
      throw new CrawlFailure("format")
    }
    for (const record of xml.matchAll(/<(?:\w+:)?(sitemap|url)(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?\1\s*>/giu)) {
      const root = parseDocument(record[2], { xmlMode: true })
      const field = (name: string) => {
        const n = DomUtils.findOne((el) => el.name.split(":").at(-1) === name, root.children, false)
        return n ? DomUtils.textContent(n).trim() : ""
      }
      add(field("loc"), record[1] === "url" ? "page" : "map", field("lastmod"))
    }
  }
  if (!found.size && !skipped) {
    throw new CrawlFailure("empty")
  }
  return { items: [...found.values()], skipped }
}
