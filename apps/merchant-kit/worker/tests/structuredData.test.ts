import { eq, sql } from "drizzle-orm"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { IssuesSummary, IssuesView } from "../../shared/issuesApi"
import { searchConsoleScope } from "../../shared/searchConsole"
import { database } from "../src/db"
import {
  searchConsoleConnections,
  searchConsoleInspections,
  structuredDataChecks,
  structuredDataFindings,
  structuredDataIgnores,
  structuredDataPageChecks,
  structuredDataPages,
  structuredDataSettings
} from "../src/db/schema"
import { expiredSelections } from "../src/googleGrants"
import worker, { sweepCron } from "../src/index"
import { pauseInstallation } from "../src/installation"
import { merchantScope } from "../src/merchantApi"
import { advanceMerchant, merchantAccount } from "../src/merchantSync"
import { refreshSearchConsole, searchConsoleView } from "../src/searchConsole"
import { coverageReader } from "../src/storefront"
import { publicationStatus } from "../src/storefront"
import { nextReportDate } from "../src/structuredDataAlerts"
import { refreshTimeZone, scheduleChecks } from "../src/structuredDataChecks"
import { adminCall, defaultSender, eventCall, fakeWorld, otherShop, shop, testEnv, workContext } from "./fakes"

let env: Awaited<ReturnType<typeof testEnv>>
let world: ReturnType<typeof fakeWorld>
let store: ReturnType<typeof fakeStorefront>
let google: ReturnType<typeof fakeGoogle>

const origin = "https://fencing.test"
const admin = `https://${shop}/admin/api/2026-10/graphql.json`
/** Crawler signatures are only in Shopify's unstable Admin API. */
const unstableAdmin = `https://${shop}/admin/api/unstable/graphql.json`

const jsonLd = (node: object) => `<script type="application/ld+json">${JSON.stringify(node)}</script>`

const html = (title: string, ...scripts: string[]) =>
  `<html><head><title>${title}</title><script>Shopify.theme = {"name":"Dawn","id":123,"role":"main"};</script></head><body>${scripts.join("")}</body></html>`

const product = (name: string, price?: string) =>
  jsonLd({
    "@type": "Product",
    name,
    image: "https://cdn.test/item.jpg",
    brand: { "@type": "Brand", name: "Leon Paul" },
    gtin13: "5012345678900",
    offers: { "@type": "Offer", price, priceCurrency: "USD", availability: "https://schema.org/InStock" }
  })

/** A response as fetch gives it after following redirects, with the address it ended at. */
function answer(url: string, body: string | null, init: ResponseInit = {}) {
  const response = new Response(body, init)
  Object.defineProperty(response, "url", { value: url })
  return response
}

/**
 * The shop's storefront: its pages, its sitemap, and, while it's closed, its password page. The myshopify address
 * sends visitors to the store's own domain.
 */
function fakeStorefront() {
  const state = {
    pages: new Map<string, string>([
      ["/", html("Fencing Test")],
      ["/products/sword", html("Club sword", product("Club sword"))],
      ["/products/mask", html("Fencing mask", product("Fencing mask", "120.00"))],
      ["/pages/about", html("About us")]
    ]),
    /** The password that opens the store while it's closed, or null when it's open. */
    password: null as string | null,
    /** The paths visitors asked for, in order. */
    visits: [] as string[],
    maps: new Map<string, string>(),
    /** How many more times Shopify answers each path with 429, asking the visitor to slow down. */
    busy: new Map<string, number>(),
    /** Each request's host and the crawler signature it carried, in order. */
    requests: [] as { host: string; signature: string | null }[]
  }

  const sitemapIndex = () =>
    `<sitemapindex><sitemap><loc>${origin}/sitemap_products_1.xml?from=1&amp;to=99</loc></sitemap><sitemap><loc>${origin}/sitemap_pages_1.xml</loc></sitemap></sitemapindex>`
  const urlSet = (prefix: string) =>
    `<urlset>${[...state.pages.keys()]
      .filter((path) => path.startsWith(prefix))
      .map((path) => `<url><loc>${origin}${path}</loc></url>`)
      .join("")}</urlset>`

  function visit(path: string, cookie: string | null) {
    const busy = state.busy.get(path) ?? 0
    if (busy > 0) {
      state.busy.set(path, busy - 1)
      return answer(`${origin}${path}`, null, { status: 429, headers: { "retry-after": "60" } })
    }
    if (state.password && !cookie?.includes("_shopify_essential=open")) {
      return answer(`${origin}/password`, html("Opening soon"))
    }
    state.visits.push(path)
    const map = state.maps.get(path)
    if (map !== undefined) {
      return answer(origin + path, map)
    }
    if (path === "/sitemap.xml") {
      return answer(`${origin}${path}`, sitemapIndex())
    }
    if (path.startsWith("/sitemap_products_1.xml")) {
      return answer(`${origin}${path}`, urlSet("/products/"))
    }
    if (path === "/sitemap_pages_1.xml") {
      return answer(`${origin}${path}`, urlSet("/pages/"))
    }
    const page = state.pages.get(path)
    return page ? answer(`${origin}${path}`, page) : answer(`${origin}${path}`, "Not found", { status: 404 })
  }

  function login(body: string) {
    // Shopify sets its session cookie either way; only the right password makes it open the store.
    if (new URLSearchParams(body).get("password") !== state.password) {
      return answer(`${origin}/password`, null, {
        status: 302,
        headers: { location: `${origin}/`, "set-cookie": "_shopify_essential=locked; path=/; HttpOnly" }
      })
    }
    return answer(`${origin}/password`, null, {
      status: 302,
      headers: { location: `${origin}/`, "set-cookie": "_shopify_essential=open; path=/; HttpOnly" }
    })
  }

  return { state, visit, login }
}

/** The live theme's Liquid that writes the product pages' script, as `product` renders it. */
const productLiquid = [
  "<div>{{ product.title }}</div>",
  '<script type="application/ld+json">',
  '{"@type":"Product","name":{{ product.title | json }},"image":"https://cdn.test/item.jpg",',
  '"brand":{"@type":"Brand","name":"Leon Paul"},"gtin13":"5012345678900",',
  '"offers":{"@type":"Offer",{% if price %}"price":{{ price | json }},{% endif %}"priceCurrency":"USD",',
  '"availability":"https://schema.org/InStock"}}',
  "</script>"
].join("\n")

const themeFiles = [
  { filename: "sections/main-product.liquid", body: { content: productLiquid } },
  { filename: "snippets/price.liquid", body: { content: "{{ price | money }}" } },
  { filename: "templates/product.json", body: { content: '{"sections":{"main":{"type":"main-product"}}}' } }
]

function filesResponse(
  overrides: Record<string, unknown> = {},
  hasNextPage = false,
  endCursor: string | null = null,
  nodes = themeFiles
) {
  return Response.json({
    data: {
      themes: {
        nodes: [
          {
            id: "gid://shopify/OnlineStoreTheme/123",
            role: "MAIN",
            name: "Dawn",
            updatedAt: "2026-12-10T00:00:00Z",
            processing: false,
            processingFailed: false,
            ...overrides,
            files: { nodes, pageInfo: { hasNextPage, endCursor } }
          }
        ]
      }
    }
  })
}

/** Shopify's answers to the checks' Admin API queries: the shop's time zone, name and email, and the theme's files. */
function adminAnswer(query: string) {
  if (query.includes("query IssuesStaff")) {
    return Response.json({ data: { currentStaffMember: { name: "Sam Lee" } } })
  }
  if (query.includes("query CheckZone")) {
    return shopify.down
      ? new Response(null, { status: 503 })
      : Response.json({ data: { shop: { ianaTimezone: "America/Los_Angeles" } } })
  }
  if (query.includes("query CheckAlert")) {
    return Response.json({ data: { shop: { name: "Fencing Test", email: "owner@fencing.test" } } })
  }
  if (query.includes("query SearchConsoleStore")) {
    return Response.json({ data: { shop: { primaryDomain: { url: shopify.primary } } } })
  }
  if (query.includes("query ThemeFiles")) {
    shopify.themeReads++
    const response = shopify.themePages.shift()
    if (response) {
      return response
    }
    return filesResponse()
  }
  return undefined
}

/**
 * Google for one account: its sign-in's token endpoint, the refresh tokens it still takes, and Search Console's
 * properties, inspections and impressions.
 */
function fakeGoogle() {
  const state = {
    filters: [] as string[],
    unavailable: false,
    sites: [{ siteUrl: "sc-domain:fencing.test", permissionLevel: "siteOwner" }],
    /** The scopes staff allowed on the consent screen. */
    scope: `openid ${searchConsoleScope}`,
    subject: "test-google-subject",
    grants: new Map<string, string>(),
    /** Refresh tokens Google still takes, so dropping one is staff removing Merchant Kit's access. */
    live: new Set<string>(),
    issued: 0,
    revoked: [] as string[],
    /** The problems Google reports on a page's rich results, by its address. */
    problems: new Map<string, string[]>(),
    inspected: [] as string[]
  }
  const json = (body: unknown, status = 200) => Response.json(body, { status })
  function fetch(url: URL, init: RequestInit | undefined) {
    if (url.href === "https://oauth2.googleapis.com/token") {
      const form = new URLSearchParams(String(init?.body))
      if (form.get("grant_type") === "authorization_code") {
        if (form.get("code") !== "google-code" || !form.get("code_verifier")) {
          return json({ error: "invalid_grant" }, 400)
        }
        state.issued += 1
        const refreshToken = `google-refresh-${state.issued}`
        state.live.add(refreshToken)
        state.grants.set(refreshToken, form.get("client_id") + ":" + state.subject)
        return json({ access_token: "google-access", refresh_token: refreshToken, scope: state.scope })
      }
      return state.live.has(form.get("refresh_token") ?? "")
        ? json({ access_token: "google-access", expires_in: 3599 })
        : json({ error: "invalid_grant" }, 400)
    }
    if (url.href === "https://openidconnect.googleapis.com/v1/userinfo") {
      expect(init?.method).toBe("GET")
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer google-access")
      return json({ sub: state.subject })
    }
    if (url.href === "https://oauth2.googleapis.com/revoke") {
      const token = new URLSearchParams(String(init?.body)).get("token") ?? ""
      state.revoked.push(token)
      // Google revokes every grant for this login in the same project.
      for (const [other, account] of state.grants) {
        if (state.grants.get(token) === account) {
          state.live.delete(other)
        }
      }
      return new Response(null)
    }
    if (url.href === "https://www.googleapis.com/webmasters/v3/sites") {
      return json({ siteEntry: state.sites })
    }
    if (url.href === "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect") {
      const { inspectionUrl, siteUrl } = JSON.parse(String(init?.body))
      state.inspected.push(inspectionUrl)
      const problems = state.problems.get(inspectionUrl)
      return json({
        inspectionResult: {
          inspectionResultLink:
            "https://search.google.com/search-console/inspect?resource_id=" +
            encodeURIComponent(siteUrl) +
            "&id=sample-" +
            state.inspected.length,
          indexStatusResult: { verdict: "PASS", lastCrawlTime: new Date().toISOString() },
          ...(problems
            ? {
                richResultsResult: {
                  verdict: problems.length > 0 ? "FAIL" : "PASS",
                  detectedItems: [
                    {
                      richResultType: "Merchant listings",
                      items: [
                        { name: "Item", issues: problems.map((issueMessage) => ({ issueMessage, severity: "ERROR" })) }
                      ]
                    }
                  ]
                }
              }
            : {})
        }
      })
    }
    if (url.pathname.endsWith("/searchAnalytics/query")) {
      if (state.unavailable) {
        return json({}, 429)
      }
      const filters = JSON.parse(String(init?.body)).dimensionFilterGroups[0].filters
      const appearance = filters[0].expression
      if (filters[1]?.dimension === "page" && filters[1]?.operator === "includingRegex") {
        state.filters.push(filters[1].expression)
      }
      const impressions = appearance === "PRODUCT_SNIPPETS" ? 30 : 12
      return json({
        rows: [
          { keys: ["2026-12-09"], impressions },
          { keys: ["2026-12-10"], impressions }
        ]
      })
    }
    return undefined
  }
  return { state, fetch }
}

/** Whether Shopify's Admin API is failing, and how many times a check read the theme's files. */
const shopify = { down: false, themeReads: 0, themePages: new Array<Response>(), themes: true, primary: origin + "/" }

type CrawlerSignature = {
  domainHost: string
  name: string
  expiresAt: string
  signature: string
  signatureInput: string
  signatureAgent: string
}

/**
 * The store's crawler signatures, whether it allowed Merchant Kit to make them (`write_themes`), and the hosts
 * Merchant Kit made one for, in order.
 */
const crawler = { allowed: true, signatures: [] as CrawlerSignature[], made: [] as string[] }

const day = 24 * 60 * 60 * 1000

/** A signature for a host, as Shopify gives it, expiring after `life` milliseconds. */
const crawlerSignature = (host: string, life: number, name = "Merchant Kit"): CrawlerSignature => ({
  domainHost: host,
  name,
  expiresAt: new Date(Date.now() + life).toISOString(),
  signature: `sig1=:${host}-${crawler.signatures.length + 1}:`,
  signatureInput: 'sig1=("@authority" "signature-agent");tag="web-bot-auth"',
  signatureAgent: '"https://shopify.com"'
})

/** Shopify's answers about crawler signatures: the shop's domains and active signatures, and making a new one. */
function crawlerAnswer(query: string, variables: Record<string, unknown> | undefined) {
  if (query.includes("query CrawlerSignatures")) {
    return Response.json({
      data: {
        shop: { myshopifyDomain: shop, primaryDomain: { host: new URL(origin).host } },
        storefrontCrawlerSignatures: {
          nodes: crawler.signatures.filter(({ expiresAt }) => Date.parse(expiresAt) > Date.now())
        }
      }
    })
  }
  if (query.includes("mutation CrawlerSignatureGenerate")) {
    if (!crawler.allowed) {
      return Response.json({
        errors: [{ message: "Access denied for storefrontCrawlerSignatureGenerate field." }]
      })
    }
    const host = String(variables?.domainHost)
    const made = crawlerSignature(host, Number(variables?.timeToLive) * 1000, String(variables?.name))
    crawler.signatures.push(made)
    crawler.made.push(host)
    return Response.json({ data: { storefrontCrawlerSignatureGenerate: { ...made, userErrors: [] } } })
  }
  return undefined
}

beforeEach(async () => {
  shopify.down = false
  shopify.themeReads = 0
  shopify.themePages.length = 0
  shopify.themes = true
  shopify.primary = origin + "/"
  crawler.allowed = true
  crawler.signatures = []
  crawler.made = []
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-12T18:00:00Z") })
  env = await testEnv([shop, otherShop])
  world = fakeWorld()
  store = fakeStorefront()
  google = fakeGoogle()
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      if (
        url.pathname === "/admin/oauth/access_token" &&
        (String(init?.body).includes("refresh_token") || String(init?.body).includes("offline-access-token"))
      ) {
        return Response.json({
          access_token: "sample-offline",
          expires_in: 86400,
          refresh_token: "sample-refresh",
          refresh_token_expires_in: 7776000
        })
      }
      if (url.pathname === "/admin/oauth/access_token" && String(init?.body).includes("online-access-token")) {
        return Response.json({
          access_token: "sample",
          associated_user: { account_owner: world.state.owner },
          associated_user_scope: shopify.themes ? "read_themes" : "read_products"
        })
      }
      const fromGoogle = google.fetch(url, init)
      if (fromGoogle) {
        return fromGoogle
      }
      if (url.href === admin) {
        const found = adminAnswer(JSON.parse(String(init?.body)).query)
        if (found) {
          return found
        }
      }
      if (url.href === unstableAdmin) {
        const { query, variables } = JSON.parse(String(init?.body))
        const found = crawlerAnswer(query, variables)
        if (found) {
          return found
        }
      }
      if ((url.host === shop && !url.pathname.startsWith("/admin/")) || url.origin === origin) {
        store.state.requests.push({ host: url.host, signature: new Headers(init?.headers).get("signature") })
        // The myshopify address sends visitors to the store's own domain.
        if (url.host === shop) {
          return answer(url.href, null, { status: 301, headers: { location: `${origin}${url.pathname}${url.search}` } })
        }
        if (init?.method === "POST" && url.pathname === "/password") {
          return store.login(String(init.body))
        }
        return store.visit(`${url.pathname}${url.search}`, new Headers(init?.headers).get("cookie"))
      }
      return world.fetch(input, init)
    })
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** Runs the next message on the checks' queue, as Cloudflare would once its delay passes. */
async function runNextMessage() {
  const message = env.CHECKS.messages.shift()
  if (message) {
    await worker.queue({ messages: [{ body: message, ack: () => undefined, retry: () => undefined }] }, env)
  }
}

