import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { IssuesSummary, IssuesView } from "../../shared/issuesApi"
import { database } from "../src/db"
import { structuredDataChecks, structuredDataPages } from "../src/db/schema"
import worker, { sweepCron } from "../src/index"
import { adminCall, defaultSender, eventCall, fakeWorld, otherShop, shop, testEnv, workContext } from "./fakes"

let env: Awaited<ReturnType<typeof testEnv>>
let world: ReturnType<typeof fakeWorld>
let store: ReturnType<typeof fakeStorefront>

const origin = "https://fencing.test"
const admin = `https://${shop}/admin/api/2026-10/graphql.json`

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
    /** How many more times Shopify answers each path with 429, asking the visitor to slow down. */
    busy: new Map<string, number>()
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

/** Shopify's answers to the checks' Admin API queries: the shop's time zone, name and email, and the theme's files. */
function adminAnswer(query: string) {
  if (query.includes("query CheckZone")) {
    return shopify.down
      ? new Response(null, { status: 503 })
      : Response.json({ data: { shop: { ianaTimezone: "America/Los_Angeles" } } })
  }
  if (query.includes("query CheckAlert")) {
    return Response.json({ data: { shop: { name: "Fencing Test", email: "owner@fencing.test" } } })
  }
  if (query.includes("query CheckThemeFiles")) {
    shopify.themeReads += 1
    return Response.json({
      data: { theme: { files: { nodes: themeFiles, pageInfo: { hasNextPage: false, endCursor: null } } } }
    })
  }
  return undefined
}

/** Whether Shopify's Admin API is failing, and how many times a check read the theme's files. */
const shopify = { down: false, themeReads: 0 }

beforeEach(async () => {
  shopify.down = false
  shopify.themeReads = 0
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-12T18:00:00Z") })
  env = await testEnv([shop, otherShop])
  world = fakeWorld()
  store = fakeStorefront()
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      if (url.href === admin) {
        const found = adminAnswer(JSON.parse(String(init?.body)).query)
        if (found) {
          return found
        }
      }
      if ((url.host === shop && !url.pathname.startsWith("/admin/")) || url.origin === origin) {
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

describe("checking a store", () => {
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
  it("leaves it out of the issues and counts until staff stop ignoring it", async () => {
    await firstCheck()
    const [issue] = (await view()).issues

    const ignored = await adminCall(env, "/structured-data/ignores", {
      method: "POST",
      body: { rule: issue?.rule, key: issue?.key, pageIds: null, ignoredBy: "Sam Lee" }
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
  })
})

describe("a store that asks the check to slow down", () => {
  /** Runs the next message on the checks' queue, as Cloudflare would once its delay passes. */
  async function runNextCheck() {
    const message = env.CHECKS.messages.shift()
    if (message) {
      await worker.queue({ messages: [{ body: message, ack: () => undefined, retry: () => undefined }] }, env)
    }
  }

  it("waits as long as Shopify asks, then checks the store", async () => {
    store.state.busy.set("/", 1)

    await firstCheck()

    expect(env.CHECKS.delays).toContain(60)
    expect((await view()).latest).toMatchObject({ status: "finished", planned: 4, done: 4, unreachable: 0 })
  })

  it("reads a page Shopify was too busy to send on the next try", async () => {
    store.state.busy.set("/products/mask", 1)

    await firstCheck()

    expect((await view()).latest).toMatchObject({ status: "finished", planned: 4, done: 4, unreachable: 0 })
    expect(store.state.visits.filter((path) => path === "/products/mask")).toHaveLength(1)
  })

  it("keeps the pages it knows when a sitemap is busy", async () => {
    await firstCheck()
    store.state.busy.set("/sitemap_products_1.xml?from=1&to=99", 1)
    vi.setSystemTime(Date.now() + 60_000)

    expect((await checkNow()).status).toBe(200)
    await runChecks()

    expect(await view()).toMatchObject({ pageCount: 4, latest: { status: "finished", done: 4 } })
  })

  it("ends as failed when the store stays busy past the two hours a check gets", async () => {
    store.state.busy.set("/", Number.POSITIVE_INFINITY)
    await summary()
    await runNextCheck()
    expect(await summary()).toMatchObject({ running: true })

    vi.setSystemTime(Date.now() + 3 * 60 * 60 * 1000)
    await runNextCheck()

    expect((await view()).latest).toMatchObject({ status: "failed" })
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

  it("starts at 6 AM in the shop's time zone, once a day, for shops that have looked", async () => {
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
})

describe("publishing a theme", () => {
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
  it("email the store when a check finds new errors, from its own domain, at most once a day", async () => {
    await verifiedDomain()
    await firstCheck()

    expect(world.state.sent).toHaveLength(1)
    expect(world.state.sent[0]).toMatchObject({
      to: ["owner@fencing.test"],
      subject: "A new structured data error on Fencing Test"
    })
    expect(world.state.sent[0]?.from).toContain("@fencing.test")

    store.state.pages.set("/pages/about", html("About us", jsonLd({ "@type": "Product" })))
    vi.setSystemTime(Date.now() + 60_000)
    await checkNow()
    await runChecks()
    expect(world.state.sent).toHaveLength(1)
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

  it("names the theme file that wrote a script, reading the theme's files again only for changed scripts", async () => {
    await firstCheck()
    const [issue] = (await view()).issues
    expect(issue?.files).toEqual(["sections/main-product.liquid"])
    const code = await (await adminCall(env, `/structured-data/code?finding=${issue?.pages[0]?.findingId}`)).json()
    expect(code.scripts[0].file).toBe("sections/main-product.liquid")
    expect(shopify.themeReads).toBe(1)

    vi.setSystemTime(Date.now() + 60_000)
    await checkNow()
    await runChecks()
    expect(shopify.themeReads).toBe(1)

    store.state.pages.set("/products/sword", html("Club sword", product("Club sword", "0.00")))
    vi.setSystemTime(Date.now() + 60_000)
    await checkNow()
    await runChecks()
    expect(shopify.themeReads).toBe(2)
    expect((await view()).issues.map(({ files }) => files)).toEqual([["sections/main-product.liquid"]])
  })
})

describe("erasing a shop", () => {
  it("drops its pages and checks", async () => {
    await firstCheck()

    await eventCall(env, "shop/redact", { shop_domain: shop })

    expect(await database(env).select().from(structuredDataPages).all()).toEqual([])
    expect(await database(env).select().from(structuredDataChecks).all()).toEqual([])
  })
})
