import { eq } from "drizzle-orm"
import { liveTheme, pageKind, readMarkup } from "../../shared/pageMarkup"
import {
  embedCode,
  otherStoreMarkup,
  productPolicyMarkup,
  type StorefrontCheck,
  themeName
} from "../../shared/storefrontCheck"
import { isBusy, retryAfter } from "./busyStore"
import { type Signer, storefrontSigner, visit } from "./crawlerSignatures"
import { database } from "./db"
import { structuredDataSettings } from "./db/schema"
import type { Env } from "./shopify"
import { renderedMarkup } from "./structuredDataBrowser"
import { type BusyWait, openStorefront, type Storefront } from "./structuredDataChecks"
import { coverageReport } from "./structuredDataCoverage"
import { storefrontGraph } from "./structuredDataGraph"
import { readDocument } from "./structuredDataResponse"

function competingStoreFacts(graph: Awaited<ReturnType<typeof storefrontGraph>>, origin: string) {
  return graph.observations.some(
    (entry) => entry.source === "storefront" && entry.entity === origin + "/#organization" && entry.property !== "@type"
  )
}

function uncertainStore(graph: Awaited<ReturnType<typeof storefrontGraph>>, origin: string) {
  return (
    !graph.complete ||
    graph.scripts.some((s) => s.error) ||
    [...graph.inline].some((t) => /Store$|Business$|^Organization$|^Corporation$/.test(t)) ||
    competingStoreFacts(graph, origin)
  )
}

/**
 * Seconds the check waits before trying a busy store again: Shopify's Retry-After up to the most, or the usual. Staff
 * wait for the answer, so a busy store gets one more try after a few seconds rather than a long wait.
 */
const busyWait: BusyWait = { usual: 2, least: 0, most: 5 }

const pause = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000))

/**
 * A storefront page, fetched as a visitor would, with the password's cookie when the store is closed, and signed. A
 * redirect is an answer of its own, so the cookie never leaves the store.
 */
async function page(url: string, { cookie, sign }: Storefront) {
  const headers = { "user-agent": "Structured Data storefront check", ...(cookie ? { cookie } : {}) }
  const load = () => visit(url, headers, sign, false)
  const first = await load()
  if (!isBusy(first)) {
    return first
  }
  await first.body?.cancel().catch(() => undefined)
  await pause(Math.min(busyWait.most, retryAfter(first) ?? busyWait.usual))
  return load()
}

const isPasswordPage = (response: Response) =>
  new URL(response.url, "https://example.invalid").pathname.startsWith("/password")

/** Sample published handles only. Unknown templates and markets stay explicitly unknown. */
async function productHandles(storefront: Storefront) {
  const { origin } = storefront
  const response = await page(origin + "/products.json?limit=12", storefront)
  if (!response.ok || isPasswordPage(response) || new URL(response.url).origin !== origin) {
    return null
  }
  const text = await readDocument(response)
  if (!text) {
    return null
  }
  const data: unknown = JSON.parse(text)
  if (!data || typeof data !== "object" || !("products" in data) || !Array.isArray(data.products)) {
    return null
  }
  const handles = [
    ...new Set(
      data.products.flatMap((p: unknown) =>
        p &&
        typeof p === "object" &&
        "handle" in p &&
        typeof p.handle === "string" &&
        /^[\p{L}\p{N}_-]+$/u.test(p.handle) &&
        (!("published_at" in p) || p.published_at)
          ? [p.handle]
          : []
      )
    )
  ]
  return data.products.length && !handles.length ? null : handles.slice(0, 3)
}
function sample(path: string, html?: string) {
  const tag = html?.match(/<meta name="store-schema-facts" content="v1"[^>]*>/i)?.[0]
  return {
    path,
    loaded: html !== undefined,
    template: tag?.match(/data-template="([\w.-]+)"/)?.[1],
    country: tag?.match(/data-country="([A-Z]{2})"/)?.[1],
    locale: tag?.match(/data-locale="([a-zA-Z-]+)"/)?.[1]
  }
}

/** The password staff entered on the Issues page for a store behind one, which checks use too. */
async function savedPassword(env: Env, shop: string) {
  const saved = await database(env)
    .select({ password: structuredDataSettings.storefrontPassword, origin: structuredDataSettings.passwordOrigin })
    .from(structuredDataSettings)
    .where(eq(structuredDataSettings.shop, shop))
    .get()
  return saved
}

/** Opens the storefront as a visitor, with the saved password for a closed store, trying a busy store once more. */
async function open(shop: string, saved: Awaited<ReturnType<typeof savedPassword>>, sign: Signer) {
  const access = await openStorefront(shop, saved?.password ?? null, sign, busyWait, saved?.origin)
  if (access.status !== "busy") {
    return access
  }
  await pause(access.wait)
  return openStorefront(shop, saved?.password ?? null, sign, busyWait, saved?.origin)
}

/**
 * Checks the live storefront, as a visitor would see it: the structured data embed's output, the live theme, and what
 * else on the home page and a product page describes the store or its policies. A store behind a password is read
 * with the password staff entered on the Issues page.
 */