/** Complete the immediate delivery step, leaving any delayed retries on the queue. */
async function runNextCheck() {
  await runNextMessage()
  const next = env.CHECKS.messages[0]
  if (next && "alertRetry" in next && next.alertRetry === 0) {
    await runNextMessage()
  }
}

/** Runs the checks' queue until it's empty, as Cloudflare would. */
async function runChecks() {
  for (let message = env.CHECKS.messages.shift(); message; message = env.CHECKS.messages.shift()) {
    await worker.queue({ messages: [{ body: message, ack: () => undefined, retry: () => undefined }] }, env)
  }
}

const view = async (forShop = shop): Promise<IssuesView> =>
  (await adminCall(env, "/structured-data/issues?range=30", {}, forShop)).json()

const summary = async (): Promise<IssuesSummary> => (await adminCall(env, "/structured-data/summary")).json()

/** The first look at the shop's results, which starts its first check, run to the end. */
async function firstCheck() {
  await summary()
  await runChecks()
}

const checkNow = (pageIds?: number[]) =>
  adminCall(env, "/structured-data/checks", { method: "POST", body: { pageIds: pageIds ?? null } })

/** The shop's sending domain, verified. */
async function verifiedDomain() {
  await adminCall(env, "/sender", { method: "POST", body: { domain: "fencing.test" } })
  for (const domain of world.state.domains.values()) {
    domain.status = "verified"
  }
  await adminCall(env, "/sender")
}

describe("staff authorization", () => {
  it("rejects restricted report, code, password, ignore and scan requests before touching a protected store", async () => {
    store.state.password = "fence"
    await firstCheck()
    expect(
      (await adminCall(env, "/structured-data/password", { method: "PUT", body: { password: "fence" } })).status
    ).toBe(200)
    await runChecks()
    const report = await view()
    const before = [...store.state.visits]
    shopify.themes = false
    for (const [method, path] of [
      ["GET", "/structured-data/summary"],
      ["GET", "/structured-data/issues"],
      ["GET", "/structured-data/code?finding=" + report.issues[0]?.pages[0]?.findingId],
      ["POST", "/structured-data/checks"],
      ["POST", "/structured-data/coverage"],
      ["POST", "/storefront-check"],
      ["POST", "/structured-data/ignores"],
      ["DELETE", "/structured-data/ignores/1"],
      ["DELETE", "/structured-data/password"],
      ["PUT", "/structured-data/settings"],
      ["POST", "/structured-data/search-console"],
      ["DELETE", "/structured-data/search-console"]
    ] as const) {
      const calls = vi.mocked(fetch).mock.calls.length
      expect((await adminCall(env, path, { method })).status).toBe(403)
      const exchanges = vi
        .mocked(fetch)
        .mock.calls.slice(calls)
        .filter(([, init]) => String(init?.body).includes("online-access-token"))
      expect(exchanges).toHaveLength(1)
    }
    expect(store.state.visits).toEqual(before)
    expect(env.CHECKS.messages).toEqual([])
    shopify.themes = true
    expect((await view()).settings.hasPassword).toBe(true)
  })

  it("requires theme access on the first visit and a live staff exchange for each request", async () => {
    shopify.themes = false
    const denied = await adminCall(env, "/structured-data/summary")
    expect(denied.status).toBe(403)
    expect(await denied.json()).toMatchObject({ error: "permission" })
    expect(env.CHECKS.messages).toEqual([])
    expect(await database(env).select().from(structuredDataSettings).all()).toEqual([])
    const fallback = globalThis.fetch
    for (const status of [200, 401, 503]) {
      vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) =>
        String(init?.body).includes("online-access-token")
          ? Response.json({ access_token: "sample", scope: "read_themes" }, { status })
          : fallback(input, init)
      )
      const refused = await adminCall(env, "/structured-data/issues")
      expect(refused.status).toBe(status === 503 ? 503 : 403)
      expect(await refused.json()).toMatchObject({ error: "authorization" })
    }
    expect(env.CHECKS.messages).toEqual([])
  })

  it("does not let a shipping-only editor use a protected storefront during publication", async () => {
    const fallback = globalThis.fetch
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) =>
      String(init?.body).includes("online-access-token")
        ? Response.json({ access_token: "sample", associated_user_scope: "write_shipping" })
        : fallback(input, init)
    )
    const original = { version: 1, closures: [], contacts: [], hours: [], supportHours: [] }
    const save = await adminCall(env, "/structured-data/facts", {
      method: "PUT",
      body: { original, entered: original, review: { url: origin } }
    })
    expect(save.status).toBe(403)
    expect(store.state.visits).toEqual([])
  })
})

describe("checking a store", () => {
  it.each(["interrupted", "failed"] as const)(
    "replaces a prior installation's %s check just once and preserves results",
    async (status) => {
      await firstCheck()
      const prior = await view()
      vi.advanceTimersByTime(1000)
      await checkNow()
      const pending = (await view()).running
      if (!pending) {
        throw new Error("Expected a pending check")
      }
      await pauseInstallation(env, shop)
      const db = database(env)
      if (status === "failed") {
        await db.update(structuredDataChecks).set({ status }).where(eq(structuredDataChecks.id, pending.id))
      }
      vi.advanceTimersByTime(1000)
      const key = "shop:" + shop
      await env.TOKENS.put(key, JSON.stringify({ ...(await env.TOKENS.get(key)), connectedAt: Date.now() }))
      const sent = world.state.sent.length
      await Promise.all([summary(), view(), view()])
      const restarted = await view()
      expect(restarted.running).toMatchObject({ trigger: "manual", planned: 0, done: 0 })
      expect(restarted.running?.id).not.toBe(pending.id)
      expect(restarted.summary).toEqual(prior.summary)
      expect(restarted.resultsFrom).toBe(prior.resultsFrom)
      expect(restarted.settings.alerts).toBe(false)
      expect(env.CHECKS.messages).toHaveLength(2)
      const visits = store.state.visits.length
      await runNextMessage()
      expect(store.state.visits).toHaveLength(visits)
      await runChecks()
      expect((await view()).latest).toMatchObject({ id: restarted.running?.id, status: "finished" })
      expect(env.CHECKS.messages).toEqual([])
      expect(world.state.sent).toHaveLength(sent)
      expect(await db.select().from(structuredDataChecks).where(eq(structuredDataChecks.shop, otherShop))).toEqual([])
    }
  )

  it("respects a new password after a reinstall and does not keep restarting the check", async () => {
    await summary()
    await pauseInstallation(env, shop)
    store.state.password = "closed"
    vi.advanceTimersByTime(1000)
    expect((await view()).running?.trigger).toBe("manual")
    await runChecks()
    expect((await view()).latest?.status).toBe("password")
    expect((await summary()).password).toBe(true)
    expect(env.CHECKS.messages).toEqual([])
    expect(world.state.sent).toEqual([])
  })

  it("only reports a storefront access failure after an unsuccessful storefront request", async () => {
    await summary()
    const fallback = globalThis.fetch
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
      String(input) === "https://" + shop + "/" ? Promise.reject(new Error("unavailable")) : fallback(input, init)
    )
    await runChecks()
    expect((await view()).latest?.status).toBe("unreachable")
    expect(env.CHECKS.messages).toEqual([])
  })

  it("distinguishes an explicit throttle that exceeds the remaining check time from a queue timeout", async () => {
    store.state.busy.set("/", 1)
    await summary()
    vi.advanceTimersByTime(2 * 3600000 - 30000)
    await runNextCheck()
    expect((await view()).latest?.status).toBe("busy")
    expect(env.CHECKS.messages).toEqual([])
    expect(world.state.sent).toEqual([])
  })

  it("does not resume an expired queued scan or send a stale report", async () => {
    await summary()
    expect(env.CHECKS.messages).toHaveLength(1)
    vi.setSystemTime(Date.now() + 7200001)
    await runChecks()
    expect(store.state.visits).toEqual([])
    expect(world.state.sent).toHaveLength(0)
    expect((await view()).lastEnded?.status).toBe("timeout")
  })

  it("requires a live embed before approval and actual output for renewal", async () => {
    const fallback = globalThis.fetch
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) =>
      String(init?.body).includes("online-access-token")
        ? Response.json({ access_token: "sample", associated_user_scope: "write_shipping,read_themes" })
        : fallback(input, init)
    )
    const original = { version: 1, closures: [], contacts: [], hours: [], supportHours: [] }
    const head = '<link rel="canonical" href="' + origin + '/">'
    const marker =
      '<meta name="store-schema-facts" content="v1" data-template="index" data-country="US" data-locale="en">'
    const output = jsonLd({
      "@context": "https://schema.org",
      "@type": "OnlineStore",
      "@id": origin + "/#organization",
      name: "Store"
    }).replace("<script ", '<script id="store-schema-publisher" data-store-schema="store-facts-v1" ')
    const status = () => publicationStatus(env, shop, origin)
    store.state.pages.set("/", html("Store", head, "<!--" + marker + "-->"))
    const save = await adminCall(env, "/structured-data/facts", {
      method: "PUT",
      body: { original, entered: original, review: { url: origin } }
    })
    expect(save.status).toBe(409)
    expect(await status()).toBe("conflict")
    store.state.pages.set("/", html("Store", head, marker))
    expect(await status()).toBe("conflict")
    store.state.pages.set("/", html("Store", head, marker, output))
    expect(await status()).toBe("clear")
    store.state.pages.set(
      "/",
      html("Store", head, marker, output, jsonLd({ "@type": "Organization", "@id": "#store", url: origin }))
    )
    expect(await status()).toBe("conflict")
    const publisher = { "@id": origin + "/#organization", name: "Another publisher" }
    for (const evidence of [publisher, { "@type": "WebSite", publisher }]) {
      store.state.pages.set("/", html("Store", head, marker, output, jsonLd(evidence)))
      expect(await status()).toBe("conflict")
    }
    store.state.pages.set("/", "Interruption")
    expect(await status()).toBe("unknown")
  })

  it("separates supplied, overlapping and unverifiable properties without exposing sensitive values", async () => {
    const path = "/products/mask"
    const inspect = async () =>
      (await adminCall(env, "/structured-data/coverage", { method: "POST", body: { path } })).json()
    const storeNode = { "@id": "#org", "@type": "OnlineStore", name: "Store", telephone: "555-0100" }
    store.state.pages.set(
      path,
      html(
        "Mask",
        jsonLd(storeNode).replace(
          "<script ",
          '<script id="store-schema-publisher" data-store-schema="store-facts-v1" '
        ),
        jsonLd({ "@id": "#org", "@type": "Organization", name: "Store" })
      )
    )
    const report = await inspect()
    expect(JSON.stringify(report)).not.toContain("555-0100")
    expect(report).toMatchObject({
      entities: expect.arrayContaining([
        expect.objectContaining({
          fields: expect.arrayContaining([
            expect.objectContaining({ property: "name", overlap: true, scripts: [1, 2] })
          ])
        }),
        expect.objectContaining({ types: ["Product"], fields: [expect.objectContaining({ status: "missing" })] })
      ])
    })
    store.state.pages.set(path, html("Mask", jsonLd({ "@context": "https://untrusted.example", "@type": "Product" })))
    expect(await inspect()).toMatchObject({
      incomplete: true,
      entities: [{ types: ["Product"], fields: [expect.objectContaining({ status: "unverified" })] }]
    })
  })
  it("inspects only storefront paths and keeps the coverage read independent of checks", async () => {
    const inspect = (path: string) => adminCall(env, "/structured-data/coverage", { method: "POST", body: { path } })
    for (const path of [
      "//example.org",
      "/products/../account",
      "/products/%2fexample",
      "/account",
      "/products/test?token=private"
    ]) {
      expect((await inspect(path)).status).toBe(400)
    }
    const result = await inspect("/products/sword")
    expect(result.status).toBe(200)
    expect(result.headers.get("cache-control")).toBe("no-store")
    expect(await result.json()).toMatchObject({
      entities: expect.arrayContaining([
        expect.objectContaining({
          types: ["Offer"],
          fields: expect.arrayContaining([expect.objectContaining({ property: "price", status: "missing" })])
        })
      ])
    })
    expect(await database(env).select().from(structuredDataChecks).all()).toHaveLength(0)
  })
  it("keeps results visible and allows manual retry if the replacement cannot be queued", async () => {
    await firstCheck()
    const prior = await view()
    vi.advanceTimersByTime(1000)
    await checkNow()
    await pauseInstallation(env, shop)
    vi.advanceTimersByTime(1000)
    const submitted = vi.spyOn(env.CHECKS, "send").mockRejectedValueOnce(new Error("unavailable"))
    expect(await view()).toMatchObject({
      latest: { status: "failed" },
      running: null,
      resultsFrom: prior.resultsFrom,
      summary: prior.summary
    })
    await summary()
    expect(submitted).toHaveBeenCalledTimes(1)
    expect((await checkNow()).ok).toBe(true)
    await runChecks()
    expect((await view()).latest?.status).toBe("finished")
  })

  it("does not strand a running check after queue submission fails", async () => {
    await firstCheck()
    vi.spyOn(env.CHECKS, "send").mockRejectedValueOnce(new Error("unavailable"))
    expect((await checkNow()).ok).toBe(false)
    expect((await checkNow()).status).toBe(200)
  })
  it("writes validated facts as the staff member and refuses missing permissions", async () => {
    const original = { version: 1, closures: [], contacts: [], hours: [], supportHours: [] }
    const entered = { ...original, closures: [{ name: "Holiday", startsOn: "2027-01-01", endsOn: "2027-01-02" }] }
    const save = () => adminCall(env, "/structured-data/facts", { method: "PUT", body: { original, entered } })
    let allowed = false
    const writes: { value: string }[] = []
    const fallback = globalThis.fetch
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (
        String(input) === `https://${shop}/admin/oauth/access_token` &&
        String(init?.body).includes("online-access-token")
      ) {
        return Response.json({
          access_token: "staff",
          associated_user_scope: allowed ? "write_shipping" : "read_products"
        })
      }
      if (String(input) === admin && new Headers(init?.headers).get("x-shopify-access-token") === "staff") {
        const { query, variables } = JSON.parse(String(init?.body))
        if (query.includes("StoreFactsSources")) {
          return Response.json({
            data: {
              shop: {
                id: "current-shop",
                shopAddress: { latitude: null, longitude: null },
                storeFacts: { jsonValue: original, compareDigest: "current" }
              },
              deliveryPromiseSettings: { processingTime: null },
              deliveryProfiles: { nodes: [] }
            }
          })
        }
        writes.push(variables.metafields[0])
        return Response.json({ data: { metafieldsSet: { userErrors: [] } } })
      }
      return fallback(input, init)
    })
    expect((await save()).status).toBe(403)
    allowed = true
    expect(await (await save()).json()).toEqual(entered)
    expect(writes).toHaveLength(1)
    expect(writes[0]).toMatchObject({ ownerId: "current-shop", compareDigest: "current", key: "store_facts" })
    expect(JSON.parse(writes[0].value)).toEqual(entered)
  })
  it("rejects invalid or partly readable store facts before calling Shopify", async () => {
    const save = await adminCall(env, "/structured-data/facts", {
      method: "PUT",
      body: { original: { version: 1 }, entered: { version: 1, contacts: [{}] } }
    })
    expect(save.status).toBe(400)
  })
  it("starts the first check the first time staff look, and finds each page's problems", async () => {
    expect(await summary()).toMatchObject({ running: true, checkedAt: null })
    await runChecks()

    expect(await summary()).toMatchObject({
      running: false,
      checked: 4,
      errors: { issues: 1, pages: 1 },
      warnings: { issues: 0, pages: 0 }
    })
    const { issues, latest, origin: storeOrigin, pageCount } = await view()
    expect(storeOrigin).toBe(origin)
    expect(pageCount).toBe(4)
    expect(latest).toMatchObject({ status: "finished", planned: 4, done: 4, unreachable: 0, theme: "Dawn" })
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ rule: "no-price", severity: "error" })
    expect(issues[0]?.pages.map(({ path, title }) => ({ path, title }))).toEqual([
      { path: "/products/sword", title: "Club sword" }
    ])
  })

  it("checks a store with more pages than one query holds", async () => {
    for (let number = 1; number <= 60; number += 1) {
      store.state.pages.set(`/products/blade-${number}`, html(`Blade ${number}`, product(`Blade ${number}`, "45.00")))
    }

    await firstCheck()

    expect((await view()).latest).toMatchObject({ status: "finished", planned: 64, done: 64 })
  })

  it("counts 499 products and home exactly once in two daily windows, including alternate templates", async () => {
    store.state.pages.clear()
    store.state.pages.set("/", html("Home"))
    for (let i = 0; i < 499; i++) {
      const name = "Product " + i
      const template = i % 2 ? "product" : "product.wide"
      store.state.pages.set(
        "/products/test-" + i,
        html(
          name,
          '<meta name="store-schema-facts" content="v1" data-template="' + template + '">',
          product(name, "9.00")
        )
      )
    }
    await firstCheck()
    expect(await view()).toMatchObject({ pageCount: 500, coverage: { outstanding: 250 }, summary: { checked: 250 } })
    vi.setSystemTime(Date.now() + 60000)
    await checkNow()
    await runChecks()
    const result = await view()
    expect(result).toMatchObject({
      pageCount: 500,
      coverage: { outstanding: 0, unknown: 1 },
      summary: { checked: 500 }
    })
    expect(result.coverage?.templates).toContainEqual({ name: "product.wide", count: 250 })
    expect(store.state.visits.filter((path) => path.startsWith("/products/test-"))).toHaveLength(499)
  }, 20000)

  it("moves an issue to Fixed when the next check finds it gone", async () => {
    await firstCheck()
    store.state.pages.set("/products/sword", html("Club sword", product("Club sword", "45.00")))
    vi.setSystemTime(Date.now() + 60_000)

    expect((await checkNow()).status).toBe(200)
    await runChecks()

    const { issues, fixed, lastEnded } = await view()
    expect(issues).toEqual([])
    expect(fixed.map(({ rule }) => rule)).toEqual(["no-price"])
    expect(lastEnded?.changes).toEqual({ newErrors: 0, newWarnings: 0, fixed: 1 })
  })

  it("drops a page's issues once the page leaves the store", async () => {
    await firstCheck()
    store.state.pages.delete("/products/sword")

    await checkNow()
    await runChecks()

    expect((await view()).issues).toEqual([])
    expect(await summary()).toMatchObject({ checked: 3, errors: { issues: 0, pages: 0 } })
  })

  it("runs one check at a time", async () => {
    await firstCheck()
    expect((await checkNow()).status).toBe(200)

    const again = await checkNow()
    expect(again.status).toBe(409)
    expect(await again.json()).toEqual({ error: "running" })
  })

  it("checks only the pages staff choose", async () => {
    await firstCheck()
    const sword = (await view()).issues[0]?.pages[0]?.pageId ?? 0
    store.state.visits = []

    await checkNow([sword])
    await runChecks()

    expect(store.state.visits.filter((path) => path !== "/")).toEqual(["/products/sword"])
  })

  it("refuses to check pages that aren't the shop's", async () => {
    await firstCheck()
    const response = await checkNow([999])
    expect(response.status).toBe(400)
  })
})

describe("ignoring an issue", () => {
  it("applies all selected ignores once and refuses a mixed-shop batch", async () => {
    for (let index = 1; index <= 104; index++) {
      store.state.pages.set(`/products/socks-${index}`, html("Socks", product("Socks")))
    }
    await firstCheck()
    const issue = (await view()).issues.find((item) => item.rule === "no-price")!
    const ids = issue.pages.map((page) => page.pageId)
    expect(ids.length).toBeGreaterThan(100)
    const ignore = (pageIds: number[]) =>
      adminCall(env, "/structured-data/ignores", {
        method: "POST",
        body: { rule: issue.rule, key: issue.key, pageIds }
      })
    const [foreign] = await database(env)
      .insert(structuredDataPages)
      .values({ shop: otherShop, path: "/products/shirt", kind: "product", firstSeenAt: new Date() })
      .returning()
    expect((await ignore([...ids, foreign.id])).status).toBe(400)
    expect((await checkNow([ids[0], foreign.id])).status).toBe(400)
    expect((await view()).ignored).toHaveLength(0)
    expect((await ignore(ids)).status).toBe(204)
    expect((await ignore(ids)).status).toBe(204)
    expect((await view()).ignored).toHaveLength(ids.length)
  })
  it("leaves it out of the issues and counts until staff stop ignoring it", async () => {
    await firstCheck()
    const [issue] = (await view()).issues

    const ignored = await adminCall(env, "/structured-data/ignores", {
      method: "POST",
      body: { rule: issue?.rule, key: issue?.key, pageIds: null, ignoredBy: "Forged name" }
    })
    expect(ignored.status).toBe(204)

    const after = await view()
    expect(after.issues).toEqual([])
    expect(after.summary.errors).toEqual({ issues: 0, pages: 0 })
    expect(after.ignored).toMatchObject([{ rule: "no-price", ignoredBy: "Sam Lee", pageId: null }])

    await adminCall(env, `/structured-data/ignores/${after.ignored[0]?.id}`, { method: "DELETE" })
    expect((await view()).issues.map(({ rule }) => rule)).toEqual(["no-price"])
  })

  it("ignores an issue on one page only", async () => {
    await firstCheck()
    const [issue] = (await view()).issues
    const pageId = issue?.pages[0]?.pageId

    await adminCall(env, "/structured-data/ignores", {
      method: "POST",
      body: { rule: issue?.rule, key: issue?.key, pageIds: [pageId], ignoredBy: "" }
    })

    expect((await view()).ignored).toMatchObject([{ pageId, page: { path: "/products/sword" } }])
    store.state.pages.set("/products/sword", html("Club sword", product("Club sword", "10.00")))
    if (!pageId) {
      throw new Error("Expected an affected page")
    }
    await checkNow([pageId])
    await runChecks()
    expect((await view()).ignored).toEqual([])
    store.state.pages.set("/products/sword", html("Club sword", product("Club sword")))
    await checkNow([pageId])
    await runChecks()
    expect((await view()).issues.map((issue) => issue.rule)).toContain("no-price")
  })
})

describe("a store that asks the check to slow down", () => {
  it("stops starting pages on the first throttle and preserves completed reads for the retry", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    try {
      for (let i = 0; i < 8; i++) {
        store.state.pages.set("/products/extra-" + i, html("Extra", product("Extra")))
      }
      store.state.busy.set("/products/sword", 1)
      await summary()
      await runNextCheck()
      expect(store.state.visits).not.toContain("/products/extra-6")
      expect((await view()).running).toMatchObject({ status: "running", planned: 12, done: 4 })
      expect(log.mock.calls.filter(([name]) => name === "Storefront read failed")).toEqual([
        ["Storefront read failed", { stage: "page", status: 429 }]
      ])
      expect(env.CHECKS.delays.at(-1)).toBe(60)
      expect(world.state.sent).toEqual([])
      await runChecks()
      expect((await view()).latest).toMatchObject({ status: "finished", done: 12, unreachable: 0 })
      expect(store.state.visits.filter((path) => path === "/products/mask")).toHaveLength(1)
      expect(store.state.visits.filter((path) => path === "/products/extra-6")).toHaveLength(1)
      expect(world.state.sent).toHaveLength(1)
    } finally {
      log.mockRestore()
    }
  })

  it.each(["partial", "cut short", "oversized", "broken stream", "redirected 404", "changed query", "redirect chain"])(
    "keeps the prior finding when the page response is %s",
    async (mode) => {
      await firstCheck()
      const before = (await view()).issues.find((issue) => issue.rule === "no-price")
      const id = before?.pages[0]?.pageId
      if (!id) {
        throw new Error("Expected an open price finding")
      }
      const fallback = globalThis.fetch
      const corrected = html("Club sword", product("Club sword", "54.00"))
      vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        if (!String(input).endsWith("/products/sword")) {
          return fallback(input, init)
        }
        const url = String(input)
        if (mode === "redirected 404") {
          return answer(origin + "/other", "", { status: 404 })
        }
        if (mode === "changed query") {
          return answer(url + "?variant=77", corrected)
        }
        if (mode === "redirect chain") {
          return Object.defineProperty(answer(url, corrected), "redirected", { value: true })
        }
        if (mode === "partial") {
          return answer(url, corrected, { status: 206 })
        }
        if (mode === "cut short") {
          return answer(url, corrected, { headers: { "content-length": "9999" } })
        }
        if (mode === "oversized") {
          return answer(url, corrected + " ".repeat(3_000_000))
        }
        const response = new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new Error("private@example.test"))
            }
          })
        )
        Object.defineProperty(response, "url", { value: url })
        return response
      })
      vi.setSystemTime(Date.now() + 1_000)
      expect((await checkNow([id])).ok).toBe(true)
      await runChecks()
      const after = await view()
      expect(after.issues.find((issue) => issue.rule === "no-price")?.pages[0]?.pageId).toBe(id)
      expect(world.state.sent).toHaveLength(1)
      expect(after.lastEnded).toMatchObject({ status: "failed", unreachable: 1 })
      expect(after.latest?.status).toBe("finished")
    }
  )

  it("waits as long as Shopify asks, then checks the store", async () => {
    store.state.busy.set("/", 1)

    await firstCheck()

    expect(env.CHECKS.delays).toContain(60)
    expect((await view()).latest).toMatchObject({ status: "finished", planned: 4, done: 4, unreachable: 0 })
  })

  it("says when it reads again while it waits", async () => {
    for (let number = 1; number <= 20; number += 1) {
      store.state.pages.set(`/products/blade-${number}`, html(`Blade ${number}`, product(`Blade ${number}`, "45.00")))
    }
    store.state.busy.set("/", 1)
    await summary()

    await runNextCheck()
    expect((await view()).running).toMatchObject({ resumesAt: Date.now() + 60_000 })

    await runNextCheck()
    expect((await view()).running).toMatchObject({ done: 10, resumesAt: null })
  })

  it("reads a page Shopify was too busy to send on the next try", async () => {
    store.state.busy.set("/products/mask", 1)

    await firstCheck()

    expect((await view()).latest).toMatchObject({ status: "finished", planned: 4, done: 4, unreachable: 0 })
    expect(store.state.visits.filter((path) => path === "/products/mask")).toHaveLength(1)
  })

  it("preserves known pages through truncation and failure, resumes beyond 50 files and restores returning pages", async () => {
    await firstCheck()
    const maps = store.state.maps
    const files = Array.from({ length: 53 }, (_, i) => "/map-" + i + ".xml")
    maps.set(
      "/sitemap.xml",
      "<sitemapindex>" +
        files.map((file) => "<sitemap><loc>" + origin + file + "</loc></sitemap>").join("") +
        "<sitemap><loc>" +
        origin +
        "/fr/products.xml</loc></sitemap></sitemapindex>"
    )
    for (const file of files) {
      maps.set(file, "<urlset></urlset>")
    }
    const key = "/map-52.xml"
    maps.set(key, "<urlset><url><loc>" + origin + "/products/sword</loc></url>")
    await checkNow()
    await runNextCheck()
    expect(store.state.visits).not.toContain(key)
    expect((await view()).pageCount).toBe(4)
    await runChecks()
    expect(await view()).toMatchObject({ pageCount: 4, latest: { status: "failed" } })
    maps.delete(key)
    await checkNow()
    await runChecks()
    expect(await view()).toMatchObject({ pageCount: 4, latest: { status: "failed" } })
    maps.set(key, "<urlset><url><loc>" + origin + "/products/sword</loc></url></urlset>")
    store.state.busy.set(key, 1)
    await checkNow()
    await runChecks()
    expect(await view()).toMatchObject({ pageCount: 2, coverage: { skipped: 1, complete: true, outstanding: 0 } })
    maps.clear()
    await checkNow()
    await runChecks()
    expect(await view()).toMatchObject({ pageCount: 4, latest: { status: "finished", successful: 4 } })
  })
  it("keeps the pages it knows when a sitemap is busy", async () => {
    await firstCheck()
    store.state.busy.set("/sitemap_products_1.xml?from=1&to=99", 1)
    vi.setSystemTime(Date.now() + 60_000)

    expect((await checkNow()).status).toBe(200)
    await runChecks()

    expect(await view()).toMatchObject({ pageCount: 4, latest: { status: "finished", done: 4 } })
  })

  it("times out a delayed queue delivery without inferring the store is still busy", async () => {
    store.state.busy.set("/", Number.POSITIVE_INFINITY)
    await summary()
    await runNextCheck()
    expect(await summary()).toMatchObject({ running: true })

    vi.setSystemTime(Date.now() + 3 * 60 * 60 * 1000)
    await runNextCheck()

    expect((await view()).latest).toMatchObject({ status: "timeout" })
    expect(env.CHECKS.messages).toEqual([])
  })
})

describe("a store behind a password", () => {
  beforeEach(() => {
    store.state.password = "fence"
  })

  it("waits for the password, refuses a wrong one, and checks with the right one", async () => {
    await firstCheck()
    expect(await summary()).toMatchObject({ password: true, checked: 0 })

    const wrong = await adminCall(env, "/structured-data/password", { method: "PUT", body: { password: "foil" } })
    expect(wrong.status).toBe(400)
    expect(await wrong.json()).toEqual({ error: "wrong-password" })

    const right = await adminCall(env, "/structured-data/password", { method: "PUT", body: { password: "fence" } })
    expect(await right.json()).toMatchObject({ status: "running" })
    await runChecks()

    expect(await summary()).toMatchObject({ password: false, checked: 4 })
    expect((await view()).settings.hasPassword).toBe(true)
  })

  it("lets the Structured data page's storefront check read the store with the saved password", async () => {
    const storefrontCheck = async () => (await adminCall(env, "/storefront-check", { method: "POST" })).json()
    await firstCheck()
    expect(await storefrontCheck()).toEqual({ status: "password" })

    await adminCall(env, "/structured-data/password", { method: "PUT", body: { password: "fence" } })

    expect(await storefrontCheck()).toMatchObject({ status: "checked", theme: "Dawn", protectedStore: true })
    const protectedRequests = vi.mocked(fetch).mock.calls.filter(([, init]) => new Headers(init?.headers).has("cookie"))
    expect(protectedRequests.length).toBeGreaterThan(0)
    expect(store.state.requests.filter(({ signature }) => !signature)).toEqual([])
    for (const [url, init] of protectedRequests) {
      expect(new URL(String(url)).origin).toBe(origin)
      expect(init?.redirect).toBe("manual")
    }
  })

  it("requires theme access to save or remove a password, and removes access without deleting earlier results", async () => {
    await firstCheck()
    const save = () => adminCall(env, "/structured-data/password", { method: "PUT", body: { password: "fence" } })
    const forget = () => adminCall(env, "/structured-data/password", { method: "DELETE" })
    shopify.themes = false
    expect((await save()).status).toBe(403)
    shopify.themes = true
    expect((await save()).status).toBe(200)
    await runChecks()
    shopify.themes = false
    expect((await forget()).status).toBe(403)
    shopify.themes = true
    expect((await forget()).status).toBe(204)
    expect((await view()).settings.hasPassword).toBe(false)
    await checkNow()
    await runChecks()
    expect(await view()).toMatchObject({ latest: { status: "password" }, pageCount: 4 })
  })
  it("asks again when the store's password changes", async () => {
    await firstCheck()
    await adminCall(env, "/structured-data/password", { method: "PUT", body: { password: "fence" } })
    await runChecks()
    store.state.password = "sabre"

    await checkNow()
    await runChecks()

    expect((await view()).latest).toMatchObject({ status: "password", wrongPassword: true })
  })
})