export async function checkStorefront(env: Env, shop: string): Promise<StorefrontCheck> {
  const access = await open(shop, await savedPassword(env, shop), await storefrontSigner(env, shop))
  if (access.status !== "open") {
    return { status: access.status }
  }
  const { storefront } = access
  const home = await page(`${storefront.origin}/`, storefront)
  if (isBusy(home)) {
    return { status: "busy" }
  }
  if (isPasswordPage(home)) {
    return { status: "password" }
  }
  if (!home.ok || home.redirected || home.url !== storefront.origin + "/") {
    return { status: "unreachable" }
  }
  const html = await readDocument(home)
  if (!html) {
    return { status: "unreachable" }
  }
  const graph = await storefrontGraph(html, home.url)
  if (
    !graph.complete ||
    (uncertainStore(graph, storefront.origin) &&
      !otherStoreMarkup(html, storefront.origin + "/#organization", graph.scripts))
  ) {
    return { status: "unreachable" }
  }
  const handles = await productHandles(storefront).catch(() => null)
  const samples = [sample("/", html)]
  let product: ReturnType<typeof productPolicyMarkup> = null
  for (const handle of handles ?? []) {
    const path = "/products/" + encodeURIComponent(handle)
    const response = await page(storefront.origin + path, storefront).catch(() => null)
    const content =
      response?.ok && response.url === storefront.origin + path && !isPasswordPage(response)
        ? await readDocument(response)
        : undefined
    samples.push(sample(path, content))
    if (content) {
      const data = await storefrontGraph(content, storefront.origin + path)
      if (
        data.complete &&
        !data.scripts.some((s) => s.error) &&
        !data.inline.has("hasMerchantReturnPolicy") &&
        !data.inline.has("shippingDetails")
      ) {
        product ??= productPolicyMarkup(
          content,
          data.scripts.flatMap((s) => (s.source.kind === "embed" ? [] : (s.nodes ?? [])))
        )
      } else {
        samples[samples.length - 1] = sample(path)
      }
    }
  }
  const catalog = handles?.length ? "sampled" : "empty"
  const embed = embedCode(html, storefront.origin + "/#organization")
  const { market, productMarkup } = readMarkup(html)
  return {
    status: "checked",
    origin: storefront.origin,
    ...(storefront.cookie ? { protectedStore: true } : {}),
    active: Boolean(market),
    productMarkup,
    samples,
    catalog: handles ? catalog : "unavailable",
    embed,
    theme: themeName(html),
    home: otherStoreMarkup(html, storefront.origin + "/#organization", graph.scripts),
    product
  }
}

/** One visitor per request or Merchant Center page. Never share password cookies between jobs or shops. */
export function coverageReader(env: Env, shop: string, scope?: string) {
  let visitor: ReturnType<typeof open> | undefined

  /** Only public Shopify resource paths can be inspected. Never forward a cookie to an entered origin. */
  return async (path: string, render = false) => {
    if (
      path.length > 1024 ||
      !/^\/[\p{L}\p{N}_%/-]*$/u.test(path) ||
      path.includes("//") ||
      /%(?:2f|2e|5c|25)/i.test(path)
    ) {
      return null
    }
    const kind = pageKind(path) ?? (/^\/blogs\/[^/]+\/?$/.test(path) ? "page" : undefined)
    if (!kind) {
      return null
    }
    visitor ??= Promise.all([savedPassword(env, shop), storefrontSigner(env, shop)]).then(([saved, sign]) =>
      open(shop, saved, sign)
    )
    const access = await visitor
    if (access.status !== "open") {
      return access.status
    }
    const { origin, cookie } = access.storefront
    const url = new URL(path, origin)
    if (url.origin !== origin) {
      return null
    }
    if (scope && (url.origin !== new URL(scope).origin || !url.href.startsWith(scope))) {
      throw new Error("Storefront changed")
    }
    const response = await page(url.href, access.storefront)
    if (isBusy(response)) {
      await response.body?.cancel().catch(() => undefined)
      return "busy"
    }
    if (!response.ok || response.redirected || response.url !== url.href || isPasswordPage(response)) {
      return "unreachable"
    }
    const html = await readDocument(response)
    if (!html) {
      return "unreachable"
    }
    const observation =
      render && !cookie ? await renderedMarkup(env, shop, url, html).catch(() => undefined) : undefined
    const report = await coverageReport(html, url, kind, observation, shop)
    if (render && !report.rendered) {
      report.rendered = false
      delete report.feed
      for (const entity of report.entities) {
        for (const field of entity.fields) {
          if (field.status === "missing") {
            field.status = "unverified"
          }
        }
      }
    }
    report.checkedAt = Date.now()
    return report
  }
}

/** Only refresh approved facts on the same home page. A failed read cannot extend shipping freshness. */
export async function publicationStatus(
  env: Env,
  shop: string,
  url: string
): Promise<"unknown" | "conflict" | "clear"> {
  const access = await open(shop, await savedPassword(env, shop), await storefrontSigner(env, shop)).catch(() => null)
  if (access?.status !== "open" || access.storefront.origin !== url) {
    return "unknown"
  }
  const response = await page(url + "/", access.storefront).catch(() => null)
  if (!response?.ok || response.url !== url + "/") {
    return "unknown"
  }
  const html = await readDocument(response)
  if (!html) {
    return "unknown"
  }
  const graph = await storefrontGraph(html, url + "/")
  if (!graph.complete) {
    return "unknown"
  }
  if (otherStoreMarkup(html, url + "/#organization", graph.scripts) || competingStoreFacts(graph, url)) {
    return "conflict"
  }
  if (uncertainStore(graph, url) || response.redirected) {
    return "unknown"
  }
  const { market, canonical } = readMarkup(html)
  if (!market || !embedCode(html, url + "/#organization")) {
    // A challenge page or an incomplete storefront read must not revoke approval.
    return canonical === url + "/" && liveTheme(html)?.id ? "conflict" : "unknown"
  }
  return "clear"
}