describe("the daily check", () => {
  it("finishes one shop and prepares its report while a concurrent shop waits for Shopify", async () => {
    vi.setSystemTime(Date.parse("2026-12-15T06:07:00Z"))
    const db = database(env)
    await db.insert(structuredDataSettings).values([{ shop }, { shop: otherShop }])
    const original = fetch
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
      String(input) === `https://${otherShop}/`
        ? Promise.resolve(answer(String(input), null, { status: 429, headers: { "retry-after": "60" } }))
        : original(input, init)
    )
    await Promise.all([scheduleChecks(env), scheduleChecks(env)])
    expect(env.CHECKS.messages).toHaveLength(2)
    await Promise.all(
      env.CHECKS.messages
        .splice(0)
        .map((body) => worker.queue({ messages: [{ body, ack: () => undefined, retry: () => undefined }] }, env))
    )
    expect(env.CHECKS.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ shop, alertRetry: 0 }),
        { shop: otherShop, checkId: expect.any(Number) }
      ])
    )
    expect(
      await db
        .select({ shop: structuredDataChecks.shop, status: structuredDataChecks.status })
        .from(structuredDataChecks)
    ).toEqual(
      expect.arrayContaining([
        { shop, status: "finished" },
        { shop: otherShop, status: "running" }
      ])
    )
    expect(await db.select().from(structuredDataPages).where(eq(structuredDataPages.shop, otherShop))).toEqual([])
  })

  it("continues with the next shop when the first submission fails", async () => {
    await database(env)
      .insert(structuredDataSettings)
      .values([{ shop }, { shop: otherShop }])
    const submitted = vi.spyOn(env.CHECKS, "send").mockRejectedValueOnce(new Error("unavailable"))
    await scheduleChecks(env, Date.parse("2026-12-14T06:07:00Z"))
    expect(submitted).toHaveBeenCalledTimes(2)
    expect(new Set(submitted.mock.calls.map(([message]) => message.shop))).toEqual(new Set([shop, otherShop]))
    expect(env.CHECKS.messages).toHaveLength(1)
    const checks = await database(env).select().from(structuredDataChecks).all()
    expect(checks.map(({ status }) => status).sort()).toEqual(["failed", "running"])
  })

  async function hourly() {
    const context = workContext()
    worker.scheduled({ cron: sweepCron, scheduledTime: Date.now() }, env, context)
    await context.settled()
  }

  it("waits for Shopify to give the shop's time zone rather than guessing it", async () => {
    shopify.down = true
    await expect(summary()).rejects.toThrow("503")

    shopify.down = false
    expect((await view()).timeZone).toBe("America/Los_Angeles")
  })

  it("enrolls an unopened shop on refresh and preserves its opt-out and frequency on later refreshes", async () => {
    await refreshTimeZone(env, shop)
    vi.setSystemTime(Date.parse("2026-12-13T14:07:00Z"))
    await hourly()
    expect(env.CHECKS.messages).toEqual([{ shop, checkId: expect.any(Number) }])
    await runChecks()
    expect(world.state.sent[0]?.subject).toContain("Weekly issue summary")
    expect((await view()).settings).toMatchObject({ alerts: true, frequency: "weekly" })
    await adminCall(env, "/structured-data/settings", { method: "PUT", body: { alerts: false, frequency: "monthly" } })
    await refreshTimeZone(env, shop)
    expect((await view()).settings).toMatchObject({ alerts: false, frequency: "monthly" })
  })

  it("starts at 6 AM in the shop's time zone, once a day", async () => {
    await firstCheck()

    vi.setSystemTime(Date.parse("2026-12-13T13:07:00Z"))
    await hourly()
    expect(env.CHECKS.messages).toEqual([])

    vi.setSystemTime(Date.parse("2026-12-13T14:07:00Z"))
    await hourly()
    expect(env.CHECKS.messages).toEqual([{ shop, checkId: expect.any(Number) }])
    await runChecks()

    await hourly()
    expect(env.CHECKS.messages).toEqual([])
  })

  it("recovers a failed morning before discovery once, even with concurrent sweeps and late messages", async () => {
    const start = Date.parse("2026-12-15T14:07:00Z")
    vi.setSystemTime(start)
    await refreshTimeZone(env, shop)
    await scheduleChecks(env)
    expect(env.CHECKS.messages).toHaveLength(1)
    // The original queue delivery stopped before selecting pages. Leave its message in the queue.
    await scheduleChecks(env, start + 2 * 3600000)
    expect(env.CHECKS.messages).toHaveLength(1)
    vi.setSystemTime(start + 3 * 3600000)
    await Promise.all([scheduleChecks(env), scheduleChecks(env)])
    expect(env.CHECKS.messages).toHaveLength(2)
    await runChecks()
    await scheduleChecks(env)
    expect(env.CHECKS.messages).toEqual([])
    const rows = await database(env).select().from(structuredDataChecks).orderBy(structuredDataChecks.id).all()
    expect(rows.map((row) => row.status)).toEqual(["timeout", "finished"])
    expect(world.state.sent).toHaveLength(1)

    // The recovery must not displace the next regular scan.
    await scheduleChecks(env, start + 24 * 3600000)
    expect(env.CHECKS.messages).toHaveLength(1)
  })

  it("resumes a 250-page scheduled check after repeated home throttles without losing its home evidence", async () => {
    const start = Date.parse("2026-12-15T14:07:00Z")
    vi.setSystemTime(start)
    await refreshTimeZone(env, shop)
    for (let i = 0; i < 246; i++) {
      store.state.pages.set("/products/retry-" + i, html("Shirt", product("Shirt", "9.00")))
    }
    await scheduleChecks(env)
    await runNextCheck()
    await runNextCheck()
    const before = await view()
    expect(before.running).toMatchObject({ planned: 250, done: 20 })
    expect(before.embed).not.toBeNull()
    store.state.busy.set("/", 2)
    for (const minutes of [4, 6, 121]) {
      vi.setSystemTime(start + minutes * 60000)
      await runNextCheck()
    }
    expect((await view()).lastEnded?.status).toBe("timeout")
    expect(world.state.sent).toHaveLength(0)
    vi.setSystemTime(start + 3 * 3600000)
    await Promise.all([scheduleChecks(env), scheduleChecks(env)])
    expect(env.CHECKS.messages).toHaveLength(1)
    await runChecks()
    const report = await view()
    expect(report.latest).toMatchObject({ status: "finished", planned: 230, done: 230 })
    expect(report.coverage?.complete).toBe(true)
    const attempts = await database(env).select().from(structuredDataChecks).orderBy(structuredDataChecks.id).all()
    expect(attempts[1]?.discovery).toEqual(attempts[0]?.discovery)
    expect(report.embed).toEqual(before.embed)
    expect(report.summary.checked).toBe(250)
    expect(store.state.visits.filter((path) => path.startsWith("/products/retry-"))).toHaveLength(246)
    expect(world.state.sent).toHaveLength(1)
  })

  it.each(["open", "password", "newer", "changed", "incomplete"] as const)(
    "retries only pending pages after a scheduled timeout with %s access",
    async (mode) => {
      const start = Date.parse("2026-12-15T14:07:00Z")
      vi.setSystemTime(start)
      await refreshTimeZone(env, shop)
      store.state.busy.set("/products/mask", 1)
      await scheduleChecks(env)
      await runNextCheck()
      const original = (await view()).running
      expect(original?.done).toBeGreaterThan(0)
      expect(original?.done).toBeLessThan(4)
      const earlier = store.state.visits.filter((path) => path.startsWith("/products/") && path !== "/products/mask")
      if (mode === "incomplete") {
        await database(env)
          .update(structuredDataChecks)
          .set({ discovery: null })
          .where(eq(structuredDataChecks.shop, shop))
      }
      if (mode === "changed") {
        await database(env)
          .update(structuredDataChecks)
          .set({ origin: "https://old.example" })
          .where(eq(structuredDataChecks.shop, shop))
      }
      if (mode === "password") {
        store.state.password = "closed"
      }
      vi.setSystemTime(start + 3 * 3600000)
      if (mode === "newer") {
        await database(env)
          .insert(structuredDataChecks)
          .values({ shop, startedAt: new Date(), trigger: "manual", status: "finished" })
      }
      await Promise.all([scheduleChecks(env), scheduleChecks(env)])
      await runChecks()
      await scheduleChecks(env)
      expect(env.CHECKS.messages).toEqual([])
      const rows = await database(env).select().from(structuredDataChecks).orderBy(structuredDataChecks.id).all()
      const expectedStatus = {
        password: "password",
        changed: "failed",
        newer: "finished",
        open: "finished",
        incomplete: "finished"
      }
      expect(rows.map((row) => row.status)).toEqual(["timeout", expectedStatus[mode]])
      const resumed = mode === "open" || mode === "incomplete"
      expect(world.state.sent).toHaveLength(resumed ? 1 : 0)
      if (!resumed) {
        return
      }
      expect((await view()).coverage?.complete).toBe(mode === "open")
      expect(rows[1]?.origin).toBe(origin)
      expect(store.state.visits.filter((path) => earlier.includes(path))).toEqual(earlier)
      expect((await view()).latest?.planned).toBe(4 - (original?.done ?? 0))
    }
  )

  it.each(["password", "finished", "partial", "newer", "retried"] as const)(
    "skips the recovery when the morning is %s",
    async (scenario) => {
      const startedAt = new Date("2026-12-15T14:07:00Z")
      const retry = new Date("2026-12-15T17:07:00Z")
      await refreshTimeZone(env, shop)
      const db = database(env)
      await db.insert(structuredDataChecks).values({
        shop,
        startedAt,
        trigger: "scheduled",
        status: scenario === "password" || scenario === "finished" ? scenario : "failed",
        origin: scenario === "partial" ? origin : null
      })
      if (scenario === "newer" || scenario === "retried") {
        await db.insert(structuredDataChecks).values({
          shop,
          startedAt: retry,
          trigger: scenario === "newer" ? "manual" : "scheduled",
          status: scenario === "newer" ? "finished" : "failed"
        })
      }
      await scheduleChecks(env, retry.getTime())
      expect(env.CHECKS.messages).toEqual([])
    }
  )
})

describe("publishing a theme", () => {
  it("bounds a 25,000-product publish while retaining home and the oldest page of each template", async () => {
    await firstCheck()
    const db = database(env)
    await db.run(sql`
      with recursive catalog(n) as (select 1 union all select n+1 from catalog where n<25000)
      insert into structured_data_pages(shop,path,kind,template,first_seen_at)
      select ${shop}, '/products/sample-' || n, 'product', 'variant-' || (n%300), 1 from catalog
    `)
    await eventCall(env, "themes/publish", { id: 456, name: "New", role: "main" })
    const plan = await db
      .select({ path: structuredDataPages.path })
      .from(structuredDataPageChecks)
      .innerJoin(structuredDataPages, eq(structuredDataPages.id, structuredDataPageChecks.pageId))
      .where(eq(structuredDataPageChecks.outcome, "pending"))
    expect(plan).toHaveLength(250)
    expect(plan.map(({ path }) => path)).toEqual(expect.arrayContaining(["/", "/pages/about", "/products/sample-1"]))
    expect(plan).not.toContainEqual({ path: "/products/sample-301" })
  })

  it("reads the replacement theme again when an old home response arrives during publication", async () => {
    store.state.pages.set("/", html("Home", '<meta name="store-schema-facts" content="v1">'))
    await firstCheck()
    expect((await view()).embed?.on).toBe(true)
    vi.advanceTimersByTime(1000)
    await checkNow()
    const original = fetch
    // Opening the store reads its home page first. The second read is the page check whose response is then old.
    let homeReads = 0
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await original(input, init)
      if (String(input) === origin + "/" && ++homeReads === 2) {
        store.state.pages.set("/", html("Home").replace("Dawn", "New").replace("123", "456"))
        await eventCall(env, "themes/publish", { id: 456, name: "New", role: "main" })
      }
      return response
    })
    await runNextCheck()
    expect(env.CHECKS.messages).toHaveLength(1)
    await runChecks()
    expect((await view()).embed).toMatchObject({
      on: false,
      wasOn: true,
      theme: "New",
      themeId: "456",
      publishedSince: { themeName: "New" }
    })
    expect(world.state.sent).toHaveLength(1)
  })

  it("marks the chart and checks one page of each kind straight away", async () => {
    await firstCheck()
    store.state.visits = []

    await eventCall(env, "themes/publish", { id: 456, name: "Dawn (sale)", role: "main" })
    await runChecks()

    expect(store.state.visits.filter((path) => path !== "/")).toEqual(["/products/sword", "/pages/about"])
    expect((await view()).chart.publishes).toMatchObject([{ themeName: "Dawn (sale)" }])
  })

  it("does nothing for a shop that hasn't looked at its structured data", async () => {
    await eventCall(env, "themes/publish", { id: 456, name: "Dawn (sale)" }, otherShop)
    expect(env.CHECKS.messages).toEqual([])
  })
})

describe("alerts", () => {
  it.each(["scan", "report"] as const)(
    "drops a queued %s from a previous installation even with identical preferences",
    async (stage) => {
      await summary()
      if (stage === "report") {
        await runNextMessage()
      }
      expect(env.CHECKS.messages).toHaveLength(1)
      expect(env.CHECKS.messages[0]).toMatchObject(stage === "report" ? { alertRetry: 0 } : { shop })
      const visits = [...store.state.visits]
      const key = "shop:" + shop
      vi.advanceTimersByTime(1000)
      await env.TOKENS.put(key, JSON.stringify({ ...(await env.TOKENS.get(key)), connectedAt: Date.now() }))
      await runChecks()
      expect(world.state.sent).toEqual([])
      expect(store.state.visits).toEqual(visits)
      expect((await database(env).select().from(structuredDataChecks).get())?.status).toBe(
        stage === "scan" ? "interrupted" : "finished"
      )
      expect((await database(env).select().from(structuredDataSettings).get())?.lastAlertAt).toBeNull()
    }
  )

  it.each([
    ["daily", "2026-03-08T07:55:00Z", "2026-03-08"],
    ["daily", "2026-11-01T08:31:00Z", "2026-11-02"],
    ["weekly", "2026-12-31T20:00:00Z", "2027-01-07"],
    ["monthly", "2026-01-31T20:00:00Z", "2026-02-28"],
    ["monthly", "2028-01-31T20:00:00Z", "2028-02-29"],
    ["monthly", "2026-12-31T20:00:00Z", "2027-01-31"]
  ] as const)("uses shop-local dates for %s after %s", (frequency, previous, expected) => {
    expect(nextReportDate(new Date(previous), "America/Los_Angeles", frequency)).toBe(expected)
  })

  it("keeps checking daily while applying the owner's schedule to open issues", async () => {
    const update = (frequency: string) =>
      adminCall(env, "/structured-data/settings", { method: "PUT", body: { frequency } })
    expect((await update("daily")).status).toBe(204)
    await firstCheck()
    await checkNow()
    await runChecks()
    expect(world.state.sent).toHaveLength(1)
    const scheduled = async (day: string) => {
      vi.setSystemTime(Date.parse(day + "T14:07:00Z"))
      await scheduleChecks(env)
      expect(env.CHECKS.messages).toEqual([{ shop, checkId: expect.any(Number) }])
      await runChecks()
    }
    await scheduled("2026-12-13")
    expect(world.state.sent).toHaveLength(2)
    expect(world.state.sent[1]?.subject).toContain("Daily issue summary")
    expect((await update("monthly")).status).toBe(204)
    await scheduled("2026-12-14")
    await scheduled("2027-01-12")
    expect(world.state.sent).toHaveLength(2)
    await scheduled("2027-01-13")
    expect(world.state.sent).toHaveLength(3)
    expect(world.state.sent[2]?.subject).toContain("Monthly issue summary")
    expect(world.state.sent[2]?.html).toContain(
      `https://${shop}/admin/apps/${env.SHOPIFY_CLIENT_ID}/structured-data/issues?section=email-reports`
    )
    expect((await update("daily")).status).toBe(204)
    await checkNow()
    await runChecks()
    expect(world.state.sent).toHaveLength(3)
  })

  it("isolates schedules and refuses invalid changes and permission loss without affecting the opt-out", async () => {
    const update = (body: object) => adminCall(env, "/structured-data/settings", { method: "PUT", body })
    expect((await update({ frequency: "monthly", alerts: false })).status).toBe(204)
    for (const frequency of [null, 1, "annually", "Daily", ""]) {
      expect((await update({ alerts: true, frequency })).status).toBe(400)
    }
    expect((await update({})).status).toBe(400)
    await database(env).insert(structuredDataSettings).values({ shop: otherShop })
    world.state.owner = false
    expect((await update({ frequency: "daily" })).status).toBe(403)
    const rows = await database(env).select().from(structuredDataSettings)
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ shop, alerts: false, alertFrequency: "monthly" }),
        expect.objectContaining({ shop: otherShop, alerts: true, alertFrequency: "weekly" })
      ])
    )
  })
  it("deduplicates sources and excludes ignored, removed, closed, informational and other shops' findings", async () => {
    world.state.resendStatus = 503
    await summary()
    await runNextCheck()
    world.state.resendStatus = null
    const db = database(env)
    const [current] = await db.select().from(structuredDataFindings)
    if (!current) {
      throw new Error("No price finding")
    }
    const openedAt = current.openedAt
    const [other, removed] = await db
      .insert(structuredDataPages)
      .values([
        { shop: otherShop, path: "/products/other", kind: "product", firstSeenAt: openedAt },
        { shop, path: "/products/removed", kind: "product", firstSeenAt: openedAt, removedAt: openedAt }
      ])
      .returning()
    const pageId = current.pageId
    await db.insert(structuredDataFindings).values([
      { pageId, rule: "no-price", sourceKey: "unknown", openedAt },
      { pageId, rule: "no-brand", sourceKey: "unknown", openedAt },
      { pageId, rule: "no-image", sourceKey: "unknown", openedAt },
      { pageId, rule: "matching-properties", sourceKey: "unknown", openedAt },
      { pageId, rule: "no-name", sourceKey: "unknown", openedAt, closedAt: openedAt },
      { pageId: other!.id, rule: "no-currency", sourceKey: "unknown", openedAt },
      { pageId: removed!.id, rule: "no-availability", sourceKey: "unknown", openedAt }
    ])
    await db.insert(structuredDataIgnores).values([
      { shop, rule: "no-brand", sourceKey: "unknown", ignoredAt: openedAt },
      { shop, pageId, rule: "no-image", sourceKey: "unknown", ignoredAt: openedAt },
      { shop: otherShop, rule: "no-price", sourceKey: current.sourceKey, ignoredAt: openedAt }
    ])
    await runChecks()
    expect(world.state.sent).toHaveLength(1)
    const body = world.state.sent[0]?.html
    expect(body?.match(/scope="row"/g)).toHaveLength(1)
    expect(body).toContain("Missing price on 1 page.")
    expect(body).toContain("/structured-data/issues?finding=" + current.id)
    expect(body).toContain("Review affected page")
    expect(body).not.toContain("Pages affected")
  })
  it("includes warnings in the weekly email and skips the next week once they are fixed", async () => {
    const reference = { "@id": origin + "/#organization" }
    const page = html(
      "Club shirt",
      '<meta name="store-schema-facts" content="v1">',
      product("Club shirt", "45.00"),
      jsonLd({ "@type": "WebSite", publisher: reference })
    )
    store.state.pages.set("/products/sword", page)
    await firstCheck()
    expect((await view()).issues.map((issue) => issue.rule)).toEqual(["unresolved-organization"])
    expect(world.state.sent).toHaveLength(1)
    expect(world.state.sent[0]?.html).toContain("Store details missing from the page")
    expect(world.state.sent[0]?.html).not.toContain(">Errors<")
    store.state.pages.set(
      "/products/sword",
      page.replace("</body>", jsonLd({ ...reference, "@type": "OnlineStore", name: "Shop" }) + "</body>")
    )
    vi.setSystemTime(Date.parse("2026-12-19T14:07:00Z"))
    await scheduleChecks(env)
    expect(env.CHECKS.messages).toHaveLength(1)
    await runChecks()
    expect((await view()).issues).toEqual([])
    expect(world.state.sent).toHaveLength(1)
  })

  it("counts one affected page for multiple errors and warnings in the same weekly email", async () => {
    store.state.pages.set(
      "/products/sword",
      html(
        "Club shirt",
        jsonLd({
          "@type": "Product",
          name: "Shirt",
          offers: { "@type": "Offer", priceCurrency: "USD" }
        })
      )
    )
    await firstCheck()
    expect(world.state.sent).toHaveLength(1)
    const sent = world.state.sent[0]
    expect(sent?.html).toContain("1 page affected.")
    expect(sent?.html).not.toContain("Pages affected")
    expect(sent?.html).toContain("Missing barcode")
    expect(sent?.html).toContain("Missing product image")
    expect(sent?.html).toContain("Missing price")
    expect(sent?.html).not.toContain("Club shirt")
  })

  it("keeps an interrupted check stopped even if its last page arrives after the pause", async () => {
    await summary()
    const fallback = globalThis.fetch
    let interrupted = false
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await fallback(input, init)
      if (!interrupted && String(input).endsWith("/products/sword")) {
        interrupted = true
        await pauseInstallation(env, shop)
      }
      return response
    })
    await runChecks()
    expect(interrupted).toBe(true)
    expect((await database(env).select().from(structuredDataChecks).get())?.status).toBe("interrupted")
    expect(await database(env).select().from(structuredDataFindings)).toEqual([])
    expect(world.state.sent).toEqual([])
  })

  it("queues before claiming, then recovers a killed delivery without sending a second report", async () => {
    await summary()
    await runNextMessage()
    const db = database(env)
    const queued = env.CHECKS.messages.shift()
    if (!queued) {
      throw new Error("Expected an independent delivery")
    }
    const check = await db.select().from(structuredDataChecks).where(eq(structuredDataChecks.id, queued.checkId)).get()
    if (!check?.finishedAt) {
      throw new Error("Expected a completed check")
    }
    expect(queued).toMatchObject({
      alertRetry: 0,
      alertScope: { recipient: expect.any(String), preferences: expect.any(String) }
    })
    expect(JSON.stringify(queued)).not.toContain("@")
    expect(
      (await db.select().from(structuredDataSettings).where(eq(structuredDataSettings.shop, shop)).get())?.lastAlertAt
    ).toBeNull()
    expect(world.state.sent).toEqual([])
    const visits = [...store.state.visits]
    // Crash after reserving this check but before handing off to the provider.
    await db
      .update(structuredDataSettings)
      .set({ lastAlertAt: check.finishedAt })
      .where(eq(structuredDataSettings.shop, shop))
    const ack = vi.fn<() => void>()
    const retry = vi.fn<() => void>()
    const dispatch = (attempts: number) => worker.queue({ messages: [{ body: queued, attempts, ack, retry }] }, env)
    await dispatch(1)
    expect(world.state.sent).toEqual([])
    await dispatch(2)
    expect(world.state.sent).toHaveLength(1)
    expect(world.state.batches[0]?.key).toBe(`structured-data-summary:${shop}:${check.finishedAt.getTime()}`)
    // A lost acknowledgment after acceptance must reuse exactly the same provider key.
    await dispatch(3)
    expect(world.state.sent).toHaveLength(1)
    expect(ack).toHaveBeenCalledTimes(3)
    expect(retry).not.toHaveBeenCalled()
    expect(store.state.visits).toEqual(visits)
  })

  it("does not prepare a new destination when a completed crawl is redelivered", async () => {
    await summary()
    const original = env.CHECKS.messages[0]
    await runNextMessage()
    const pending = env.CHECKS.messages[0]
    expect(pending).toMatchObject({ alertRetry: 0 })
    await adminCall(env, "/structured-data/settings", { method: "PUT", body: { email: "different@example.test" } })
    const visits = [...store.state.visits]
    await worker.queue(
      { messages: [{ body: original, attempts: 2, ack: () => undefined, retry: () => undefined }] },
      env
    )
    expect(env.CHECKS.messages).toEqual([pending])
    await runChecks()
    expect(world.state.sent).toHaveLength(0)
    expect(store.state.visits).toEqual(visits)
  })

  it("cancels a prepared report if the owner changes the address before dispatch", async () => {
    await summary()
    await runNextMessage()
    expect(env.CHECKS.messages[0]).toMatchObject({ alertRetry: 0 })
    expect(
      (await adminCall(env, "/structured-data/settings", { method: "PUT", body: { email: "changed@example.test" } }))
        .status
    ).toBe(204)
    await runChecks()
    expect(world.state.sent).toEqual([])
    expect(
      (await database(env).select().from(structuredDataSettings).where(eq(structuredDataSettings.shop, shop)).get())
        ?.lastAlertAt
    ).toBeNull()
  })

  it("rejects alert retries for running, failed, missing and mismatched checks without reading the store", async () => {
    await summary()
    const pending = env.CHECKS.messages.shift()
    if (!pending) {
      throw new Error("Expected a queued check")
    }
    const retry = async (target = shop) =>
      worker.queue(
        {
          messages: [
            { body: { ...pending, shop: target, alertRetry: 1 }, ack: () => undefined, retry: () => undefined }
          ]
        },
        env
      )
    await retry()
    expect((await database(env).select().from(structuredDataChecks).get())?.status).toBe("running")
    await pauseInstallation(env, shop)
    await retry()
    await retry(otherShop)
    await eventCall(env, "shop/redact", { shop_domain: shop })
    await retry()
    expect(world.state.sent).toEqual([])
    expect(store.state.visits).toEqual([])
    expect(env.CHECKS.messages).toEqual([])
  })

  it.each([200, 429])(
    "protects a pending retry from simultaneous duplicate consumers across UTC midnight (%i)",
    async (status) => {
      vi.setSystemTime(Date.parse("2026-12-12T23:58:55Z"))
      world.state.resendStatus = 429
      await summary()
      await runNextCheck()
      const [retry] = env.CHECKS.messages
      if (!retry) {
        throw new Error("Expected a retry")
      }
      expect(retry).not.toHaveProperty("resumeAlert")
      world.state.resendStatus = null
      vi.setSystemTime(Date.now() + 60_000)
      const fallback = globalThis.fetch
      const started = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      let requests = 0
      vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith("/emails/batch") && ++requests === 1) {
          started.resolve()
          await release.promise
          if (status === 429) {
            return Response.json({ message: "Throttled" }, { status })
          }
        }
        return fallback(input, init)
      })
      const underway = runNextCheck()
      await started.promise
      try {
        vi.setSystemTime(Date.now() + 10_000)
        env.CHECKS.messages.push(retry)
        await runNextCheck()
        expect(requests).toBe(1)
        expect(world.state.sent).toHaveLength(0)
      } finally {
        release.resolve()
        await underway
      }
      vi.setSystemTime(Date.now() + 300_000)
      await runChecks()
      expect(requests).toBe(status === 429 ? 2 : 1)
      expect(world.state.sent).toHaveLength(1)
      await checkNow()
      await runChecks()
      expect(world.state.sent).toHaveLength(1)
      expect((await view()).latest?.status).toBe("finished")
    }
  )

  it.each([408, 502, 503, 504])(
    "preserves the original reservation if acceptance is followed by HTTP %i",
    async (status) => {
      const fallback = globalThis.fetch
      let attempts = 0
      vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        const accepted = await fallback(input, init)
        if (String(input).endsWith("/emails/batch") && ++attempts === 1) {
          return Response.json({ message: "Confirmation lost" }, { status })
        }
        return accepted
      })
      await summary()
      await runNextCheck()
      const [retry] = env.CHECKS.messages.splice(0)
      expect(retry).toMatchObject({ resumeAlert: true, alertRetry: 1 })
      expect(world.state.sent).toHaveLength(1)
      vi.setSystemTime(Date.now() + 10_000)
      await checkNow()
      await runChecks()
      expect(attempts).toBe(1)
      if (retry) {
        env.CHECKS.messages.push(retry)
      }
      vi.setSystemTime(Date.now() + 60_000)
      await runChecks()
      expect(attempts).toBe(2)
      expect(world.state.sent).toHaveLength(1)
    }
  )

  it("recovers a lost provider receipt across midnight without repeating the delivery or the scan", async () => {
    vi.setSystemTime(Date.parse("2026-12-12T23:59:55Z"))
    const fallback = globalThis.fetch
    let attempts = 0
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await fallback(input, init)
      if (String(input).endsWith("/emails/batch") && ++attempts === 1) {
        throw new Error("Receipt lost after acceptance")
      }
      return response
    })
    await summary()
    await runNextCheck()
    expect(world.state.sent).toHaveLength(1)
    const reserved = new Date()
    expect(env.CHECKS.messages[0]).toMatchObject({ alertRetry: 1, resumeAlert: true })
    expect((await database(env).select().from(structuredDataSettings).get())?.lastAlertAt).toEqual(reserved)
    const visits = [...store.state.visits]
    vi.setSystemTime(Date.now() + 60_000)
    await runChecks()
    expect(attempts).toBe(2)
    expect(world.state.sent).toHaveLength(1)
    expect(store.state.visits).toEqual(visits)
    expect((await database(env).select().from(structuredDataSettings).get())?.lastAlertAt).toEqual(reserved)
  })

  it("keeps the weekly reservation after a lost receipt, changed findings and provider key expiry", async () => {
    store.state.pages.set("/products/mask", html("Mask", product("Mask")))
    const fallback = globalThis.fetch
    let attempts = 0
    const statuses: number[] = []
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await fallback(input, init)
      if (String(input).endsWith("/emails/batch")) {
        statuses.push(response.status)
        if (++attempts === 1) {
          throw new Error("Lost receipt")
        }
      }
      return response
    })
    await summary()
    await runNextCheck()
    expect(world.state.sent).toHaveLength(1)
    const issue = (await view()).issues[0]!
    const ignored = await adminCall(env, "/structured-data/ignores", {
      method: "POST",
      body: { rule: issue.rule, key: issue.key, pageIds: [issue.pages[0]!.pageId] }
    })
    expect(ignored.status).toBe(204)
    vi.setSystemTime(Date.now() + 60_000)
    await runChecks()
    expect(statuses).toContain(409)
    world.state.batches.length = 0
    vi.setSystemTime(Date.parse("2026-12-14T14:07:00Z"))
    await scheduleChecks(env)
    expect(env.CHECKS.messages).toHaveLength(1)
    await runChecks()
    expect(world.state.sent).toHaveLength(1)
  })

  it("expires a retry two hours after completion without reopening the check", async () => {
    world.state.resendStatus = 503
    await summary()
    await runNextCheck()
    expect(env.CHECKS.messages).toHaveLength(1)
    world.state.resendStatus = null
    vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000)
    await runChecks()
    expect(world.state.sent).toEqual([])
    expect((await database(env).select().from(structuredDataChecks).get())?.status).toBe("finished")
  })

  it("keeps the check when a sender loses verification and the app has no fallback", async () => {
    await verifiedDomain()
    env.DEFAULT_SENDER = ""
    for (const domain of world.state.domains.values()) {
      domain.status = "failed"
    }
    await adminCall(env, "/sender")
    await firstCheck()
    expect(await view()).toMatchObject({ settings: { sender: "unavailable" }, latest: { status: "finished", done: 4 } })
    expect(world.state.sent).toEqual([])
  })

  it.each([403, 429, 503])("retries an alert after %i without crawling again or delivering twice", async (status) => {
    vi.setSystemTime(Date.parse("2026-12-12T23:59:55Z"))
    world.state.resendStatus = status
    await summary()
    await runNextCheck()
    const [next] = env.CHECKS.messages
    expect(next).toEqual({
      shop,
      checkId: expect.any(Number),
      alertRetry: 1,
      alertScope: {
        preferences: expect.stringMatching(/^[a-f0-9]{64}$/),
        recipient: expect.stringMatching(/^[a-f0-9]{64}$/)
      },
      ...(status === 503 ? { resumeAlert: true } : {})
    })
    expect(env.CHECKS.delays.at(-1)).toBe(60)
    expect((await view()).latest).toMatchObject({ status: "finished", done: 4 })
    expect(world.state.sent).toEqual([])
    const visits = [...store.state.visits]
    if (next) {
      env.CHECKS.messages.push(next)
    }
    world.state.resendStatus = null
    vi.setSystemTime(Date.now() + 60_000)
    await runChecks()
    expect(store.state.visits).toEqual(visits)
    expect(world.state.sent).toHaveLength(1)
    expect(world.state.batches[0]?.key).toBe(`structured-data-summary:${shop}:${Date.parse("2026-12-12T23:59:55Z")}`)
  })

  it("limits retries and keeps provider replies out of logs", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    const fallback = globalThis.fetch
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith("/emails/batch")
        ? Response.json({ message: "Blocked example@private.test" }, { status: 429 })
        : fallback(input, init)
    )
    try {
      await firstCheck()
      // One crawl and one delivery, then the two delayed provider retries.
      expect(env.CHECKS.delays).toEqual([undefined, undefined, 60, 300])
      const warnings = log.mock.calls.filter(([text]) => text === "Structured data alert failed")
      expect(warnings).toEqual(
        [0, 1, 2].map((attempt) => [
          "Structured data alert failed",
          { checkId: expect.any(Number), attempt, status: 429, retry: attempt < 2 }
        ])
      )
      expect(JSON.stringify(log.mock.calls)).not.toContain("private.test")
      expect((await database(env).select().from(structuredDataSettings).get())?.lastAlertAt).toBeNull()
      expect((await view()).latest?.status).toBe("finished")
    } finally {
      log.mockRestore()
    }
  })

  it("keeps recovery eligibility when a recovered reservation is throttled", async () => {
    await summary()
    await runNextMessage()
    const body = env.CHECKS.messages.shift()
    const db = database(env)
    const check = await db.select().from(structuredDataChecks).where(eq(structuredDataChecks.shop, shop)).get()
    if (!check?.finishedAt) {
      throw new Error("Expected a finished check")
    }
    await db
      .update(structuredDataSettings)
      .set({ lastAlertAt: check.finishedAt })
      .where(eq(structuredDataSettings.shop, shop))
    world.state.resendStatus = 429
    await worker.queue({ messages: [{ body, attempts: 2, ack: () => undefined, retry: () => undefined }] }, env)
    expect(env.CHECKS.messages[0]).toMatchObject({ resumeAlert: "if-claimed", alertRetry: 1 })
    world.state.resendStatus = null
    vi.setSystemTime(Date.now() + 60_000)
    await runChecks()
    expect(world.state.sent).toHaveLength(1)
  })

  it("asks the queue to redeliver a finished check's report if scheduling its retry fails", async () => {
    world.state.resendStatus = 503
    await summary()
    await runNextMessage()
    const body = env.CHECKS.messages.shift()
    const ack = vi.fn<() => void>()
    const retry = vi.fn<() => void>()
    vi.spyOn(env.CHECKS, "send").mockRejectedValueOnce(new Error("unavailable"))
    await worker.queue({ messages: [{ body, attempts: 1, ack, retry }] }, env)
    expect(retry).toHaveBeenCalledOnce()
    expect(ack).not.toHaveBeenCalled()
    expect((await view()).latest).toMatchObject({ status: "finished", done: 4 })
    expect(world.state.sent).toEqual([])
    expect(env.CHECKS.messages).toEqual([])
    world.state.resendStatus = null
    await worker.queue({ messages: [{ body, attempts: 2, ack, retry }] }, env)
    expect(ack).toHaveBeenCalledOnce()
    expect(world.state.sent).toHaveLength(1)
  })

  it("stops pending alerts after opt-out, and does not retry refused addresses", async () => {
    world.state.resendStatus = 429
    await summary()
    await runNextCheck()
    expect(env.CHECKS.messages).toHaveLength(1)
    await adminCall(env, "/structured-data/settings", { method: "PUT", body: { alerts: false } })
    world.state.resendStatus = null
    await runChecks()
    expect(world.state.sent).toEqual([])
    await adminCall(env, "/structured-data/settings", { method: "PUT", body: { alerts: true } })
    vi.setSystemTime(Date.now() + 60_000)
    store.state.pages.set("/pages/about", html("About", jsonLd({ "@type": "Product" })))
    world.state.resendStatus = 422
    vi.setSystemTime(Date.parse("2026-12-13T14:07:00Z"))
    await scheduleChecks(env)
    await runNextCheck()
    expect(env.CHECKS.messages).toHaveLength(0)
    expect((await view()).latest?.status).toBe("finished")
  })

  it.each([429, 503])("stops a pending report after a change of recipient or frequency (%i)", async (status) => {
    world.state.resendStatus = status
    await summary()
    await runNextCheck()
    expect(env.CHECKS.messages).toHaveLength(1)
    expect(JSON.stringify(env.CHECKS.messages)).not.toContain("@")
    const body = status === 503 ? { email: "new@example.test" } : { frequency: "daily" }
    expect((await adminCall(env, "/structured-data/settings", { method: "PUT", body })).status).toBe(204)
    world.state.resendStatus = null
    vi.setSystemTime(Date.now() + 60_000)
    await runChecks()
    expect(world.state.sent).toEqual([])
  })

  it("does not redirect a pending report if the shop's default address changes", async () => {
    world.state.resendStatus = 429
    await summary()
    await runNextCheck()
    const fallback = globalThis.fetch
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(init?.body).includes("query CheckAlert")) {
        return Response.json({ data: { shop: { name: "Fencing Test", email: "different@example.test" } } })
      }
      return fallback(input, init)
    })
    world.state.resendStatus = null
    vi.setSystemTime(Date.now() + 60_000)
    await runChecks()
    expect(world.state.sent).toEqual([])
  })

  it("honors an opt-out during sender lookup", async () => {
    const fallback = globalThis.fetch
    let changed = false
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await fallback(input, init)
      if (String(init?.body).includes("query CheckAlert")) {
        changed = true
        await database(env)
          .update(structuredDataSettings)
          .set({ alerts: false })
          .where(eq(structuredDataSettings.shop, shop))
      }
      return response
    })
    await firstCheck()
    expect(changed).toBe(true)
    expect(world.state.sent).toEqual([])
  })

  it("includes persistent issues once per seven shop dates, even if this week's scan finishes earlier", async () => {
    vi.setSystemTime(Date.parse("2026-12-12T23:59:55Z"))
    await verifiedDomain()
    await firstCheck()

    expect(world.state.sent).toHaveLength(1)
    expect(world.state.sent[0]).toMatchObject({
      to: ["owner@fencing.test"],
      subject: "Weekly issue summary for Fencing Test | Structured data"
    })
    expect(world.state.sent[0]?.html).toContain("Missing price")
    expect(world.state.sent[0]?.html).toContain("/structured-data/issues")
    expect(world.state.sent[0]?.html).not.toContain("/products/")
    expect(world.state.sent[0]?.from).toContain("@fencing.test")

    store.state.pages.set("/pages/about", html("About us", jsonLd({ "@type": "Product" })))
    vi.setSystemTime(Date.parse("2026-12-19T07:59:00Z"))
    await checkNow()
    await runChecks()
    expect(world.state.sent).toHaveLength(1)
    vi.setSystemTime(Date.parse("2026-12-19T14:00:00Z"))
    await checkNow()
    await runChecks()
    expect(world.state.sent).toHaveLength(1)
    await scheduleChecks(env)
    await runChecks()
    expect(world.state.sent).toHaveLength(2)
    expect(world.state.sent[1]?.html).toContain("Missing price")
    expect(world.state.sent[1]?.html).toContain("Dec 19, 2026")
    expect(world.state.batches[1]?.key).not.toBe(world.state.batches[0]?.key)
  })

  it("go to the address staff choose, or nowhere when turned off", async () => {
    await verifiedDomain()
    await adminCall(env, "/structured-data/settings", { method: "PUT", body: { email: "seo@fencing.test" } })
    await firstCheck()
    expect(world.state.sent.flatMap(({ to }) => to)).toEqual(["seo@fencing.test"])

    const invalid = await adminCall(env, "/structured-data/settings", { method: "PUT", body: { email: "seo" } })
    expect(invalid.status).toBe(400)
  })

  it("stay off when staff turn them off", async () => {
    await verifiedDomain()
    await adminCall(env, "/structured-data/settings", { method: "PUT", body: { alerts: false } })
    await firstCheck()
    expect(world.state.sent).toEqual([])
    expect((await view()).settings).toMatchObject({ alerts: false, email: null })
  })

  it("come from Merchant Kit's address until the shop verifies its own domain", async () => {
    await firstCheck()

    expect(world.state.sent).toHaveLength(1)
    expect(world.state.sent[0]?.from).toBe(`"Fencing Test" <${defaultSender}>`)
  })
})

describe("viewing a finding's code", () => {
  it("gives the scripts the page sent, to its own shop only", async () => {
    await firstCheck()
    const findingId = (await view()).issues[0]?.pages[0]?.findingId

    const code = await (await adminCall(env, `/structured-data/code?finding=${findingId}`)).json()
    expect(code.page).toMatchObject({ path: "/products/sword", title: "Club sword" })
    expect(code.scripts).toHaveLength(1)
    expect(code.scripts[0].source).toEqual({ kind: "theme" })
    expect(JSON.parse(code.scripts[0].body)).toMatchObject({ name: "Club sword" })

    const elsewhere = await adminCall(env, `/structured-data/code?finding=${findingId}`, {}, otherShop)
    expect(elsewhere.status).toBe(404)
  })

  it.each([
    "absent",
    "unpublished",
    "wrong-id",
    "changed",
    "swap",
    "missing-cursor",
    "repeated-cursor",
    "ambiguous",
    "incomplete",
    "preview"
  ])("keeps findings without file attribution for %s theme evidence", async (mode) => {
    await firstCheck()
    expect((await view()).issues[0]?.files).toEqual(["sections/main-product.liquid"])
    const responses = shopify.themePages
    if (mode === "preview") {
      const html = store.state.pages.get("/products/sword") ?? ""
      store.state.pages.set("/products/sword", html.replace('"role":"main"', '"role":"unpublished"'))
    } else if (mode === "absent") {
      responses.push(Response.json({ data: { themes: { nodes: [] } } }))
    } else if (mode === "unpublished") {
      responses.push(filesResponse({ role: "UNPUBLISHED" }))
    } else if (mode === "wrong-id") {
      responses.push(filesResponse({ id: "gid://shopify/OnlineStoreTheme/789" }))
    } else if (mode === "missing-cursor") {
      responses.push(filesResponse({}, true))
    } else {
      responses.push(filesResponse({}, true, "a"))
      if (mode === "changed") {
        responses.push(filesResponse({ updatedAt: "2026-12-11T00:00:00Z" }))
      }
      if (mode === "swap") {
        responses.push(filesResponse({ id: "gid://shopify/OnlineStoreTheme/789" }))
      }
      if (mode === "repeated-cursor") {
        responses.push(filesResponse({}, true, "a"))
      }
      if (mode === "ambiguous") {
        responses.push(
          filesResponse({}, false, null, [{ filename: "snippets/other.liquid", body: { content: productLiquid } }])
        )
      }
      if (mode === "incomplete") {
        responses.push(Response.json({ errors: [{ message: "unavailable" }] }))
      }
    }
    await checkNow()
    await runChecks()
    const [issue] = (await view()).issues
    expect(issue).toMatchObject({ rule: "no-price", files: [], sources: [{ kind: "unknown" }] })
    const code = await (await adminCall(env, "/structured-data/code?finding=" + issue?.pages[0]?.findingId)).json()
    expect(code.scripts).toMatchObject([{ source: { kind: "unknown" }, file: null }])
    expect(shopify.themeReads).toBeLessThanOrEqual(3)
  })

  it("names the theme file that wrote a script, checking the current revision even for unchanged scripts", async () => {
    await firstCheck()
    const [issue] = (await view()).issues
    expect(issue?.files).toEqual(["sections/main-product.liquid"])
    const code = await (await adminCall(env, `/structured-data/code?finding=${issue?.pages[0]?.findingId}`)).json()
    expect(code.scripts[0].file).toBe("sections/main-product.liquid")
    expect(shopify.themeReads).toBe(1)

    vi.setSystemTime(Date.now() + 60_000)
    await checkNow()
    await runChecks()
    expect(shopify.themeReads).toBe(2)

    store.state.pages.set("/products/sword", html("Club sword", product("Club sword", "0.00")))
    vi.setSystemTime(Date.now() + 60_000)
    await checkNow()
    await runChecks()
    expect(shopify.themeReads).toBe(3)
    expect((await view()).issues.map(({ files }) => files)).toEqual([["sections/main-product.liquid"]])
  })
})

describe("signing storefront requests", () => {
  it("signs each request for its own host, with signatures made once", async () => {
    await firstCheck()

    expect(crawler.made).toEqual([shop, "fencing.test"])
    expect(new Set(store.state.requests.map(({ host }) => host))).toEqual(new Set([shop, "fencing.test"]))
    expect(store.state.requests.filter(({ host, signature }) => !signature?.startsWith(`sig1=:${host}-`))).toEqual([])

    vi.setSystemTime(Date.now() + 60_000)
    await checkNow()
    await runChecks()
    expect(crawler.made).toHaveLength(2)
  })

  it("keeps a signature with more than two weeks left, and replaces one with less", async () => {
    crawler.signatures.push(crawlerSignature(shop, 10 * day))
    crawler.signatures.push(crawlerSignature("fencing.test", 30 * day))
    crawler.signatures.push(crawlerSignature(shop, 60 * day, "Staff's own crawler"))

    await firstCheck()

    expect(crawler.made).toEqual([shop])
    expect(store.state.requests.find(({ host }) => host === "fencing.test")?.signature).toBe("sig1=:fencing.test-2:")
  })

  it("reads the store unsigned while Shopify won't make a signature, and asks again an hour later", async () => {
    crawler.allowed = false

    await firstCheck()

    expect((await view()).latest).toMatchObject({ status: "finished", done: 4 })
    expect(store.state.requests.filter(({ signature }) => signature !== null)).toEqual([])

    crawler.allowed = true
    vi.setSystemTime(Date.now() + 61 * 60 * 1000)
    await checkNow()
    await runChecks()
    expect(crawler.made).toEqual([shop, "fencing.test"])
  })
})

describe("erasing a shop", () => {
  it("drops settings, protected access, crawler signatures and pending retries with its pages and checks", async () => {
    world.state.resendStatus = 429
    await summary()
    await runNextCheck()
    expect(env.CHECKS.messages).toHaveLength(1)
    await database(env)
      .update(structuredDataSettings)
      .set({ storefrontPassword: "example", passwordOrigin: origin, alertEmail: "sample@example.test" })
    expect(env.TOKENS.values.has(`crawler:${shop}`)).toBe(true)

    await eventCall(env, "shop/redact", { shop_domain: shop })

    world.state.resendStatus = null
    await runChecks()
    expect(world.state.sent).toEqual([])
    expect(await database(env).select().from(structuredDataSettings).all()).toEqual([])
    expect(await database(env).select().from(structuredDataPages).all()).toEqual([])
    expect(await database(env).select().from(structuredDataChecks).all()).toEqual([])
    expect(env.TOKENS.values.has(`crawler:${shop}`)).toBe(false)
  })
})

describe("Google comparison connections", () => {
  it("opens a protected storefront once per listing batch and keeps cookies inside the verified store", async () => {
    store.state.password = "fence"
    await firstCheck()
    await adminCall(env, "/structured-data/password", { method: "PUT", body: { password: "fence" } })
    const login = vi.spyOn(store, "login")
    const read = coverageReader(env, shop, origin + "/")
    expect(await read("//other.test/products/mask")).toBeNull()
    expect(login).not.toHaveBeenCalled()
    expect(await read("/products/mask")).toMatchObject({ path: "/products/mask" })
    expect(await read("/products/sword")).toMatchObject({ path: "/products/sword" })
    expect(login).toHaveBeenCalledTimes(1)
    const next = coverageReader(env, shop, origin + "/")
    expect(await next("/products/missing")).toBe("unreachable")
    expect(login).toHaveBeenCalledTimes(2)
    const changed = coverageReader(env, shop, "https://different.test/")
    store.state.visits.length = 0
    await expect(changed("/products/mask")).rejects.toThrow("Storefront changed")
    expect(store.state.visits).not.toContain("/products/mask")
    const otherCookies: (string | null)[] = []
    const original = fetch
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "https://" + otherShop + "/") {
        otherCookies.push(new Headers(init?.headers).get("cookie"))
        return answer("https://" + otherShop + "/password", html("Closed"))
      }
      return original(input, init)
    })
    expect(await coverageReader(env, otherShop)("/products/mask")).toBe("password")
    expect(otherCookies).toEqual([null])
    expect(login).toHaveBeenCalledTimes(3)
  })
  it.each([429, 503])("returns busy after a repeated Shopify %s on a product", async (status) => {
    const original = fetch
    let attempts = 0
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) !== origin + "/products/mask") {
        return original(input, init)
      }
      attempts++
      return Promise.resolve(answer(String(input), "busy", { status, headers: { "retry-after": "0" } }))
    })
    expect(await coverageReader(env, shop)("/products/mask")).toBe("busy")
    expect(attempts).toBe(2)
  })
  const post = (action: string, body: object, forShop = shop) =>
    adminCall(env, "/structured-data/google/" + action, { method: "POST", body }, forShop)
  async function signIn(service: "merchant" | "search", forShop = shop) {
    const { url, session } = await (await post("begin", { service }, forShop)).json()
    const start = await worker.fetch(new Request(url), env)
    expect((await worker.fetch(new Request(url), env)).status).toBe(400)
    const prompt = new URL(start.headers.get("location") ?? "")
    expect(prompt.searchParams.get("scope")).toBe(
      "openid " + (service === "merchant" ? merchantScope : searchConsoleScope)
    )
    const callback = "https://sign-in.test/google/callback?code=google-code&state=" + prompt.searchParams.get("state")
    expect((await worker.fetch(new Request(callback), env)).status).toBe(200)
    expect((await worker.fetch(new Request(callback), env)).status).toBe(400)
    return { service, session }
  }
  it("keeps two merchants' grants, snapshots and pending selections separate throughout a refresh and disconnect", async () => {
    Object.assign(env, { MERCHANT_CLIENT_ID: "separate", MERCHANT_CLIENT_SECRET: "example" })
    const secondOrigin = "https://second.test"
    google.state.sites.push({ siteUrl: secondOrigin + "/", permissionLevel: "siteOwner" })
    const original = fetch
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      if (url.pathname === "/admin/oauth/access_token" && String(init?.body).includes("online-access-token")) {
        return Response.json({
          access_token: "staff",
          associated_user: { account_owner: true },
          associated_user_scope: "read_products,read_themes"
        })
      }
      if (url.hostname === otherShop && String(init?.body).includes("SearchConsoleStore")) {
        return Response.json({ data: { shop: { primaryDomain: { url: secondOrigin } } } })
      }
      if (url.hostname !== "merchantapi.googleapis.com") {
        return original(input, init)
      }
      expect(init?.method).toBe("GET")
      const id = url.pathname.includes("/123") ? "123" : "456"
      if (url.pathname.endsWith("/homepage")) {
        return Response.json({ claimed: true, uri: id === "123" ? origin : secondOrigin })
      }
      if (url.pathname.endsWith("/products")) {
        return Response.json({
          products: [
            {
              offerId: "private-" + id,
              feedLabel: "US",
              contentLanguage: "en",
              productAttributes: { title: "Item " + id }
            }
          ]
        })
      }
      return Response.json({ name: "accounts/" + id, accountName: id })
    })
    const primary = await signIn("search")
    const second = await signIn("search", otherShop)
    for (const [flow, owner, expected] of [
      [primary, shop, origin],
      [second, otherShop, secondOrigin]
    ] as const) {
      const selection = await (await post("choose", flow, owner)).json()
      expect(selection.scope).toBe(expected + "/")
      expect((await post("confirm", { ...flow, ...selection }, owner)).status).toBe(200)
    }
    google.state.scope = "openid " + merchantScope
    const first = await signIn("merchant")
    const other = await signIn("merchant", otherShop)
    const market = { country: "US", label: "US", language: "en", destination: "FREE_LISTINGS" }
    expect((await post("confirm", { ...first, selection: { market, account: "456" } })).status).toBe(409)
    expect((await post("confirm", { ...first, selection: { market, account: "123" } }, otherShop)).status).toBe(409)
    for (const [flow, owner, id] of [
      [first, shop, "123"],
      [other, otherShop, "456"]
    ] as const) {
      expect((await post("confirm", { ...flow, selection: { market, account: id } }, owner)).status).toBe(200)
      const state = await merchantAccount(env, owner)
      if (!state) {
        throw new Error("Expected connection")
      }
      await advanceMerchant(env, state.generation, Date.now())
      const at = (await merchantAccount(env, owner))?.updatedAt
      const data = await adminCall(env, "/structured-data/google/listings?at=" + at, {}, owner)
      expect((await data.json()).rows).toMatchObject([{ offer: "private-" + id }])
    }
    const { session } = await (await post("begin", { service: "merchant", reuse: true })).json()
    const change = { session, service: "merchant" }
    expect((await (await post("choose", change)).json()).accounts).toMatchObject([{ id: "123" }])
    expect((await post("confirm", { ...change, selection: { market, account: "456" } })).status).toBe(409)
    const search = await database(env).select().from(searchConsoleConnections).all()
    const listings = await merchantAccount(env, shop)
    expect(search[0]?.subjectHash).toMatch(/^[\w-]{43}$/)
    expect(search[0]?.subjectHash).toEqual(search[1]?.subjectHash)
    expect(listings?.subjectHash).toBeTruthy()
    expect(listings?.subjectHash).not.toEqual(search[0]?.subjectHash)
    await post("disconnect", first)
    await post("disconnect", primary)
    expect(google.state.revoked).toEqual([])
    expect(await merchantAccount(env, shop)).toBeUndefined()
    expect((await post("choose", change)).status).toBe(409)
    await refreshSearchConsole(env, otherShop)
    expect(await searchConsoleView(env, otherShop, { origin: secondOrigin, pages: [], findings: [] })).toMatchObject({
      status: "connected",
      scope: secondOrigin + "/"
    })
    const remaining = await merchantAccount(env, otherShop)
    expect(remaining).toMatchObject({ account: "456", active: expect.any(String) })
    await post("disconnect", other, otherShop)
    expect(google.state.revoked).toEqual([remaining?.refreshToken])
    await refreshSearchConsole(env, otherShop)
    await post("disconnect", second, otherShop)
    expect(google.state.revoked).toHaveLength(2)
    expect(google.state.live.size).toBe(0)
  })
  it("releases an expired selection only when the login has no other user", async () => {
    const first = await signIn("search")
    const pick = await (await post("choose", first)).json()
    expect((await post("confirm", { ...first, ...pick })).status).toBe(200)
    await signIn("search")
    await expiredSelections(env, Date.now() + 600_001)
    expect(google.state.revoked).toEqual([])
    google.state.subject = "different-login"
    const pending = await signIn("search")
    vi.setSystemTime(Date.now() + 600_001)
    await expiredSelections(env, Date.now())
    expect(google.state.revoked).toEqual(["google-refresh-3"])
    expect((await post("choose", pending)).status).toBe(409)
    await refreshSearchConsole(env, shop)
  })
  it("requires a confirmed property for this shop and checks owner access again", async () => {
    await firstCheck()
    const flow = await signIn("search")
    expect((await post("choose", flow, otherShop)).status).toBe(409)
    const selection = await (await post("choose", flow)).json()
    expect(selection).toMatchObject({ property: "sc-domain:fencing.test", scope: origin + "/" })
    expect((await post("confirm", { ...flow, ...selection, property: "sc-domain:wrong.test" })).status).toBe(409)
    expect((await view()).searchConsole.status).toBe("off")
    world.state.owner = false
    expect((await post("confirm", { ...flow, ...selection })).status).toBe(403)
    world.state.owner = true
    expect((await post("confirm", { ...flow, ...selection })).status).toBe(200)
    await runChecks()
    const data = await (await adminCall(env, "/structured-data/google")).json()
    expect(data.search.status).toBe("connected")
    expect(data.pages).toHaveLength(4)
    expect(data.pages[0].inspection.indexVerdict).toEqual("PASS")
    expect(data.pages[0].inspection.inspectionLink).toContain("resource_id=sc-domain%3Afencing.test&id=sample-")
    expect(JSON.stringify(data)).not.toContain("subjectHash")
    expect(JSON.stringify(data)).not.toContain(google.state.subject)
    expect((await post("confirm", { ...flow, ...selection })).status).toBe(409)
  })
  it("discards delayed Google inspections after disconnect, even if the response was already in flight", async () => {
    await firstCheck()
    const flow = await signIn("search")
    const pick = await (await post("choose", flow)).json()
    expect((await post("confirm", { ...flow, ...pick })).status).toBe(200)
    const original = fetch
    let removed = false
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const result = await original(input, init)
      if (!removed && new URL(String(input)).host === "searchconsole.googleapis.com") {
        removed = true
        await post("disconnect", flow)
      }
      return result
    })
    await runChecks()
    expect(removed).toBe(true)
    expect((await view()).searchConsole.status).toBe("off")
    expect(await database(env).$count(searchConsoleInspections)).toBe(0)
  })

  it("limits Merchant Center to verified accounts, publishes complete pages, retains the last snapshot on throttling and clears it on disconnect", async () => {
    await firstCheck()
    Object.assign(env, { MERCHANT_CLIENT_ID: "separate", MERCHANT_CLIENT_SECRET: "example" })
    google.state.scope = "openid " + merchantScope
    const link = origin + "/products/mask?variant=42"
    store.state.pages.set(
      "/products/mask",
      html(
        "Mask",
        `<script>var Shopify = Shopify || {};
          Shopify.shop = "${shop}"; Shopify.locale = "en"; Shopify.currency = {"active":"USD"};
          Shopify.country = "US"; Shopify.theme = {"name":"Example","id":45,"role":"main"};</script>`,
        jsonLd({
          "@context": "https://schema.org",
          "@type": "Product",
          name: "Mask",
          offers: {
            "@type": "Offer",
            url: link,
            price: "120",
            priceCurrency: "USD",
            availability: "https://schema.org/InStock"
          }
        })
      )
    )
    const original = fetch
    let throttle = false
    let storeBusy = false
    let repeatedCursor = false
    let duplicate = false
    let match = false
    let comparisonQuery = ""
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      if (url.pathname === "/admin/oauth/access_token" && String(init?.body).includes("online-access-token")) {
        return Response.json({
          access_token: "sample",
          associated_user: { account_owner: true },
          associated_user_scope: "read_products,read_themes"
        })
      }
      if (url.href === admin && String(init?.body).includes("ComparisonProducts")) {
        comparisonQuery = String(init?.body)
        return Response.json({
          data: {
            nodes: [
              {
                id: "gid://shopify/ProductVariant/42",
                title: "Large",
                sku: "BLUE",
                barcodes: { nodes: [], pageInfo: { hasNextPage: false } },
                availableForSale: true,
                product: { id: "gid://shopify/Product/91", title: "Mask", handle: "mask", featuredMedia: null },
                contextualPricing: { price: { amount: "120.00", currencyCode: "USD" } }
              }
            ]
          }
        })
      }
      if (url.host !== "merchantapi.googleapis.com") {
        if (storeBusy && url.href === origin + "/products/mask") {
          return answer(url.href, "Busy", { status: 429, headers: { "retry-after": "0" } })
        }
        return original(input, init)
      }
      expect(init?.method).toBe("GET")
      const account = { name: "accounts/123", accountName: "Test" }
      if (url.pathname.endsWith("/accounts")) {
        return Response.json({ accounts: [account] })
      }
      if (url.pathname.endsWith("/homepage")) {
        return Response.json({ claimed: true, uri: match ? origin : "https://other.test/" })
      }
      if (url.pathname.endsWith("/123")) {
        return Response.json(account)
      }
      if (throttle) {
        return new Response("", { status: 429 })
      }
      const product = {
        feedLabel: "US",
        contentLanguage: "en",
        offerId: "offer-a",
        productAttributes: { link: origin + "/products/mask", title: "Mask" },
        productStatus: { destinationStatuses: [{ reportingContext: "FREE_LISTINGS", disapprovedCountries: ["US"] }] }
      }
      if (repeatedCursor && url.searchParams.has("pageToken")) {
        return Response.json({ products: [], nextPageToken: "second" })
      }
      return Response.json(
        url.searchParams.has("pageToken")
          ? {
              products: [
                {
                  ...product,
                  offerId: "offer-b",
                  productAttributes: {
                    link,
                    title: "Mask",
                    price: { amountMicros: "119000000", currencyCode: "USD" },
                    availability: "IN_STOCK"
                  },
                  productStatus: {
                    destinationStatuses: [{ reportingContext: "FREE_LISTINGS", approvedCountries: ["US"] }]
                  }
                }
              ]
            }
          : {
              products: duplicate
                ? [product, { ...product, offerId: "offer-c", productAttributes: { link, title: "Mask" } }]
                : [product],
              nextPageToken: "second"
            }
      )
    })
    const flow = await signIn("merchant")
    const choice = {
      ...flow,
      selection: {
        account: "123",
        market: { country: "US", language: "en", label: "US", destination: "FREE_LISTINGS" }
      }
    }
    expect((await post("confirm", choice)).status).toBe(409)
    match = true
    expect(await (await post("choose", flow)).json()).toMatchObject({ accounts: [{ matches: true }] })
    expect((await post("confirm", choice)).status).toBe(200)
    const account = await merchantAccount(env, shop)
    const tick = () => advanceMerchant(env, account?.generation ?? "", Date.now())
    await tick()
    expect((await merchantAccount(env, shop))?.active).toBeNull()
    await tick()
    const dashboard = await (await adminCall(env, "/structured-data/google")).json()
    expect(comparisonQuery).toContain("barcodes(first:20)")
    expect(comparisonQuery).toContain("featuredMedia")
    expect(comparisonQuery).not.toMatch(/\bbarcode\b|featuredImage/)
    const differences = "/structured-data/google/listings?group=differences&at=" + dashboard.merchant.updatedAt
    expect(await (await adminCall(env, differences)).json()).toMatchObject({
      total: 1,
      rows: [
        {
          offer: "offer-b",
          variant: "42",
          differences: ["price"],
          google: { price: "119" },
          shopify: { price: "120" },
          markup: [{ price: "120" }]
        }
      ]
    })
    expect(dashboard.merchant.counts).toEqual({ all: 2, disapproved: 1, differences: 1, unverified: 1 })
    const coverage = async (path: string) =>
      (await adminCall(env, "/structured-data/coverage", { method: "POST", body: { path } })).json()
    expect((await coverage("/products/mask")).google.listing).toMatchObject({
      variant: "42",
      price: "119",
      currency: "USD"
    })
    expect((await coverage("/products/sword")).google.listing).toBeUndefined()
    const repeat = await (await post("begin", { service: "merchant", reuse: true })).json()
    expect((await post("confirm", { ...choice, session: repeat.session })).status).toBe(200)
    expect((await merchantAccount(env, shop))?.generation).toBe(account?.generation)
    const path = "/structured-data/google/listings?group=disapproved&at=" + dashboard.merchant.updatedAt
    expect(await (await adminCall(env, path)).json()).toMatchObject({
      total: 1,
      rows: [{ offer: "offer-a", reason: "link" }]
    })
    expect((await adminCall(env, path, {}, otherShop)).status).toBe(409)
    throttle = true
    vi.setSystemTime(Date.now() + 120000)
    await post("refresh", flow)
    await tick()
    expect((await merchantAccount(env, shop))?.failure).toBe("limited")
    expect((await adminCall(env, path)).status).toBe(200)
    throttle = false
    duplicate = true
    repeatedCursor = true
    vi.setSystemTime(Date.now() + 61000)
    await tick()
    await tick()
    expect((await merchantAccount(env, shop))?.failure).toBe("failed")
    expect((await adminCall(env, path)).status).toBe(200)
    repeatedCursor = false
    vi.setSystemTime(Date.now() + 61000)
    await tick()
    const refreshed = await (await adminCall(env, "/structured-data/google")).json()
    expect(refreshed.merchant.counts).toEqual({ all: 3, disapproved: 2, differences: 0, unverified: 3 })
    const matches = await (
      await adminCall(env, "/structured-data/google/listings?variant=42&at=" + refreshed.merchant.updatedAt)
    ).json()
    expect(matches.rows).toMatchObject([
      { reason: "multiple", differences: [] },
      { reason: "multiple", differences: [] }
    ])
    expect((await coverage("/products/mask")).google.listing).toBeUndefined()
    expect((await adminCall(env, path)).status).toBe(409)

    // Fresh Google consent rotates the token. Keep the old rows through a failed page and resume at that page.
    const previous = await merchantAccount(env, shop)
    const renewed = await signIn("merchant")
    expect((await post("confirm", { ...renewed, selection: choice.selection })).status).toBe(200)
    expect((await merchantAccount(env, shop))?.refreshToken).not.toEqual(previous?.refreshToken)
    expect(google.state.revoked).toEqual([])
    duplicate = false
    storeBusy = true
    await tick()
    await tick()
    expect(await merchantAccount(env, shop)).toMatchObject({
      active: previous?.active,
      updatedAt: previous?.updatedAt,
      cursor: "second",
      failure: "failed"
    })
    const oldPage = "/structured-data/google/listings?at=" + refreshed.merchant.updatedAt
    expect(await (await adminCall(env, oldPage)).json()).toMatchObject({ total: 3 })
    storeBusy = false
    vi.setSystemTime(Date.now() + 61_000)
    await tick()
    expect(await merchantAccount(env, shop)).toMatchObject({ job: null, cursor: null, failure: null })
    expect((await adminCall(env, oldPage)).status).toBe(409)
    expect((await (await adminCall(env, "/structured-data/google")).json()).merchant.counts).toEqual(
      dashboard.merchant.counts
    )
    await post("disconnect", flow)
    expect(await merchantAccount(env, shop)).toBeUndefined()
    expect((await adminCall(env, path)).status).toBe(409)
  })
})

describe("Search Console", () => {
  /** The Worker's sign-in address, which Google's client lists, apart from wherever the admin is served. */
  const signInOrigin = "https://sign-in.test"

  /** Staff connect Search Console: the admin opens the Worker's sign-in in a new window, and Google sends it back. */
  async function connect(answer: (state: string) => string = (state) => `code=google-code&state=${state}`) {
    const { url } = await (await adminCall(env, "/structured-data/search-console", { method: "POST" })).json()
    const start = await worker.fetch(new Request(url), env)
    const signIn = new URL(start.headers.get("location") ?? "")
    const callback = await worker.fetch(
      new Request(`${signInOrigin}/google/callback?${answer(signIn.searchParams.get("state") ?? "")}`),
      env
    )
    return { url, start, signIn, callback }
  }

  const searchConsole = async () => (await view()).searchConsole

  it("connects in its own window, finds the store's property and asks Google about each page a check reads", async () => {
    await firstCheck()
    const { url, start, signIn, callback } = await connect()

    expect(new URL(url).origin).toBe(signInOrigin)
    expect(start.status).toBe(302)
    expect(signIn.origin + signIn.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth")
    expect(Object.fromEntries(signIn.searchParams)).toMatchObject({
      client_id: "google-client",
      redirect_uri: `${signInOrigin}/google/callback`,
      scope: "openid " + searchConsoleScope,
      access_type: "offline",
      code_challenge_method: "S256"
    })
    expect(callback.status).toBe(200)
    expect(await callback.text()).toContain("Search Console is connected")

    // Connecting starts a check of the whole store, which asks Google about each page it reads.
    await runChecks()
    expect(google.state.inspected.toSorted()).toEqual([
      `${origin}/`,
      `${origin}/pages/about`,
      `${origin}/products/mask`,
      `${origin}/products/sword`
    ])
    expect(await searchConsole()).toMatchObject({
      status: "connected",
      siteUrl: "sc-domain:fencing.test",
      impressions: 84,
      byAppearance: { snippets: 60, listings: 24 },
      pages: { valid: 0, errors: 0, notIndexed: 0, noMarkup: 4 },
      findings: [{ result: "notFound" }]
    })
  })

  it("keeps the prior analytics timestamp after throttling until a complete refresh succeeds", async () => {
    await firstCheck()
    await connect()
    await runChecks()
    const previous = Date.now()
    expect(await searchConsole()).toMatchObject({ impressionsAt: previous, impressions: 84 })
    vi.setSystemTime(previous + 60_000)
    google.state.unavailable = true
    await expect(refreshSearchConsole(env, shop)).rejects.toThrow("Google answered 429")
    const later = await searchConsoleView(env, shop, { origin, pages: [], findings: [] }, previous + 30 * 86_400_000)
    expect(later).toMatchObject({
      impressionsAt: previous,
      impressions: 84,
      byAppearance: { snippets: 60, listings: 24 }
    })
    google.state.unavailable = false
    await refreshSearchConsole(env, shop)
    expect(await searchConsole()).toMatchObject({ impressionsAt: Date.now(), impressions: 84 })
  })

  it("denies connection changes and alert redirection after ownership is lost", async () => {
    await firstCheck()
    await connect()
    await runChecks()
    const update = (email: string) =>
      adminCall(env, "/structured-data/settings", { method: "PUT", body: { email, alerts: false } })
    expect((await update("original@example.test")).status).toBe(204)
    world.state.owner = false
    for (const method of ["POST", "DELETE"] as const) {
      expect((await adminCall(env, "/structured-data/search-console", { method })).status).toBe(403)
    }
    expect((await update("other@example.test")).status).toBe(403)
    expect((await view()).settings).toMatchObject({ canManage: false, email: null })
    expect(google.state.revoked).toEqual([])
    world.state.owner = true
    expect(await view()).toMatchObject({
      settings: { canManage: true, email: "original@example.test" },
      searchConsole: { status: "connected" }
    })
  })

  it("filters broad properties and drops earlier inspections and analytics when Shopify changes the host", async () => {
    await firstCheck()
    await connect()
    await runChecks()
    expect(google.state.filters).toHaveLength(2)
    for (const pattern of google.state.filters) {
      const filter = new RegExp(pattern)
      expect(filter.test(origin + "/products/item")).toBe(true)
      expect(filter.test(origin + ".other.example/products/item")).toBe(false)
      expect(filter.test("https://sibling.fencing.test/products/item")).toBe(false)
    }
    shopify.primary = "https://another.example/"
    expect(await searchConsole()).toEqual({ status: "missing", host: "another.example" })
    shopify.primary = "https://another.example/fr/"
    google.state.sites.push({ siteUrl: shopify.primary, permissionLevel: "siteOwner" })
    vi.setSystemTime(Date.now() + 100000)
    expect(await searchConsole()).toMatchObject({
      status: "connected",
      scope: shopify.primary,
      findings: [],
      pages: { valid: 0, noMarkup: 0 }
    })
    expect(new RegExp(google.state.filters.at(-1) ?? "").test("https://another.example/friday")).toBe(false)
  })
  it("puts Google's verdict beside the issue it agrees with", async () => {
    google.state.problems.set(`${origin}/products/sword`, ['Missing field "price" (in "offers")'])
    google.state.problems.set(`${origin}/products/mask`, [])
    await firstCheck()
    await connect()
    await runChecks()

    const { issues, searchConsole: google_ } = await view()
    const sword = issues[0]?.pages[0]?.findingId
    expect(google_).toMatchObject({
      status: "connected",
      pages: { valid: 1, errors: 1, notIndexed: 0, noMarkup: 2 },
      findings: [{ findingId: sword, result: "found" }]
    })
  })

  it("asks Google about a page at most once a day", async () => {
    await firstCheck()
    await connect()
    await runChecks()
    await checkNow()
    await runChecks()

    expect(google.state.inspected.filter((url) => url === `${origin}/products/sword`)).toHaveLength(1)
  })

  it("works once for each window, and not at all for a stale one", async () => {
    const { url, signIn } = await connect()

    expect((await worker.fetch(new Request(url), env)).status).toBe(400)
    const again = await worker.fetch(
      new Request(`${signInOrigin}/google/callback?code=google-code&state=${signIn.searchParams.get("state")}`),
      env
    )
    expect(again.status).toBe(400)
    expect(await again.text()).toContain("expired")
  })

  it("stays off when staff cancel or don't allow access, and gives back what they allowed", async () => {
    await connect((state) => `error=access_denied&state=${state}`)
    expect(await searchConsole()).toEqual({ status: "off" })

    google.state.scope = "openid"
    const { callback } = await connect()
    expect(await callback.text()).toContain("needs permission")
    expect(google.state.revoked).toEqual(["google-refresh-1"])
    expect(await searchConsole()).toEqual({ status: "off" })
  })

  it("says when the account has no property for the store, and finds one staff add later", async () => {
    google.state.sites = [{ siteUrl: "sc-domain:other.test", permissionLevel: "siteOwner" }]
    await firstCheck()
    await connect()
    expect(await searchConsole()).toEqual({ status: "missing", host: "fencing.test" })

    google.state.sites.push({ siteUrl: `${origin}/`, permissionLevel: "siteFullUser" })
    vi.setSystemTime(Date.now() + 2 * 60_000)
    expect(await searchConsole()).toMatchObject({ status: "connected", siteUrl: `${origin}/` })
  })

  it("shows access lost when Google stops taking the token, until staff reconnect", async () => {
    await firstCheck()
    await connect()
    await runChecks()
    google.state.live.clear()
    vi.setSystemTime(Date.now() + 21 * 60 * 60_000)

    await checkNow()
    await runChecks()
    expect(await searchConsole()).toEqual({ status: "lost", lostAt: Date.now() })

    await connect()
    expect(await searchConsole()).toMatchObject({ status: "connected" })
  })

  it("preserves access on reauthorization, including consent refusal and an unavailable subject", async () => {
    await connect()
    await connect()
    expect(google.state.revoked).toEqual([])
    google.state.scope = "openid"
    await connect()
    google.state.scope = "openid " + searchConsoleScope
    google.state.subject = ""
    await connect()
    expect(google.state.revoked).toEqual([])
    expect((await database(env).select().from(searchConsoleConnections).get())?.refreshToken).toBe("google-refresh-2")
    await refreshSearchConsole(env, shop)
    expect(await searchConsole()).toMatchObject({ status: "connected" })
  })

  it("never revokes a login that could still belong to an older connection", async () => {
    await connect()
    await database(env).insert(searchConsoleConnections).values({
      shop: otherShop,
      refreshToken: "unknown-login",
      connectedAt: new Date()
    })
    expect((await adminCall(env, "/structured-data/search-console", { method: "DELETE" })).status).toBe(204)
    expect(google.state.revoked).toEqual([])
    expect(await searchConsole()).toEqual({ status: "off" })
  })

  it("does not restore a connection if staff disconnect while Google is returning the identity", async () => {
    await connect()
    const original = fetch
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "https://openidconnect.googleapis.com/v1/userinfo") {
        await adminCall(env, "/structured-data/search-console", { method: "DELETE" })
      }
      return original(input, init)
    })
    expect((await connect()).callback.status).toBe(400)
    expect(await searchConsole()).toEqual({ status: "off" })
  })

  it("keeps Google’s report link on a fixed page while it belongs to the same property", async () => {
    await firstCheck()
    await connect()
    await runChecks()
    store.state.pages.set("/products/sword", html("Club sword", product("Club sword", "45.00")))
    vi.setSystemTime(Date.now() + 60_000)
    await checkNow()
    await runChecks()
    const { fixed, searchConsole: current } = await view()
    expect(current).toMatchObject({
      status: "connected",
      inspectionLinks: { [fixed[0].pages[0].pageId]: expect.stringContaining("&id=sample-") }
    })
    google.state.sites = [{ siteUrl: origin + "/", permissionLevel: "siteOwner" }]
    await refreshSearchConsole(env, shop)
    expect(await searchConsole()).toMatchObject({ siteUrl: origin + "/", inspectionLinks: {} })
    expect(JSON.stringify(await searchConsole())).not.toContain("sample-")
  })

  it("replaces the token when staff connect another account", async () => {
    await connect()
    google.state.subject = "another-login"
    await connect()

    expect(google.state.revoked).toEqual(["google-refresh-1"])
  })

  it("disconnects at Google too and forgets what Google said", async () => {
    await firstCheck()
    await connect()
    await runChecks()

    const answer = await adminCall(env, "/structured-data/search-console", { method: "DELETE" })

    expect(answer.status).toBe(204)
    expect(google.state.revoked).toEqual(["google-refresh-1"])
    expect(await searchConsole()).toEqual({ status: "off" })
    expect(await database(env).select().from(searchConsoleInspections).all()).toEqual([])
  })

  it("is forgotten, at Google too, when the shop is erased", async () => {
    await connect()

    await eventCall(env, "shop/redact", { shop_domain: shop })

    expect(google.state.revoked).toEqual(["google-refresh-1"])
  })
})
