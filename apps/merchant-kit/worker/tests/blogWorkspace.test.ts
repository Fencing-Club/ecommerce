import { afterEach, expect, it, vi } from "vitest"
import { productContextPrompts } from "../../scripts/blogWriterProductContext"
import type { Evidence } from "../../shared/blogWriter"
import {
  articleChecks,
  coreArticleChecks,
  instants,
  postFormats,
  type WorkspaceResponse
} from "../../shared/blogWriter"
import { consumeArchive, type ArchiveQueue } from "../src/blogWriter/archive"
import { archiveMatches } from "../src/blogWriter/archiveStore"
import { processModel, type Instruction } from "../src/blogWriter/assistant"
import {
  applyAutomaticLinks,
  eligibleLinks,
  improvesLinks,
  placeLinks,
  retainedLinks
} from "../src/blogWriter/autoLinks"
import { clean } from "../src/blogWriter/content"
import { coverageFor } from "../src/blogWriter/coverage"
import { discover, prepareOpportunities } from "../src/blogWriter/discovery"
import { discoveryHistory, rotation, unusedMaterial } from "../src/blogWriter/discoveryHistory"
import { comparePassage, draftWorkflow, editorialInput } from "../src/blogWriter/editorial"
import { extractArticle, selectedBlocks } from "../src/blogWriter/extraction"
import { editorialFormat } from "../src/blogWriter/formats"
import { gradingCharges } from "../src/blogWriter/generation"
import { releaseGradingSlot, reserveGradingSlot } from "../src/blogWriter/gradingSlots"
import { contextPassages, expandEvidence, inspiration, selectLibrary } from "../src/blogWriter/inspiration"
import { consumeBlog, dispatchBlog } from "../src/blogWriter/jobs"
import { linkOptions, optionsFor, publicOptions, reviewLinks, suggestLinks } from "../src/blogWriter/links"
import {
  discoveryInput,
  marketSearches,
  refreshMarket,
  dispatchMarkets,
  queueOpportunities
} from "../src/blogWriter/marketResearch"
import { planningSignals } from "../src/blogWriter/opportunities"
import { checkCandidate } from "../src/blogWriter/pipeline"
import {
  approvedEdits,
  auditCandidates,
  editedBody,
  productEdits,
  proposeContext,
  verifyContext
} from "../src/blogWriter/productContext"
import { productSections, sectionProducts } from "../src/blogWriter/productDiscovery"
import { locations, permittedPath, parsePolicy } from "../src/blogWriter/publication"
import { blogRoute } from "../src/blogWriter/route"
import {
  commit,
  enqueue,
  eraseBlog,
  initialSpace,
  nextBillingCheck,
  pauseBlog,
  put,
  read,
  workspace,
  type ContentBucket
} from "../src/blogWriter/storage"
import { storeBatch } from "../src/blogWriter/storeExport"
import { freezeStrategy } from "../src/blogWriter/strategy"
import { articleTimings } from "../src/blogWriter/timing"
import { searchFeedback, updateCandidate, updatePriority, updateResult } from "../src/blogWriter/updateIdeas"
import { adminQuery, type Env } from "../src/shopify"
import { idToken, shop, otherShop, testEnv } from "./fakes"

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
function sampleRuns(prefix: "0" | "f") {
  const uuid = crypto.randomUUID.bind(crypto)
  vi.spyOn(crypto, "randomUUID").mockImplementation(() => {
    const id = uuid()
    return `${prefix}${id.slice(1, 8)}-${id.slice(9, 13)}-4000-8000-${id.slice(-12)}`
  })
}
const draft = {
  title: "How much coffee?",
  body: "<p>Make a pour-over.</p>",
  author: "Quinn",
  handle: "pour-over",
  blog: "gid://shopify/Blog/1",
  note: "Private note",
  excerpt: "",
  tags: "",
  references: [],
  pins: []
}
const url = "https://journal.example/feed"
const feed =
  "<rss><channel><item><title>Brewing</title><description>Use a scale.</description><link>https://journal.example/scale</link></item></channel></rss>"
const online = {
  access_token: "online",
  associated_user_scope: "write_online_store_pages,read_products",
  associated_user: { account_owner: true }
}
async function setup(scopes = online.associated_user_scope) {
  const objects = new Map<string, string>()
  const bucket: ContentBucket = {
    async put(key, value, options) {
      const match = options?.onlyIf
      if (match && ("etagMatches" in match ? objects.get(key) !== match.etagMatches : objects.has(key))) {
        return null
      }
      objects.set(key, value)
      return { size: new TextEncoder().encode(value).length, etag: value }
    },
    async get(key) {
      const value = objects.get(key)
      return value ? { etag: value, json: async () => JSON.parse(value) } : null
    },
    async delete(keys) {
      for (const key of [keys].flat()) {
        objects.delete(key)
      }
    },
    async list({ prefix }) {
      return {
        objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, uploaded: new Date() })),
        truncated: false
      }
    }
  }
  const messages: { installation: string; job: string }[] = []
  const env: Env = {
    ...(await testEnv([shop, otherShop])),
    BLOG_CONTENT: bucket,
    BLOG_JOBS: {
      send: async (msg) => {
        messages.push(msg)
      }
    },
    BLOG_EVALUATIONS: "on",
    BLOG_SHOPS: [shop, otherShop].join(","),
    BLOG_FEEDS: url,
    BLOG_WRITES: "publish",
    OPENROUTER_API_KEY: "router",
    LANGFUSE_SECRET_KEY: "secret",
    LANGFUSE_PUBLIC_KEY: "public"
  }
  const external = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async (_url: string, _init: RequestInit): Promise<Response> => Response.json({}, { status: 502 })
  )
  vi.stubGlobal("fetch", async (address: string, init: RequestInit) => {
    if (address.endsWith("/admin/oauth/access_token")) {
      return Response.json({ ...online, associated_user_scope: scopes })
    }
    if (String(init.body).includes("WriterZone")) {
      return Response.json({ data: { shop: { ianaTimezone: "UTC" } } })
    }
    if (address === "https://openrouter.ai/api/v1/models/openai/gpt-6.3-astra/endpoints") {
      return Response.json({
        data: { endpoints: [{ supported_parameters: ["response_format", "structured_outputs"] }] }
      })
    }
    return external(address, init)
  })
  const call = async (action?: Record<string, unknown>, status = 200, domain = shop) => {
    const row = await workspace(env, domain)
    const res = await blogRoute(
      new Request(
        "https://example.test/api/blog-writer",
        action
          ? {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ version: row?.version, ...action })
            }
          : {}
      ),
      env,
      { shop: domain, idToken: idToken(domain) }
    )
    const result: WorkspaceResponse = await res.json()
    expect(res.status).toBe(status)
    return result
  }
  const first = await call()
  const settings = { ...first.workspace.settings, sync: true }
  async function tick() {
    await dispatchBlog(env, Date.now())
    const msg = messages.shift()
    expect(msg).toBeDefined()
    if (msg) {
      await consumeBlog(env, msg)
    }
    return msg
  }
  async function syncShopify(product: unknown, article?: unknown) {
    external.mockImplementation(async (_url, init) => {
      const body = String(init.body)
      const items: unknown[] = []
      if (body.includes("items:products(")) {
        items.push(product)
      }
      if (body.includes("items:articles(") && article) {
        items.push(article)
      }
      return Response.json({
        data: {
          shop: { primaryDomain: { url: "https://shop.test" } },
          items: { nodes: items, pageInfo: { hasNextPage: false } }
        }
      })
    })
    await call({ action: "syncStore" })
    for (let i = 0; i < 3; i++) {
      await tick()
    }
    expect((await call()).workspace.sources.map((s) => s.count)).toEqual([1, 0, article ? 1 : 0])
    external.mockImplementation(async () => Response.json({}, { status: 502 }))
  }
  return { env, external, objects, call, tick, settings, syncShopify, messages }
}
it("uses only signed, installation-specific research excerpts for ideas and drafts", async () => {
  const { env, call, external } = await setup()
  const request = { action: "research", queries: ["Compare brew ratios", "Weighing the water"] }
  await call(request, 403)
  env.FIRECRAWL_API_KEY = "test-only"
  expect((await call()).workspace.features.research).toBe(true)
  await call({ ...request, queries: ["first", "second", "third"] }, 409)
  const page = {
    title: "Brew ratios",
    url: "https://coffee.example/ratios?utm_source=shop#intro",
    markdown:
      "- [Unrelated navigation with a long label and a second line\nclick here](https://unrelated.example)\nWeigh the water and ground coffee for each brew. Change only one amount at a time so you can compare the results."
  }
  external
    .mockResolvedValueOnce(
      Response.json({
        success: true,
        data: {
          web: [
            { ...page, url: "javascript:alert(1)" },
            { ...page, metadata: { robots: "noindex" } },
            { ...page, markdown: "" },
            page
          ]
        }
      })
    )
    .mockResolvedValueOnce(
      Response.json({ success: true, data: { web: [page, { ...page, url: "https://another.example/use" }] } })
    )
  const { results } = await call(request)
  expect(results?.map((x) => x.url)).toEqual(["https://coffee.example/ratios", "https://another.example/use"])
  expect(results?.[0]?.excerpt).toMatch(/^Weigh the water/u)
  expect(external).toHaveBeenCalledTimes(2)
  for (const [endpoint, options] of external.mock.calls) {
    expect(endpoint).toBe("https://api.firecrawl.dev/v2/search")
    expect(options.body).not.toContain(shop)
    expect(JSON.parse(String(options.body))).toMatchObject({
      limit: 4,
      safe: true,
      scrapeOptions: { onlyMainContent: true }
    })
  }
  const save = { action: "save", doc: { ...draft, pins: results } }
  const saved = await call(save)
  expect((await call({ action: "open", id: saved.articleId, revision: saved.revisionId })).document?.pins).toEqual(
    results
  )
  const idea = { title: "Weighing water", brief: "", question: "", outline: "", pins: results, status: "approved" }
  expect((await call({ action: "idea", idea })).workspace.ideas[0].pins).toEqual(results)
  await call({ action: "idea", idea: { ...idea, title: "Other", pins: [{ ...results?.[0], excerpt: "forged" }] } }, 409)
  await call(undefined, 200, otherShop)
  await call(save, 409, otherShop)
  expect(external).toHaveBeenCalledTimes(2)
})
it("retains distinct pages from one publisher across questions without repeating pages or filling a question with one site", async () => {
  const { call, env, external } = await setup()
  env.FIRECRAWL_API_KEY = "test"
  const page = (name: string) => ({
    title: name,
    url: "https://museum.example/" + name,
    markdown:
      "The museum is open every week from Tuesday to Sunday. The main entrance is on the west side of the courtyard."
  })
  external
    .mockResolvedValueOnce(Response.json({ success: true, data: { web: [page("hours"), page("summer-hours")] } }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { web: [page("hours#now"), page("access")] } }))
  const { results } = await call({
    action: "research",
    queries: ["When is the museum open?", "Which doors are accessible?"]
  })
  expect(results?.map((r) => r.title)).toEqual(["hours", "access"])
})
it("retains short rows with their dates and column labels and signs the entire excerpt", async () => {
  const { call, env, external } = await setup()
  env.FIRECRAWL_API_KEY = "test"
  const web = [
    {
      title: "Studio admission",
      url: "https://museum.example/fees",
      markdown: [
        "## Until June",
        "| Pass | Price |",
        "| --- | ---: |",
        "| Family | $15 |",
        "| Teacher | $8 |",
        "## Starting July",
        "Weekends only",
        "| Pass | Price |",
        "| --- | ---: |",
        "| Family | $20 |",
        "| Teacher | $9 |"
      ].join("\n")
    },
    {
      title: "Unrelated table",
      url: "https://town.example/hours",
      markdown: "| Day | Time |\n| --- | --- |\n|Monday|9 am|"
    }
  ]
  external.mockResolvedValueOnce(Response.json({ success: true, data: { web } }))
  const { results } = await call({ action: "research", queries: ["How much does a family pass cost?"] })
  expect(results).toHaveLength(1)
  const pin = results?.[0]
  expect(pin?.excerpt).toBe(
    "Until June\n| Pass | Price |\n| Family | $15 |\n\nStarting July\nWeekends only\n| Pass | Price |\n| Family | $20 |"
  )
  await call({ action: "save", doc: { ...draft, pins: [pin] } })
  await call(
    { action: "save", doc: { ...draft, pins: [{ ...pin, excerpt: pin?.excerpt.replace("$20", "$10") }] } },
    409
  )
})
it("keeps intermediate tiers and marks gaps without crowding out later price periods", async () => {
  const { call, env, external } = await setup()
  env.FIRECRAWL_API_KEY = "test"
  const table = (caption: string, rows: string[]) =>
    [caption, "| Plan | Price |", "| --- | --- |", "| Starter | $5 |", ...rows, "| Premium | $25 |"].join("\n")
  const markdown = [
    table("Spring", ["| Standard | $15 |"]),
    table("Summer", ["| Basic | $8 |", "| Plus | $12 |", "| Pro | $20 |"]),
    table("Fall", [`| ${"Extra ".repeat(275)} | $18 |`]),
    table("Winter", ["| Standard | $16 |"])
  ].join("\n")
  const web = [{ title: "Plan prices", url: "https://shop.example/prices", markdown }]
  external.mockResolvedValueOnce(Response.json({ success: true, data: { web } }))
  const { results } = await call({ action: "research", queries: ["Compare Starter and Premium"] })
  const excerpt = results?.[0]?.excerpt
  expect(excerpt).toBe(
    [
      "Spring\n| Plan | Price |\n| Starter | $5 |\n| Standard | $15 |\n| Premium | $25 |",
      "Summer\n| Plan | Price |\n| Starter | $5 |\n[rows omitted]\n| Premium | $25 |",
      "Fall\n| Plan | Price |\n| Starter | $5 |\n[rows omitted]\n| Premium | $25 |",
      "Winter\n| Plan | Price |\n| Starter | $5 |\n| Standard | $16 |\n| Premium | $25 |"
    ].join("\n\n")
  )
})
it("reserves search calls before billing, reports partial failures and enforces a daily store limit", async () => {
  const { env, external, call } = await setup()
  env.FIRECRAWL_API_KEY = "test-only"
  const request = { action: "research", queries: ["First", "Second"] }
  external
    .mockRejectedValueOnce(new Error("timeout"))
    .mockResolvedValueOnce(Response.json({ success: true, data: { web: [] } }))
  expect((await call(request)).researchWarning).toBe("partial")
  for (let i = 0; i < 4; i++) {
    expect((await call(request)).researchWarning).toBe("failed")
  }
  await call(request, 409)
  expect(external).toHaveBeenCalledTimes(10)
})
it("isolates tenants, rejects stale saves and restores as a fresh revision", async () => {
  const { call, objects, env } = await setup()
  const result = await call({ action: "save", doc: draft })
  const { articleId: id, revisionId: revision } = result
  await call({ action: "open", id, revision }, 409, otherShop)
  await call({ action: "save", id, base: "stale", doc: draft }, 409)
  const next = await call({ action: "save", id, base: revision, doc: { ...draft, title: "Revised" } })
  await call({ action: "save", id, base: revision, version: result.workspace.version, doc: draft }, 409)
  const restored = await call({ action: "restore", id, base: next.revisionId, revision })
  expect(restored.document?.title).toBe(draft.title)
  expect(restored.workspace.articles[0].history).toHaveLength(3)
  expect(objects.size).toBe(3)
  await pauseBlog(env, shop)
  await call(undefined, 409)
  await eraseBlog(env, shop)
  expect(objects.size).toBe(0)
  expect(await workspace(env, otherShop)).toBeDefined()
})
it("queues ready work immediately and ignores an already consumed message", async () => {
  const { call, env, messages } = await setup()
  if (!env.BLOG_JOBS) {
    throw new Error("Missing queue")
  }
  env.BLOG_JOBS.sendBatch = async (batch) => {
    messages.push(...batch.map((message) => message.body))
  }
  await call({ action: "probe" })
  await call({ action: "probe" })
  await dispatchBlog(env, Date.now())
  expect(messages).toHaveLength(1)
  await consumeBlog(env, messages[0])
  expect(messages).toHaveLength(2)
  await consumeBlog(env, messages[0])
  await consumeBlog(env, messages[1])
  expect(messages).toHaveLength(2)
  expect((await call()).workspace.jobs.map((j) => j.state)).toEqual(["done", "done"])
})
it("bounds simultaneous Langfuse submissions across stores and isolates link capacity", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  const { env } = await setup()
  const bucket = env.BLOG_CONTENT
  if (!bucket) {
    throw new Error("Missing bucket")
  }
  function check(span: string, scope: "article" | "link") {
    const job = enqueue(initialSpace(span + ".myshopify.com", "UTC").manifest, "scores", "", "Private title", "owner")
    job.attempts++
    job.span = span
    job.scope = scope
    return job
  }
  const panels = ["a1", "a2", "a3"].map((id) => check(id, "article"))
  const reserve = (job: (typeof panels)[number]) => reserveGradingSlot(bucket, job)
  expect((await Promise.all(panels.map(reserve))).filter(Boolean)).toHaveLength(2)
  const queued = panels.find((job) => !job.gradingSlot)
  const running = panels.find((job) => job.gradingSlot)
  if (!queued || !running) {
    throw new Error("Expected both running and pending checks")
  }
  expect(queued.attempts).toBe(0)
  expect(queued.due).toBeGreaterThan(Date.now())
  expect(await reserve(running)).toBe(true)
  const singles = ["b1", "b2", "b3", "b4", "b5"].map((id) => check(id, "link"))
  expect((await Promise.all(singles.map(reserve))).filter(Boolean)).toHaveLength(4)
  await releaseGradingSlot(bucket, running)
  expect(await reserve(queued)).toBe(true)
  const stale = { ...queued }
  vi.setSystemTime(Date.now() + 301000)
  expect(await reserve(check("a4", "article"))).toBe(true)
  expect(await reserve(check("a5", "article"))).toBe(true)
  await releaseGradingSlot(bucket, stale)
  expect(await reserve(check("a6", "article"))).toBe(false)
})
it("wakes a pending grade without taking a lease or resubmitting a paid evaluation", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  sampleRuns("0")
  const { env, call, settings, external, messages } = await setup()
  if (!env.BLOG_JOBS) {
    throw new Error("Missing queue")
  }
  env.BLOG_JOBS.sendBatch = async (batch) => {
    messages.push(...batch.map((m) => m.body))
  }
  const send = vi.spyOn(env.BLOG_JOBS, "send")
  await call({ action: "settings", settings: { ...settings, automation: true } })
  await call({ action: "save", doc: draft })
  external.mockImplementation(async (address) => {
    if (address.includes("/otel/")) {
      return Response.json({})
    }
    if (address.includes("/v2/observations")) {
      return Response.json({ data: [], meta: {} })
    }
    const query = new URL(address).searchParams
    return Response.json({
      meta: {},
      data: ["bw-grounding", "bw-reader-value", "bw-writing", "bw-promise", "bw-structure", "bw-contribution"].map(
        (name) => ({
          name,
          value: 9,
          source: "EVAL",
          comment: "Strong opening.",
          subject: { traceId: query.get("traceId"), id: query.get("observationId") }
        })
      )
    })
  })
  await dispatchBlog(env, Date.now())
  await consumeBlog(env, messages[0])
  const wake = messages[1]
  expect(send).toHaveBeenLastCalledWith(wake, { delaySeconds: 20 })
  await consumeBlog(env, wake)
  expect((await workspace(env, shop))?.manifest.jobs[0]).toMatchObject({ state: "waiting", observed: true })
  vi.setSystemTime(Date.now() + 21000)
  await consumeBlog(env, wake)
  await consumeBlog(env, wake)
  expect((await workspace(env, shop))?.manifest.jobs[0].state).toBe("done")
  expect(external.mock.calls.filter(([url]) => url.includes("/otel/"))).toHaveLength(1)
})
it("dispatches all due store imports together from the scheduler", async () => {
  const { env, call } = await setup()
  if (!env.BLOG_JOBS) {
    throw new Error("Missing queue")
  }
  await call({ action: "syncStore" })
  const batch = vi.fn<NonNullable<typeof env.BLOG_JOBS.sendBatch>>().mockResolvedValue(undefined)
  env.BLOG_JOBS.sendBatch = batch
  const single = vi.spyOn(env.BLOG_JOBS, "send")
  await dispatchBlog(env, Date.now())
  expect(batch).toHaveBeenCalledTimes(1)
  const sent = batch.mock.calls[0][0].map(({ body }) => body.job)
  const jobs = (await call()).workspace.jobs.filter((job) => job.kind === "refresh")
  expect(sent).toHaveLength(3)
  expect(sent.toSorted()).toEqual(jobs.map((job) => job.id).toSorted())
  expect(single).not.toHaveBeenCalled()
})
it("does not grant private workspace access on a scope-only token", async () => {
  const { call } = await setup()
  vi.stubGlobal("fetch", async () => Response.json({ access_token: "staff", associated_user_scope: "read_products" }))
  expect(await call(undefined, 403)).toEqual({ error: "denied" })
})
it("queues every due publication once, skips a paused source and catches it up on resume", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  const { call, env, tick, external, settings } = await setup()
  await call({ action: "settings", settings })
  external.mockImplementation(async () => new Response(feed))
  const first = (await call({ action: "connect", kind: "feed", url, rights: true, limit: 5 })).workspace.sources[0]
  expect(first.cadence).toBe("weekly")
  await tick()
  const row = await workspace(env, shop)
  if (!row || !env.BLOG_CONTENT) {
    throw new Error("Missing workspace")
  }
  const source = row.manifest.sources[0]
  for (let i = 1; i < 41; i++) {
    row.manifest.sources.push({ ...source, url: url + i, id: "source" + i })
  }
  await commit({ env, row, bucket: env.BLOG_CONTENT })
  await call({ action: "pause", id: first.id })
  vi.setSystemTime(Date.now() + 7 * 86400000)
  await dispatchBlog(env, Date.now())
  await dispatchBlog(env, Date.now())
  const targets = async () =>
    (await workspace(env, shop))?.manifest.jobs
      .filter((j) => j.kind === "refresh" && j.state !== "done")
      .map((j) => j.target) ?? []
  const pending = await targets()
  expect(pending).toHaveLength(40)
  expect(new Set(pending).size).toBe(40)
  expect(pending).not.toContain(first.id)
  await call({ action: "pause", id: first.id })
  await dispatchBlog(env, Date.now())
  expect(await targets()).toHaveLength(41)
  expect(await targets()).toContain(first.id)
})

it("keeps a successful feed on failure, rejects unlisted URLs and withdraws disconnected excerpts", async () => {
  const { call, tick, external, settings, env } = await setup()
  await call({ action: "settings", settings })
  const params = { kind: "feed", url, limit: 5, rights: true, exclude: "", cadence: "daily" }
  await call({ action: "connect", ...params, url: "https://other.example/feed" }, 409)
  expect(external).not.toHaveBeenCalled()
  external.mockImplementation(async () => new Response(feed))
  const source = (await call({ action: "connect", ...params })).workspace.sources[0]
  const msg = await tick()
  if (msg) {
    await consumeBlog(env, msg)
  }
  expect(external).toHaveBeenCalledTimes(2)
  const found = await call({ action: "search", term: "scale" })
  expect(found.results?.[0].title).toBe("Brewing")
  const saved = found.workspace.sources[0]
  expect(saved.bytes).toBeGreaterThan(15)
  external.mockImplementation(async () => new Response("bad feed"))
  await call({ action: "refresh", id: source.id })
  await tick()
  expect((await call()).workspace.sources[0].completed).toBe(saved.completed)
  await call({ action: "disconnect", id: source.id })
  expect((await call({ action: "search", term: "scale" })).results).toEqual([])
  await call({ action: "save", doc: { ...draft, pins: found.results } }, 409)
})
it("does not retire unseen products or expose incomplete scans", async () => {
  const { call, external, tick, settings } = await setup()
  await call({ action: "settings", settings })
  const data = (next: boolean) =>
    Response.json({
      data: {
        shop: { primaryDomain: { url: "https://shop.test" } },
        items: {
          nodes: [
            {
              id: "gid://shopify/Product/10",
              title: "Scale",
              onlineStoreUrl: "https://shop.test/scale",
              body: "A scale."
            }
          ],
          pageInfo: { hasNextPage: next, endCursor: next ? "page-2" : null }
        }
      }
    })
  let batches = 0
  external.mockImplementation(async (_url, init) => {
    if (String(init.body).includes("WriterLookahead")) {
      return Response.json({ data: { items: { pageInfo: { hasNextPage: false } } } })
    }
    if (String(init.body).includes("items:products(")) {
      return data(++batches === 1)
    }
    return Response.json({
      data: {
        shop: { primaryDomain: { url: "https://shop.test" } },
        items: { nodes: [], pageInfo: { hasNextPage: false } }
      }
    })
  })
  await call({ action: "syncStore" })
  for (let i = 0; i < 4; i++) {
    await tick()
    expect((await call({ action: "search", term: "scale" })).results).toHaveLength(batches === 2 ? 1 : 0)
  }
  expect(batches).toBe(2)
  expect((await call({ action: "search", term: "scale" })).results).toHaveLength(1)
})
it("keeps a scheduled manual task manual after enabling AI and handles both clock changes", async () => {
  expect(instants("2026-03-08T02:30", "America/Los_Angeles")).toHaveLength(0)
  expect(instants("2026-11-01T01:30", "America/Los_Angeles")).toHaveLength(2)
  const { call, tick, settings, external } = await setup()
  const idea = { title: "Measuring a cup", brief: "", outline: "", status: "approved", question: "" }
  const id = (await call({ action: "idea", idea })).workspace.ideas[0].id
  await call({ action: "plan", items: [{ id, kind: "manual" }] })
  await call({ action: "settings", settings: { ...settings, automation: true } })
  await tick()
  expect(external).not.toHaveBeenCalled()
  expect((await call()).workspace.jobs[0]).toMatchObject({ kind: "manual", state: "done" })
})
it("screens the full history and siblings, keeps new angles and caches only this store's material", async () => {
  const { call, env } = await setup()
  await call({ action: "save", doc: draft })
  const row = await workspace(env, shop)
  if (!row || !env.BLOG_CONTENT) {
    throw new Error("Missing workspace")
  }
  const ctx = { row, env, bucket: env.BLOG_CONTENT }
  const m = row.manifest
  const idea = (title: string, question = "") => ({
    id: title,
    title,
    question,
    brief: "",
    outline: "",
    pins: [],
    status: "archived" as const
  })
  m.ideas = Array.from({ length: 85 }, (_, n) => idea("Previous topic " + n))
  m.ideas.push(idea("Storing whole beans", "How can I keep coffee fresh at home?"))
  const published = Array.from({ length: 55 }, (_, n) => ({
    title: "Story " + n,
    text: "Body " + n,
    version: String(n)
  }))
  published.push({ title: "Choosing a grinder", text: "Which grinder is right for home use?", version: "last" })
  const index = (await put(ctx, published)).key
  const source = {
    id: "store",
    kind: "articles" as const,
    unavailable: false,
    index,
    url: "",
    cadence: "weekly" as const,
    paused: false,
    limit: 1000,
    exclude: "",
    count: published.length,
    bytes: 1,
    skipped: 0
  }
  m.sources.push(
    source,
    { ...source, kind: "feed", id: "feed", index: "never-read" },
    { ...source, id: "revoked", unavailable: true, index: "never-read" }
  )
  const calls: string[] = []
  env.BLOG_AI = {
    run: async (_, { text }) => {
      calls.push(...text)
      const data = text.map((t) => {
        const values = Array<number>(1024).fill(0)
        const match = t === "Choosing a grinder" || t === "How to pick a grinder"
        const follow = t === "Cleaning a grinder"
        values[0] = match ? 1 : Number(follow) * 0.8
        if (!match) {
          values[calls.indexOf(t) + 1] = follow ? 0.6 : 1
        }
        return values
      })
      return { data }
    }
  }
  const job = enqueue(m, "ideas", "request", "How to pick a grinder", "owner")
  const coverage = await coverageFor(ctx, job)
  expect(job.sources).toEqual(["store"])
  expect(coverage.nearby[0]).toEqual(expect.objectContaining({ title: "Choosing a grinder", kind: "published" }))
  expect(coverage.nearby).toHaveLength(16)
  expect(coverage.nearby.map((entry) => entry.title)).not.toContain(draft.title)
  expect(calls).not.toContain(draft.title)
  expect(calls).not.toContain(draft.note)
  const result = await coverage.screen([
    idea("HOW MUCH coffee!"),
    idea("Previous topic 84"),
    idea("Story 54"),
    idea("Freshness", "How can I keep coffee fresh at home?"),
    idea("How to pick a grinder"),
    idea("Cleaning a grinder"),
    idea("Cleaning A GRINDER!"),
    idea("Story 2027")
  ])
  expect(result.compared).toBe(143)
  expect(result.accepted.map((i) => i.title)).toEqual(["Cleaning a grinder", "Story 2027"])
  expect(result.accepted[0].overlap).toContain("Choosing a grinder")
  expect(result.decisions.map((d) => d.kind)).toEqual([
    "draft",
    "idea",
    "published",
    "idea",
    "published",
    "published",
    "batch",
    undefined
  ])
  calls.length = 0
  await coverageFor(ctx, job)
  expect(calls).toEqual([job.title])
  const discovery = enqueue(m, "ideas", "new", "", "owner")
  discovery.inspiration = [{ title: "Grinder upkeep", url: "https://example.org/maintenance" }]
  const history = await discoveryHistory(ctx, discovery)
  history.recent.push({ title: "A held pitch", question: "What can a reader do?" })
  const { nearby } = await coverageFor(ctx, discovery, history)
  expect(nearby.filter((item) => item.kind === "idea")).toHaveLength(8)
  expect(nearby.filter((item) => item.kind === "published")).toHaveLength(8)
  expect(nearby[0].title).toBe("A held pitch")
  expect(nearby[8].title).toBe("Choosing a grinder")
  expect(nearby.some((item) => item.status === "archived")).toBe(true)
  source.unavailable = true
  const next = await coverageFor(ctx, job)
  expect((await next.screen([idea("Choosing a grinder")])).accepted).toHaveLength(1)
})
it("filters repeated ideas on the queue, preserves decisions and checks again before scheduled writing", async () => {
  const { call, tick, external, settings } = await setup()
  const idea = { title: "Which beans?", question: "", brief: "", outline: "", status: "deferred" }
  await call({ action: "idea", idea })
  await call({ action: "idea", idea: { ...idea, title: "WHICH beans!" } }, 409)
  await call({ action: "settings", settings: { ...settings, automation: true } })
  const suggestions = ["Which beans!", "Making coffee", "Making Coffee?"]
  external.mockImplementation(async (url) => {
    if (url.includes("/v2/prompts/")) {
      return Response.json({
        name: "blog-writer/topic-ideas",
        version: 9,
        prompt: [{ role: "user", content: "{{coverage}} {{brief}} {{count}} {{sources}}" }],
        config: {
          temperature: 0,
          max_tokens: 1500,
          contract: "merchant-kit.write.1",
          responseSchema: {
            type: "object",
            properties: {
              ideas: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    question: { type: "string" },
                    angle: { type: "string" },
                    readerBenefit: { type: "string" },
                    sourceIds: { type: "array", items: { type: "string" } },
                    overlap: { type: "string" }
                  }
                }
              }
            }
          }
        }
      })
    }
    if (url.includes("openrouter.ai")) {
      const ideas = suggestions.map((title) => ({
        title,
        question: title,
        angle: "",
        readerBenefit: "",
        sourceIds: [],
        overlap: ""
      }))
      return Response.json({
        model: "astra",
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ ideas }) } }]
      })
    }
    return Response.json({})
  })
  const request = { ...idea, action: "ideas", count: 3, pins: [] }
  await call(request)
  await tick()
  const { workspace: first } = await call()
  expect(first.jobs[0]).toMatchObject({ state: "done", reason: "someCovered" })
  expect(first.ideas.map((i) => i.title)).toEqual(["Making coffee", idea.title])
  const replay = await call({ action: "replay", id: first.jobs[0].id })
  expect(replay.replay).toMatchObject({ snapshots: expect.arrayContaining([expect.objectContaining({ compared: 1 })]) })
  await call(request)
  await tick()
  expect((await call()).workspace.jobs[0]).toMatchObject({ state: "done", reason: "allCovered" })
  const approved = { ...first.ideas[0], status: "approved" }
  await call({ action: "idea", idea: approved })
  await call({ action: "plan", items: [{ kind: "draft", id: approved.id }] })
  await call({ action: "save", doc: { ...draft, title: "Making coffee!" } })
  external.mockClear()
  await tick()
  expect((await call()).workspace.jobs).toContainEqual(
    expect.objectContaining({ kind: "draft", state: "blocked", reason: "covered" })
  )
  expect(external).not.toHaveBeenCalled()
})
function responseShape(value: unknown): unknown {
  if (Array.isArray(value)) {
    return { type: "array", items: responseShape(value[0]) }
  }
  if (value && typeof value === "object") {
    return {
      type: "object",
      properties: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, responseShape(item)]))
    }
  }
  return { type: "string" }
}
function plannedOutputs(output: Record<string, unknown>): Record<string, unknown> {
  return {
    "blog-writer/planning/angles": {
      angles: [{ title: "Measuring water" }, { title: "Coffee by weight" }, { title: "Check the grind" }]
    },
    "blog-writer/planning/pitch": {
      decision: "article",
      choice: "A2",
      focus: "What changes on the second brew?",
      promise: "Repeat a good result.",
      reason: "The reader can isolate a variable.",
      depth: "A developed guide."
    },
    "blog-writer/planning/synthesis": { insights: [], gaps: [], followUp: "" },
    "blog-writer/outline": { sections: [{ heading: "Weigh both", purpose: "Use a scale", sourceIds: [] }], gaps: [] },
    "blog-writer/planning/review": { decision: "accept", feedback: "The example delivers." },
    "blog-writer/draft": output,
    "blog-writer/review/answer": {
      verdict: "complete",
      evidence: "independent",
      score: "8",
      reason: "The method is clear.",
      repair: "",
      quote: "Use a scale.",
      sourceIds: []
    },
    "blog-writer/review/claims": { findings: [] },
    "blog-writer/review/writing": { findings: [] },
    "blog-writer/planning/reader": {
      decision: "revise",
      summary: "Show an example.",
      changes: ["Add specific quantities."]
    },
    "blog-writer/polish": output
  }
}
function testPrompt(name: string, fields: unknown) {
  const variables: Record<string, string> = {
    "topic-ideas": "brief sources coverage count",
    "planning/library": "brief articles",
    "planning/discover": "articles coverage",
    "planning/candidates": "brief sources coverage count",
    "planning/assess": "locale ideas sources",
    "planning/angles": "brief idea suppliedOutline sources",
    "planning/pitch": "brief suppliedOutline angles sources",
    "research/questions": "brief",
    "research/select": "brief questions candidates",
    "planning/synthesis": "brief sources questions",
    outline: "brief idea sources",
    "planning/review": "brief outline sources evidence previousReview",
    draft: "brief sources outline idea",
    "planning/reader": "brief article outline sources critiques",
    polish: "brief sources outline critiques article",
    "review/answer": "brief article sources",
    "review/claims": "brief article sources",
    "review/writing": "brief article sources",
    "review/comparison": "brief article sources",
    "review/links": "brief article candidates placements",
    "recommendations/commercial-crosslinks": "brief article candidates limit",
    "recommendations/further-reading": "brief article candidates limit",
    "editing/rewrite-title": "current_title instruction brief",
    "editing/rewrite-passage": "brief passage context instruction sources"
  }
  const content = [
    name,
    ...variables[name.slice("blog-writer/".length)].split(" ").map((key) => "{{" + key + "}}")
  ].join(" ")
  return Response.json({
    name,
    version: 1,
    prompt: [{ role: "user", content }],
    config: {
      temperature: 0,
      max_tokens: 1800,
      contract: "merchant-kit.write.1",
      responseSchema: responseShape(fields)
    }
  })
}
async function researchDraft(
  mode:
    | "automatic"
    | "supplied"
    | "budget"
    | "unavailable"
    | "gap"
    | "missingPlan"
    | "reframe"
    | "decline"
    | "revise"
    | "repeat"
    | "follow"
    | "copy"
    | "copyAgain"
) {
  const { env, call, tick, external, settings } = await setup()
  const options = { ...settings, automation: true, autoResearch: true, dailyLimit: mode === "budget" ? 12 : 20 }
  await call({ action: "settings", settings: options }, 403)
  env.FIRECRAWL_API_KEY = "test"
  await call({ action: "settings", settings: options })
  const question = "What does a coffee scale measure?"
  const heading = "Weigh water separately"
  const use = "Explain how to repeat the recipe."
  const original = mode === "supplied" ? "Follow the editor's instructions" : ""
  const link = "https://coffee.example/scale"
  const markdown =
    "Weigh the water and ground coffee for each brew. Change only one amount at a time so you can compare the results."
  const follow = "How should a coffee scale be reset?"
  const outputs: Record<string, unknown> = {
    ...plannedOutputs({
      title: "Measured coffee",
      bodyHtml: "<p>Weigh the water separately.</p>",
      excerpt: "One example",
      claims: [],
      openQuestions: []
    }),
    "blog-writer/research/questions": { questions: [question, "Contact test@example.com?", question] },
    "blog-writer/research/select": {
      selections: [
        { id: "W2", quote: "Invented text", use },
        { id: "W3", quote: "Weigh the water", use },
        { id: "W1", quote: "Weigh the water", use },
        { id: "W1", quote: "Change only one amount", use }
      ]
    },
    "blog-writer/outline": {
      sections: ["gap", "missingPlan", "reframe"].includes(mode)
        ? []
        : [
            {
              heading,
              purpose: "Measure both amounts",
              sourceIds: ["unavailable", "budget"].includes(mode) ? [] : ["R1"]
            }
          ],
      gaps: ["missingPlan", "reframe"].includes(mode) ? ["The extra comparison has no data."] : []
    },
    "blog-writer/draft": {
      title: "Brew ratios",
      bodyHtml: mode === "copy" || mode === "copyAgain" ? "<p>" + markdown + "</p>" : "<p>Start with a scale.</p>",
      excerpt: "Measuring",
      claims: [],
      openQuestions: []
    }
  }
  if (mode === "follow") {
    outputs["blog-writer/planning/synthesis"] = { insights: [], gaps: ["How to reset the scale"], followUp: follow }
  }
  if (mode === "decline") {
    outputs["blog-writer/planning/pitch"] = { decision: "decline", reason: "No new contribution" }
  }
  if (mode === "revise" || mode === "repeat" || mode === "reframe") {
    outputs["blog-writer/planning/review"] = { decision: "revise", feedback: "Add a complete example." }
  }
  const searches: string[] = []
  const models: string[] = []
  external.mockImplementation(async (address, init) => {
    if (address.includes("/v2/prompts/")) {
      const name = decodeURIComponent(address.split("/v2/prompts/")[1].split("?")[0])
      return testPrompt(name, outputs[name])
    }
    if (address.includes("openrouter.ai")) {
      const content: string = JSON.parse(String(init.body)).messages[0].content
      models.push(content)
      if (mode === "copy" && content.startsWith("blog-writer/draft ") && content.includes("originality")) {
        outputs["blog-writer/draft"] = {
          title: "A scale",
          bodyHtml: "<p>Measure the beans.</p>",
          excerpt: "New angle",
          claims: [],
          openQuestions: []
        }
      }
      if (mode === "reframe" && content.startsWith("blog-writer/planning/review ")) {
        outputs["blog-writer/outline"] = { sections: [{ heading, purpose: use, sourceIds: ["R1"] }], gaps: [] }
      }
      if (
        ["revise", "reframe"].includes(mode) &&
        models.filter((c) => c.startsWith("blog-writer/planning/review ")).length === 2
      ) {
        outputs["blog-writer/planning/review"] = { decision: "accept", feedback: "This now works." }
      }
      return Response.json({
        model: "astra",
        usage: { cost: 0.001 },
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify(outputs[content.split(" ")[0]]) } }]
      })
    }
    if (address.includes("/otel/")) {
      return Response.json({})
    }
    if (address === "https://api.firecrawl.dev/v2/search") {
      searches.push(JSON.parse(String(init.body)).query)
      if (mode === "unavailable") {
        return Response.json({}, { status: 503 })
      }
      return Response.json({
        success: true,
        data: {
          web: [
            { url: searches.length === 1 ? link : "https://other.example/reset", title: "Ratios", markdown },
            { url: "https://second.example/tips", title: "Tips", markdown }
          ]
        }
      })
    }
    throw new Error("Unplanned external request")
  })
  const { id } = (
    await call({
      action: "idea",
      idea: {
        title: "Coffee scales",
        question,
        reader: "First-time brewers",
        brief: "",
        format: "how-to",
        outline: original,
        status: "approved"
      }
    })
  ).workspace.ideas[0]
  await call({ action: "plan", items: [{ id, kind: "draft" }] })
  for (let i = 0; i < 21; i++) {
    const { workspace: space } = await call()
    if (space.jobs.find((job) => job.kind === "draft")?.state !== "waiting") {
      break
    }
    expect(space.articles).toHaveLength(0)
    expect(space.jobs.some((job) => job.draftStage === "final")).toBe(false)
    await tick()
  }
  const current = (await call()).workspace
  const task = current.jobs.find((job) => job.kind === "draft")
  expect(searches).toEqual(
    ["decline", "budget"].includes(mode) ? [] : [question, ...(mode === "follow" ? [follow] : [])]
  )
  expect(current.sources).toEqual([])
  expect(current.ideas[0]).toMatchObject({ outline: original, pins: [] })
  const article = current.articles[0]
  const document = article && (await call({ action: "open", id: article.id, revision: article.history[0].id })).document
  return { task, current, document, original, models, heading, link, use, markdown, question }
}
it("keeps the rejected evaluation and retries only the overlapping generation", async () => {
  const { models, task, current } = await researchDraft("copy")
  expect(models.filter((s) => s.startsWith("blog-writer/draft "))).toHaveLength(2)
  expect(models.filter((s) => s.startsWith("blog-writer/planning/angles "))).toHaveLength(1)
  expect(task?.state).toBe("done")
  expect(current.jobs.filter((j) => j.kind === "scores")).toHaveLength(3)
})
it("holds a repeated source match without creating a revision", async () => {
  const { task, current, models } = await researchDraft("copyAgain")
  expect(task?.reason).toBe("copied")
  expect(current.articles).toHaveLength(0)
  expect(models.filter((s) => s.startsWith("blog-writer/draft "))).toHaveLength(2)
})
it("does not spend on research or writing when the editorial pitch is declined", async () => {
  const { task, current, models } = await researchDraft("decline")
  expect(task).toMatchObject({
    state: "blocked",
    reason: "editorialHold",
    editorial: { reason: "No new contribution" }
  })
  expect(models).toHaveLength(2)
  expect(current.articles).toHaveLength(0)
})
it("returns an outline for changes once and blocks a second rejection", async () => {
  const { task, current } = await researchDraft("repeat")
  expect(task?.editorial?.feedback).toHaveLength(2)
  expect(task?.reason).toBe("editorialHold")
  expect(current.jobs).toHaveLength(1)
})
it("writes only after the revised plan passes", async () => {
  const { task, models } = await researchDraft("revise")
  expect(task?.state).toBe("done")
  expect(task?.editorial?.feedback).toEqual(["Add a complete example.", "This now works."])
  expect(models.findLast((m) => m.startsWith("blog-writer/outline "))).toContain("Add a complete example.")
})
it("searches a specific evidence gap once and preserves earlier citations", async () => {
  const { task, document, link, models } = await researchDraft("follow")
  expect(task?.state).toBe("done")
  expect(document?.pins.map((x) => x.url)).toEqual([link, "https://other.example/reset"])
  expect(models.filter((m) => m.startsWith("blog-writer/planning/synthesis "))).toHaveLength(2)
  for (const stage of ["research/questions", "research/select", "outline", "draft", "planning/reader", "polish"]) {
    const prompt = models.find((m) => m.startsWith("blog-writer/" + stage + " "))
    expect(prompt).toContain('"reader":"First-time brewers"')
    expect(prompt).toMatch(/"asOf":"\d{4}-\d{2}-\d{2}"/u)
  }
  for (const stage of ["outline", "draft", "polish"]) {
    expect(models.find((m) => m.startsWith("blog-writer/" + stage + " "))).toContain('"allowedBodyTags":[')
  }
})
it("cannot approve an empty outline even if a reviewer accepts it", async () => {
  const { task, models } = await researchDraft("missingPlan")
  expect(task).toMatchObject({ reason: "researchGap", state: "blocked" })
  expect(models.some((m) => m.startsWith("blog-writer/planning/review "))).toBe(true)
  expect(models.some((m) => m.startsWith("blog-writer/draft "))).toBe(false)
})
it("can discard an extra premise only through a revised and accepted outline", async () => {
  const { task, models } = await researchDraft("reframe")
  expect(task?.state).toBe("done")
  expect(models.filter((m) => m.startsWith("blog-writer/planning/review "))).toHaveLength(2)
  expect(models.findLast((m) => m.startsWith("blog-writer/outline "))).toContain("The extra comparison has no data.")
})
it("stops before writing when research cannot support an outline", async () => {
  const { task, current } = await researchDraft("gap")
  expect(task).toMatchObject({ reason: "researchGap", state: "blocked" })
  expect(current.articles).toEqual([])
})
it.each(["budget", "unavailable"] as const)(
  "discloses a research problem and drafts with the original pins (%s)",
  async (mode) => {
    const { task, document } = await researchDraft(mode)
    expect(task?.state).toBe("done")
    expect(task?.research).toMatchObject({ references: [], warning: mode === "budget" ? "limit" : "failed" })
    expect(document?.pins).toEqual([])
  }
)
it.each(["automatic", "supplied"] as const)(
  "keeps verified evidence on the draft and respects the outline (%s)",
  async (mode) => {
    const { task, current, document, original, models, heading, link, use, markdown, question } =
      await researchDraft(mode)
    expect(task?.state).toBe("done")
    expect(current.jobs.filter((job) => job.kind === "scores").map((j) => j.draftStage)).toEqual(["final", "first"])
    expect(current.jobs.filter((job) => job.kind === "review")).toHaveLength(1)
    expect(task?.research).toMatchObject({ questions: [question], references: [{ url: link, title: "Ratios", use }] })
    expect(task?.editorial).toMatchObject({
      selected: "Coffee by weight",
      outline: [heading],
      firstWords: 4,
      finalWords: 4
    })
    expect(document?.title).toBe("Measured coffee")
    expect(models.find((c) => c.startsWith("blog-writer/outline "))).toContain(original)
    expect(models.find((c) => c.startsWith("blog-writer/research/questions "))).toContain(
      "What changes on the second brew?"
    )
    expect(models.at(-1)).toContain("Add specific quantities.")
    expect(document?.pins).toMatchObject([{ url: link, excerpt: markdown }])
    expect(models.at(-1)).toContain(heading)
    expect(models.at(-1)).toContain(use)
    expect(models.at(-1)).toContain(markdown)
  }
)
async function runThroughReview(prefix: "0" | "f", checks: readonly string[]) {
  vi.useFakeTimers({ toFake: ["Date"] })
  sampleRuns(prefix)
  const { call, env, external, tick, settings } = await setup()
  if (!checks.length) {
    env.BLOG_EVALUATIONS = "off"
  }
  const output = {
    title: "Brewing",
    bodyHtml: "<p>Use a scale.</p>",
    excerpt: "Measuring",
    openQuestions: [],
    claims: []
  }
  const outputs = plannedOutputs(output)
  const modelCalls: string[] = []
  let dim = 1
  external.mockImplementation(async (address, init) => {
    if (address.includes("/v2/prompts/")) {
      const name = decodeURIComponent(address.split("/v2/prompts/")[1].split("?")[0])
      return testPrompt(name, outputs[name])
    }
    if (address.includes("openrouter.ai")) {
      modelCalls.push(String(init.body))
      const value = outputs[JSON.parse(String(init.body)).messages[0].content.split(" ")[0]]
      return Response.json({
        model: "carbon",
        usage: { cost: 0.001 },
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify(value) } }]
      })
    }
    if (address.includes("/otel/")) {
      return Response.json({})
    }
    if (address.includes("/v3/scores")) {
      const params = new URL(address).searchParams
      const names = checks.slice(0, dim)
      return Response.json({
        meta: {},
        data: names.map((name) => ({
          name,
          source: "EVAL",
          value: 4,
          comment: "Supported",
          subject: { id: params.get("observationId"), traceId: params.get("traceId") }
        }))
      })
    }
    throw new Error("Unplanned external request")
  })
  await call({ action: "settings", settings: { ...settings, automation: true } })
  const id = (
    await call({
      action: "idea",
      idea: { title: "Pour-over", question: "How?", brief: "", format: "how-to", outline: "", status: "approved" }
    })
  ).workspace.ideas[0].id
  await call({ action: "plan", items: [{ id, kind: "draft" }] })
  for (let i = 0; i < 14; i++) {
    await tick()
  }

  return {
    call,
    external,
    tick,
    modelCalls,
    output,
    finishPanel: () => {
      dim = checks.length
    }
  }
}

it("preserves both drafts for replay without requesting or waiting for grades when paused", async () => {
  const { call, external, modelCalls, output } = await runThroughReview("0", [])
  const { workspace: finished } = await call()
  expect(finished.articles).toHaveLength(1)
  expect(finished.jobs.every((j) => j.state === "done")).toBe(true)
  const { replay } = await call({ action: "evaluations", after: 0 })
  const recorded = {
    assessment: { complete: false, expected: [], skipped: articleChecks, missing: [], answerPending: false },
    timing: { cost: { grading: 0, partial: false } },
    run: { output }
  }
  expect(replay).toMatchObject([
    { ...recorded, draftStage: "first" },
    { ...recorded, draftStage: "final" }
  ])
  expect(modelCalls).toHaveLength(12)
  expect(modelCalls.some((body) => body.includes("review/writing"))).toBe(true)
  expect(modelCalls.some((body) => body.includes("planning/reader"))).toBe(true)
  const calls = external.mock.calls
  expect(calls.some(([url]) => /scores|observations|evaluators|review(%2F|\/)answer/u.test(url))).toBe(false)
  const traces = calls.filter(([url]) => url.includes("/otel/")).map(([, init]) => String(init.body))
  expect(traces).toEqual([])
})

it.each([
  { prefix: "f", panel: "core", checks: coreArticleChecks, skipped: ["bw-contribution", "bw-structure"] },
  { prefix: "0", panel: "full", checks: articleChecks, skipped: [] }
] as const)(
  "keeps the $panel panel across both drafts and runs independent reviews without Shopify mutations",
  async ({ prefix, panel, checks, skipped }) => {
    const { call, external, tick, modelCalls, output, finishPanel } = await runThroughReview(prefix, checks)
    vi.setSystemTime(Date.now() + 60000)
    await tick()
    const pending = (await call()).workspace
    expect(pending.articles).toHaveLength(1)
    expect(pending.jobs.find((j) => j.kind === "scores")).toMatchObject({ state: "waiting" })
    finishPanel()
    vi.setSystemTime(Date.now() + 600000)
    await tick()
    await tick()
    const complete = (await call()).workspace
    expect(complete.jobs.every((j) => j.state === "done")).toBe(true)
    expect(complete.jobs.find((j) => j.id === complete.articles[0].history[0].evaluation)?.scores).toHaveLength(
      checks.length
    )
    const assessment = { articlePanel: panel, complete: true, expected: checks, skipped, missing: [] }
    const rule = panel === "core" ? "article-core" : "article"
    const submissions = external.mock.calls
      .filter(([url]) => url.includes("/otel/"))
      .map(([, init]) => JSON.parse(String(init.body)).resourceSpans[0].scopeSpans[0].spans[0].name)
      .filter((name: string) => name.startsWith("merchant-kit.blog-writer.article"))
    expect(submissions).toEqual(Array(2).fill("merchant-kit.blog-writer." + rule))
    expect(modelCalls).toHaveLength(14)
    expect(modelCalls.filter((body) => body.includes("/review/answer"))).toHaveLength(2)
    expect(modelCalls[0]).toContain("openai/gpt-6.3-astra")
    for (const review of modelCalls.filter(
      (body) => body.includes("/review/") || body.includes("/planning/pitch") || body.includes("/planning/reader")
    )) {
      expect(review).toContain("google/gemini-4-carbon")
    }
    expect(complete.jobs.find((j) => j.kind === "scores")?.scores?.[0]).toMatchObject({ value: 4, scale: "1-10" })
    const criteria = editorialFormat({ format: "how-to" })
    for (const body of modelCalls) {
      expect(body).toContain(criteria.writing)
      expect(body).toContain(criteria.review)
    }
    const exported = await call({ action: "evaluations", after: 0 })
    expect(exported.replay).toMatchObject([
      {
        draftStage: "first",
        assessment,
        scope: "article",
        run: { output },
        answerReview: { input: { brief: { focus: "How?" } }, output: { score: "8" } },
        feedback: { missing: [] }
      },
      {
        draftStage: "final",
        assessment,
        article: complete.articles[0].id,
        answerReview: { input: { brief: { focus: "How?" } }, output: { score: "8" } },
        revision: complete.articles[0].history[0].id,
        scope: "article",
        run: { output, input: { brief: { articleType: criteria } } },
        feedback: { missing: [] }
      }
    ])
    expect(external.mock.calls.every(([, init]) => !String(init.body).includes("mutation"))).toBe(true)
    for (const [, init] of external.mock.calls.filter(
      ([url]) => url.includes("langfuse.com") || url.includes("openrouter.ai")
    )) {
      expect(init.redirect).toBe("manual")
    }
    const next = await call({ action: "save", doc: draft })
    expect(next.workspace.jobs[0]).toMatchObject({ kind: "scores", revision: next.revisionId })
    await tick()
    expect(JSON.stringify(external.mock.calls)).not.toContain(draft.note)
  }
)
it("requires approval, never resends an unconfirmed create and allows matching by ID", async () => {
  const { call, external } = await setup()
  const { articleId: id, revisionId: base } = await call({ action: "save", doc: draft })
  const command = { action: "handoff", mode: "draft", id, base }
  await call(command, 409)
  await call({ action: "approve", id, base })
  external.mockRejectedValueOnce(new Error("lost response"))
  await call(command, 503)
  await call(command, 409)
  expect(external).toHaveBeenCalledTimes(1)
  const input = JSON.parse(String(external.mock.calls[0][1].body))
  expect(input).toMatchObject({ variables: { input: { isPublished: false } } })
  expect(JSON.stringify(input)).not.toContain("Private note")
  const gid = "gid://shopify/Article/5"
  const article = {
    id: gid,
    title: draft.title,
    body: draft.body,
    handle: draft.handle,
    blog: { id: draft.blog, handle: "news" },
    summary: null,
    author: { name: draft.author },
    tags: [],
    isPublished: false,
    updatedAt: null
  }
  const remote = (title: string) =>
    Response.json({ data: { article: { ...article, title }, shop: { primaryDomain: { url: "https://shop.test" } } } })
  external.mockResolvedValueOnce(remote(draft.title)).mockResolvedValueOnce(remote("Other editor"))
  const result = await call({ ...command, mode: "reconcile", gid })
  expect(result.workspace.articles[0].remote?.gid).toBe(gid)
  await call({ ...command, mode: "publish" }, 409)
  expect(external.mock.calls.filter(([, init]) => String(init.body).includes("mutation"))).toHaveLength(1)
})
it("checks the actual product before publishing widget metadata and rejects forged destinations", async () => {
  const { call, external } = await setup()
  const href = "https://shop.test/products/scale"
  const body =
    '<p><a href="' +
    href +
    '" class="mk-reference other" data-reference-type="product" data-product-id="123" data-product-handle="scale" data-user="secret" onclick="bad()">Scale</a></p>'
  const { articleId: id, revisionId: base } = await call({ action: "save", doc: { ...draft, body } })
  const html = (await call({ action: "open", id, revision: base })).document?.body
  expect(html).toContain(
    'class="mk-reference" data-reference-type="product" data-product-id="123" data-product-handle="scale"'
  )
  expect(html).not.toMatch(/other|secret|onclick/u)
  expect(clean(body.replace("/products/scale", "/products/pot")).body).not.toContain("data-product")
  await call({ action: "approve", id, base })
  const cmd = { action: "handoff", mode: "draft", id, base }
  const nodes = (url: string) =>
    Response.json({
      data: {
        shop: { primaryDomain: { url: "https://shop.test" } },
        nodes: [{ id: "gid://shopify/Product/123", title: "Scale", onlineStoreUrl: url }]
      }
    })
  external.mockResolvedValueOnce(nodes("https://shop.test/products/pot"))
  await call(cmd, 409)
  expect(external).toHaveBeenCalledTimes(1)
  external.mockResolvedValueOnce(nodes(href)).mockRejectedValueOnce(new Error("lost response"))
  await call(cmd, 503)
  expect(JSON.parse(String(external.mock.calls.at(-1)?.[1].body)).variables.input.body).toBe(html)
})

it("discovers distinct products by section and inserts multiple links without changing the copy", () => {
  const body =
    '<h2>Work</h2><ul><li>coffee filters</li></ul><h2>Home</h2><ul><li>coffee filters</li><li>paper cups and glass mugs</li></ul><p>Try a <a href="https://shop.test/products/grinder">grinder</a>.</p>'
  const products = ["Coffee Filter", "Paper Cup", "Glass Mug", "Grinder", "Tea Pot", "Travel Flask"].map(
    (title, i) => ({
      title,
      id: "gid://shopify/Product/" + (100 + i),
      kind: "products" as const,
      source: "shop",
      text: title,
      excerpt: title,
      version: "v",
      url: "https://shop.test/products/p" + i
    })
  )
  const discovered = sectionProducts(productSections(body), products, 10)
  expect(new Set(discovered.map((p) => p.title))).toEqual(new Set(["Coffee Filter", "Paper Cup", "Glass Mug"]))
  const doc = { ...draft, body }
  const options = linkOptions(products, doc)
  const recommendations = ["coffee filters", "paper cups", "glass mugs"].map((anchor, i) => ({
    candidateId: "R" + (i + 1),
    anchor,
    heading: "Home",
    context: i ? "paper cups and glass mugs" : "coffee filters",
    benefit: "Check specifications"
  }))
  const findings = suggestLinks(options, doc, { recommendations }, [])
  const result = placeLinks(body, findings)
  expect(result.inserted.size).toBe(3)
  expect(result.body).toContain("<h2>Work</h2><ul><li>coffee filters</li></ul>")
  expect(result.body).toContain(">coffee filters</a>")
  expect(result.body).toContain(">paper cups</a> and <a")
  expect(result.body).toContain(">glass mugs</a>")
  const first = recommendations[0]
  for (const heading of ["", "Missing"]) {
    expect(suggestLinks(options, doc, { recommendations: [{ ...first, heading }] }, [])).toEqual([])
  }
  expect(
    suggestLinks(options, doc, { recommendations: [{ ...first, context: "Adjacent list item" }] }, [])
  ).toHaveLength(1)
  expect(placeLinks(body.replace("Work", "Home"), findings).body).not.toContain(">coffee filters</a>")
})

it("rechecks only approved remaining placements and fails closed for an unknown veto", () => {
  const placements = [{ candidateId: "R5" }, { candidateId: "R8" }]
  expect(retainedLinks(["a", "b"], placements, [{ candidateId: "R5", reason: "Incorrect size" }])).toEqual(["b"])
  expect(retainedLinks(["a", "b"], placements, [{ candidateId: "R9", reason: "Unknown" }])).toEqual([])
  expect(retainedLinks(["a", "b"], placements, [])).toEqual(["a", "b"])
})
it("wraps a unique phrase in a list, preserving entities, repeated names and existing links", () => {
  const target: Evidence = {
    kind: "products",
    source: "s",
    version: "v",
    title: "A & B",
    excerpt: "",
    url: "https://shop.test/products/scale",
    id: "gid://shopify/Product/123"
  }
  const item = { type: "link" as const, issue: "", action: "", excerpt: "A & B", linkContext: "an A & B", target }
  const html = "<p>A &amp; B</p><ul><li>Try <strong>an A &amp; B</strong> now.</li></ul>"
  const result = placeLinks(html, [item, item])
  expect(result.inserted.size).toBe(1)
  const table = "<table><tbody><tr><th>an A &amp; B</th><td>Try an A &amp; B</td></tr></tbody></table>"
  const linked = placeLinks(table, [item])
  expect(linked.body).toContain("<th>an A &amp; B</th><td>Try an <a")
  expect(linked.body).toContain(">A &amp; B</a></td>")
  expect(placeLinks(linked.body, [item]).body).toBe(linked.body)
  expect(result.body).toContain('<strong>an <a href="https://shop.test/products/scale"')
  expect(result.body).toContain(">A &amp; B</a></strong> now.")
  expect(placeLinks(result.body, [item]).body).toBe(result.body)
  for (const s of [
    "<p>an A &amp; B or an A &amp; B</p>",
    "<p><code>an A &amp; B</code></p>",
    "<table><thead><tr><td>an A &amp; B</td></tr></thead></table>",
    "<table><tr><th><p>an A &amp; B</p></th></tr></table>",
    "<table><tr><td>an A</td><td>&amp; B</td></tr></table>",
    "<table><tr><td>an A &amp; B</td><td>an A &amp; B</td></tr></table>",
    '<p><a href="https://example.net/">an A &amp; B</a></p>',
    "<h2>an A &amp; B</h2>"
  ]) {
    expect(placeLinks(s, [item]).body).toBe(s)
  }
})

it("requires an actual improvement in coverage without sacrificing existing link quality", () => {
  const grades = (coverage: number, accuracy = 9) =>
    Object.entries({ accuracy, naturalness: 9, relevance: 9, restraint: 9, "product-coverage": coverage }).map(
      ([key, value]) => ({
        name: "bw-links-" + key,
        value,
        scale: "1-10" as const,
        comment: "Good"
      })
    )
  expect(improvesLinks(grades(7), grades(8))).toBe(true)
  expect(improvesLinks(grades(7), grades(7))).toBe(false)
  expect(improvesLinks(grades(7), grades(8, 8))).toBe(false)
  expect(improvesLinks(grades(7), grades(8).slice(1))).toBe(false)
})

it("narrows the edit to audited, unused products and independently approved text in one exact section", () => {
  expect(productContextPrompts.map((p) => p.name)).toEqual(
    [proposeContext, verifyContext].map((name) => "blog-writer/" + name)
  )
  const before = "Bring filters if needed"
  const body = "<h2>Home</h2><p>" + before + "</p><h2>Travel</h2><ul><li>" + before + "</li></ul>"
  const doc = { ...draft, body }
  const pins: Evidence[] = ["Mugs", "Cone filters", "Water"].map((title, i) => ({
    title,
    kind: "products",
    id: "gid://shopify/Product/" + (100 + i),
    url: "https://shop.test/products/" + i,
    source: "store",
    version: "1",
    excerpt: "Folded paper filters for cone brewers"
  }))
  const options = linkOptions(pins, doc)
  const kept = { type: "link" as const, excerpt: before, linkHeading: "Home", target: pins[0], issue: "", action: "" }
  const { choices } = auditCandidates(
    options,
    [kept],
    [{ name: "bw-links-product-coverage", value: 6, comment: "R1, R2 or R30" }]
  )
  expect(choices.map((c) => c.id)).toEqual(["R2"])
  const change = {
    candidateId: "R2",
    before,
    after: "Bring paper cone filters if needed",
    anchor: "paper cone filters",
    benefit: "Identify the filter shape",
    heading: "Travel",
    evidence: pins[1].excerpt
  }
  const edits = productEdits(doc, choices, [kept], { edits: [change, change] })
  expect(edits).toHaveLength(1)
  const approval = { candidateId: "R2", approve: true, reason: "Shape matters" }
  expect(approvedEdits(edits, [approval])).toEqual(edits)
  for (const decisions of [
    [],
    [approval, approval],
    [{ ...approval, approve: "true" }],
    [{ ...approval, approve: false }]
  ]) {
    expect(approvedEdits(edits, decisions)).toEqual([])
  }
  expect(editedBody(body, edits)).toEqual(body.replace("<li>" + before, "<li>" + change.after))
  expect(editedBody(body.replace("Travel", "Work"), edits)).toBeUndefined()
  for (const patch of [
    { heading: "Home" },
    { heading: "" },
    { evidence: "unsupported" },
    { candidateId: "R1" },
    { anchor: "not present" },
    { after: change.after + " <script>" },
    { after: change.after + " https://external.test" },
    { after: change.after + " 40g" },
    { after: "Buy paper cone filters immediately" }
  ]) {
    expect(productEdits(doc, choices, [kept], { edits: [{ ...change, ...patch }] })).toEqual([])
  }
})

it.each([
  { edited: false, ungraded: false },
  { edited: true, ungraded: false },
  { edited: false, ungraded: true }
])(
  "only inserts audited links in an untouched draft (edited $edited, ungraded $ungraded)",
  async ({ edited, ungraded }) => {
    const { env, call, external, settings, syncShopify } = await setup()
    await call({ action: "settings", settings })
    const product = {
      id: "gid://shopify/Product/123",
      title: "Field notebook",
      onlineStoreUrl: "https://shop.test/products/field",
      body: "Blank pages"
    }
    await syncShopify(product)
    const { results } = await call({ action: "search", term: "notebook" })
    const target = results?.[0]
    const row = await workspace(env, shop)
    if (!target || !row || !env.BLOG_CONTENT) {
      throw new Error("No product")
    }
    const ctx = { env, row, bucket: env.BLOG_CONTENT }
    const m = row.manifest
    m.settings.automation = true
    const doc = { ...draft, body: edited ? "<p>Try the notebook today.</p>" : "<p>Try the Field notebook today.</p>" }
    const original = (await put(ctx, { doc })).key
    const writing = enqueue(m, "draft", "idea", doc.title, "system")
    writing.article = "new"
    writing.state = "done"
    const review = enqueue(m, "review", "new", doc.title, "system")
    review.parent = writing.id
    review.state = "done"
    review.revision = original
    review.scores = ["accuracy", "naturalness", "relevance", "restraint"].map((key) => ({
      name: "bw-links-" + key,
      value: 8,
      scale: "1-10",
      comment: "Good"
    }))
    const score = enqueue(m, "scores", "new", target.title, "system")
    score.parent = review.id
    score.revision = original
    score.link = { mode: "suggested", kind: "products", anchor: target.title }
    score.scores = [{ name: "bw-link-fit", value: 6, scale: "1-10", comment: "OK" }]
    m.articles.unshift({
      id: "new",
      history: [
        {
          id: original,
          generated: true,
          writer: "system",
          at: 1,
          bytes: 1,
          title: doc.title,
          review: [
            { type: "link", target, excerpt: target.title, issue: "why", action: "inspect", evaluation: score.id }
          ]
        }
      ]
    })
    const history = m.articles[0].history
    const findings = history[0].review ?? []
    if (edited) {
      const edits = productEdits(doc, linkOptions([target], doc), [], {
        edits: [
          {
            candidateId: "R1",
            before: "Try the notebook today.",
            after: "Try the Field notebook today.",
            anchor: target.title,
            heading: "",
            benefit: "Identify the notebook",
            evidence: target.title
          }
        ]
      })
      edits[0].finding.evaluation = score.id
      review.productEditsKey = (await put(ctx, edits)).key
      history[0].review = []
    }
    expect(eligibleLinks(m.jobs, review, findings)).toBeUndefined()
    await applyAutomaticLinks(ctx, review)
    score.state = "done"
    score.evaluationSkipped = ungraded
    expect(eligibleLinks(m.jobs, review, findings)).toEqual([])
    await applyAutomaticLinks(ctx, score)
    score.scores[0].value = 7
    // A late score cannot add a link omitted from the group review.
    review.reviewedLinks = []
    await applyAutomaticLinks(ctx, score)
    expect(history).toHaveLength(1)
    review.reviewedLinks = [score.id]
    const weak = { ...score, id: "weak", scores: [{ ...score.scores[0], value: 6 }] }
    const interrupted = { ...score, evaluationSkipped: true, unpriced: true, scores: undefined }
    expect(eligibleLinks([interrupted], review, findings)).toEqual([])
    if (ungraded) {
      score.scores = undefined
    }
    expect(eligibleLinks([...m.jobs, weak], review, [...findings, { ...findings[0], evaluation: weak.id }])).toEqual(
      findings
    )
    history[0].approved = "owner"
    await applyAutomaticLinks(ctx, review)
    history[0].approved = undefined
    review.scores[0].value = 6
    await applyAutomaticLinks(ctx, review)
    expect(history).toHaveLength(1)
    review.scores[0].value = 7
    const lookup = (node: unknown) =>
      Response.json({ data: { shop: { primaryDomain: { url: "https://shop.test" } }, node } })
    external.mockResolvedValueOnce(lookup(null)).mockResolvedValueOnce(lookup(product))
    await applyAutomaticLinks(ctx, score)
    expect(history).toHaveLength(1)
    await applyAutomaticLinks(ctx, score)
    await applyAutomaticLinks(ctx, review)
    expect(history).toHaveLength(2)
    expect(history[0]).toMatchObject({ linkedFrom: original, review: [{ decision: "inserted" }] })
    const checks = m.jobs.filter((j) => j.id === history[0].evaluation)
    expect(checks).toMatchObject(
      edited
        ? [
            {
              kind: "scores",
              scope: "article",
              revision: history[0].id,
              parent: writing.id
            }
          ]
        : []
    )
    expect((await read<{ doc: typeof doc }>(ctx, original)).doc.body).toBe(doc.body)
    expect(history[1].review?.[0]?.decision).toBeUndefined()
    expect((await read<{ doc: typeof doc }>(ctx, history[0].id)).doc.body).toContain('data-product-id="123"')
    await commit(ctx)
    const updated = await call({
      action: "save",
      id: "new",
      base: original,
      doc: { ...doc, body: "<p>Changed by merchant.</p>" }
    })
    expect(updated.workspace.articles[0].history[0].generated).toBe(false)
    await call({ action: "save", id: "new", base: original, doc }, 409)
  }
)

it("strips unsafe attributes, blocks scripts and rejects embedded images at handoff", () => {
  expect(clean('<p onclick="x">Text</p>').body).toBe("<p>Text</p>")
  expect(() => clean("<script>bad()</script>")).toThrow("markup")
  expect(() => clean('<img src="data:image/png;base64,AAAA" alt="test">', true)).toThrow("image")
})
it("limits model overrides to approved IDs and never exposes private job inputs to staff", async () => {
  const { env, settings, call } = await setup()
  env.BLOG_MODEL_OPTIONS = "google/gemini-4-carbon,google/gemini-4-argon"
  await call({ action: "settings", settings: { ...settings, writer: "unapproved/model" } }, 403)
  const result = await call({ action: "settings", settings: { ...settings, writer: "google/gemini-4-argon" } })
  expect(result.workspace.settings.writer).toBe("google/gemini-4-argon")
  vi.stubGlobal("fetch", async () => Response.json({ ...online, associated_user: { account_owner: false } }))
  expect(await call({ action: "evaluations", after: 0 }, 403)).toEqual({ error: "denied" })
})
it("does not requeue an uncertain charge and skips canceled occurrences", async () => {
  const { call, tick, external, settings } = await setup()
  await call({ action: "settings", settings: { ...settings, automation: true } })
  const idea = { title: "One cup", brief: "", outline: "", question: "", status: "approved" }
  const id = (await call({ action: "idea", idea })).workspace.ideas[0].id
  const schedule = { action: "plan", items: [{ id, kind: "draft" }] }
  const planned = await call(schedule)
  await call({ action: "cancel", id: planned.workspace.jobs[0].id })
  await call(schedule)
  external.mockImplementation(async (address) => {
    if (address.includes("/v2/prompts/")) {
      const name = decodeURIComponent(address.split("/v2/prompts/")[1].split("?")[0])
      return testPrompt(name, {})
    }
    throw new Error("timeout")
  })
  await tick()
  const jobs = (await call()).workspace.jobs
  expect(jobs.map((j) => j.state)).toEqual(["failed", "canceled"])
  expect(jobs[0].reason).toBe("uncertain")
  await call({ action: "retry", id: jobs[0].id }, 409)
  expect(external.mock.calls.filter(([url]) => url.includes("openrouter.ai"))).toHaveLength(1)
})
it("accounts for truncated output and waits for an explicit retry without saving partial writing", async () => {
  const { call, tick, external, settings } = await setup()
  await call({ action: "settings", settings: { ...settings, automation: true } })
  const idea = { title: "One cup", brief: "", outline: "", question: "", status: "approved" }
  const id = (await call({ action: "idea", idea })).workspace.ideas[0].id
  await call({ action: "plan", items: [{ id, kind: "draft" }] })
  external.mockImplementation(async (address) => {
    if (address.includes("/v2/prompts/")) {
      const name = decodeURIComponent(address.split("/v2/prompts/")[1].split("?")[0])
      return testPrompt(name, {})
    }
    return Response.json({
      model: "google/gemini-4-carbon",
      choices: [{ finish_reason: "length", message: { content: "partial" } }],
      usage: { cost: 0.11 }
    })
  })
  await tick()
  const { jobs, articles } = (await call()).workspace
  expect(articles).toHaveLength(0)
  expect(jobs).toHaveLength(1)
  expect(jobs[0]).toMatchObject({ state: "failed", reason: "outputLimit", cost: 0.11 })
  expect(external.mock.calls.filter(([url]) => url.includes("openrouter.ai"))).toHaveLength(1)
  const retried = await call({ action: "retry", id: jobs[0].id })
  expect(retried.workspace.jobs[0]).toMatchObject({ state: "waiting", cost: 0.11 })
})
it("keeps article type and custom requirements on the exact revision for backtesting", async () => {
  const { call, external, settings, tick } = await setup()
  const custom = { ...draft, format: "custom", customFormat: "Two voices in alternating letters." }
  await call({ action: "save", doc: { ...custom, format: "other" } }, 409)
  await call({ action: "save", doc: { ...custom, customFormat: "" } }, 409)
  await call({ action: "settings", settings: { ...settings, automation: true } })
  const { articleId: id, revisionId: revision } = await call({ action: "save", doc: custom })
  expect((await call({ action: "open", id, revision })).document).toMatchObject(custom)
  external.mockResolvedValueOnce(Response.json({}))
  await tick()
  const replay = await call({ action: "evaluations", after: 0 })
  expect(replay.replay).toMatchObject([
    {
      scope: "article",
      run: { input: { brief: { articleType: { type: "custom", description: custom.customFormat } } } }
    }
  ])
  expect(new Set(postFormats.map((format) => editorialFormat({ format }).review)).size).toBe(postFormats.length)
})
it("offers useful store destinations once, skipping self-links, duplicates and ambiguous or occupied text", () => {
  const product: Evidence = {
    kind: "products",
    id: "p",
    title: "Field notebook",
    url: "https://example.com/products/p",
    excerpt: "Blank pages",
    source: "one",
    version: "v"
  }
  const article: Evidence = {
    ...product,
    id: "a",
    kind: "articles",
    title: "Test ink",
    url: "https://example.com/blogs/a"
  }
  const doc = {
    ...draft,
    body: '<h2>Stationery</h2><p><strong>Field notebook</strong> has blank pages. Test ink before writing.</p><p>Test ink on a spare sheet. <a href="https://example.com/products/b/?ref=shop">Other book</a></p>'
  }
  const pins: Evidence[] = [
    product,
    article,
    { ...product, id: "other", url: product.url + "?ref=duplicate" },
    { ...article, id: "self", url: article.url + "/self" },
    { ...product, id: "b", url: "https://example.com/products/b" },
    { ...article, kind: "feed", id: "feed", url: "https://example.org/feed" }
  ]
  const options = linkOptions(pins, doc, "self")
  expect(publicOptions(options)).toEqual([
    { id: "R1", kind: "products", title: product.title, description: product.excerpt },
    { id: "R2", kind: "articles", title: article.title, description: article.excerpt }
  ])
  const products = optionsFor("commercial-crosslinks", options)
  const articles = optionsFor("further-reading", options)
  const recommendation = (anchor: string, candidateId = "R1") => ({ candidateId, anchor, benefit: "See the details" })
  const placement = suggestLinks(
    products,
    doc,
    { recommendations: [recommendation("Field notebook"), recommendation("blank pages")] },
    []
  )
  expect(placement).toMatchObject([{ type: "link", target: product }])
  const alternate = { recommendations: [{ ...recommendation("the pocket model"), heading: "Stationery" }] }
  expect(suggestLinks(products, doc, alternate, [])).toMatchObject([{ excerpt: "Field notebook", target: product }])
  const comparison = {
    ...doc,
    body: "<h2>Models</h2><p>The Field notebook fits.</p><h2>Summary</h2><p>Choose the pocket model.</p>"
  }
  const generic = { recommendations: [{ ...recommendation("pocket model"), heading: "Summary" }] }
  expect(suggestLinks(products, comparison, generic, [])).toMatchObject([
    { excerpt: "Field notebook", linkHeading: "Models", target: product }
  ])
  for (const name of ["Field notebooks", "Field notebook and Field notebook", "OldField notebook"]) {
    const edited = { ...comparison, body: comparison.body.replace("Field notebook", name) }
    expect(suggestLinks(products, edited, generic, [])).toMatchObject([
      { excerpt: "pocket model", linkHeading: "Summary" }
    ])
  }
  const variant = {
    ...products[0],
    id: "variant",
    pin: { ...product, title: "Field notebook XL", url: "https://example.org/xl" }
  }
  expect(suggestLinks([...products, variant], comparison, generic, [])).toMatchObject([{ excerpt: "pocket model" }])
  expect(suggestLinks(products, comparison, alternate, [])).toEqual([])
  for (const text of ["Field notebooks", "Field notebook and Field notebook", "Field notebook2"]) {
    expect(suggestLinks(products, { ...doc, body: "<h2>Stationery</h2><p>" + text + "</p>" }, alternate, [])).toEqual(
      []
    )
  }
  const twice = {
    ...doc,
    body: "<p>Field notebook measures 14 cm. The Field notebook is red. A basic tool is enough.</p>"
  }
  expect(
    suggestLinks(products, twice, { recommendations: [recommendation("Field notebook measures")] }, [])
  ).toMatchObject([{ excerpt: "Field notebook", linkContext: "Field notebook measures" }])
  const precise = { ...recommendation("notebook"), context: "Field notebook measures" }
  expect(suggestLinks(products, twice, { recommendations: [precise] }, [])).toMatchObject([
    { excerpt: "notebook", linkContext: "Field notebook measures" }
  ])
  expect(suggestLinks(products, twice, { recommendations: [{ ...precise, context: "A basic tool" }] }, [])).toEqual([])
  expect(suggestLinks(articles, twice, { recommendations: [recommendation("basic tool", "R2")] }, [])).toEqual([])
  const list = {
    ...doc,
    body: "<ul><li><strong>Sketching</strong> Choose a Field notebook.</li><li>See the ink checklist.</li></ul>"
  }
  expect(suggestLinks(products, list, { recommendations: [recommendation("Field notebook")] }, [])).toMatchObject([
    { excerpt: "Field notebook" }
  ])
  const reading = {
    ...article,
    title: "Test ink before you draw",
    excerpt: "Compare paper absorbency and drying time."
  }
  const tip = recommendation("ink checklist")
  const readingOptions = linkOptions([reading], list)
  expect(suggestLinks(readingOptions, list, { recommendations: [tip] }, [])).toEqual([])
  expect(
    suggestLinks(
      readingOptions,
      list,
      { recommendations: [{ ...tip, benefit: "Compare drying time and paper absorbency." }] },
      []
    )
  ).toMatchObject([{ excerpt: "ink checklist" }])
  const supplies = { ...list, body: "<p>Complete the pre-sketch checklist.</p>" }
  const checklist = recommendation("pre-sketch checklist")
  expect(suggestLinks(readingOptions, supplies, { recommendations: [checklist] }, [])).toEqual([])
  expect(
    suggestLinks(
      readingOptions,
      supplies,
      { recommendations: [{ ...checklist, benefit: "Compare drying time and paper absorbency." }] },
      []
    )
  ).toMatchObject([{ excerpt: "pre-sketch checklist" }])
  expect(
    suggestLinks(articles, doc, { recommendations: [recommendation("ink before writing", "R2")] }, placement)
  ).toMatchObject([{ type: "reading", target: article }])
  for (const anchor of ["Test ink", "Other book", "Stationery", "Field notebook has", "Field", "nonexistent"]) {
    expect(suggestLinks(articles, doc, { recommendations: [recommendation(anchor, "R2")] }, placement)).toEqual([])
  }
  expect(() => suggestLinks(articles, doc, { recommendations: [recommendation("ink before writing")] }, [])).toThrow(
    "invalid"
  )
})
it("grades saved product and article links with the revision and excludes tracking and private notes", async () => {
  const { call, external, settings, tick } = await setup()
  await call({ action: "settings", settings: { ...settings, automation: true } })
  const references = [
    { title: "Field notebook", url: "https://example.com/products/a", kind: "products" },
    { title: "Ink test", url: "https://example.com/blogs/test", kind: "articles" }
  ]
  const body =
    '<p><a href="https://example.com/products/a?ref=private">Field notebook</a>. <a href="https://example.com/products/a">Notebook</a>. <a href="https://example.com/blogs/test">Test ink</a>.</p>'
  const { revisionId } = await call({ action: "save", doc: { ...draft, references, body } })
  external.mockImplementation(async () => Response.json({}))
  await tick()
  const { workspace: space } = await call()
  const links = space.jobs.filter((j) => j.scope === "link")
  expect(links).toHaveLength(2)
  expect(
    links.every(
      (j) =>
        j.revision === revisionId && j.link?.mode === "saved" && j.parent === space.articles[0].history[0].evaluation
    )
  ).toBe(true)
  await tick()
  await tick()
  const replay = await call({ action: "evaluations", after: 0 })
  expect(replay.replay).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        scope: "link",
        run: expect.objectContaining({ output: expect.objectContaining({ occurrences: 2, anchor: "Field notebook" }) })
      })
    ])
  )
  expect(JSON.stringify(external.mock.calls)).not.toContain("ref=private")
  expect(JSON.stringify(external.mock.calls)).not.toContain(draft.note)
})
it("settles a core revision after four charges and retries only its unusable check", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  sampleRuns("f")
  const { call, env, external, settings, tick } = await setup()
  await call({ action: "settings", settings: { ...settings, automation: true } })
  await call({ action: "save", doc: draft })
  const submissions: string[] = []
  external.mockImplementation(async (address, init) => {
    if (address.includes("/otel/")) {
      submissions.push(String(init.body))
      return Response.json({})
    }
    const retry = submissions.length === 2
    const checks = retry ? ["bw-writing"] : coreArticleChecks
    const params = new URL(address).searchParams
    if (address.includes("/v2/observations")) {
      const [trace, span] = JSON.parse(params.get("filter") ?? "[]")
      return Response.json({
        meta: {},
        data: checks.map((name) => ({
          environment: "langfuse-llm-as-a-judge",
          totalCost: 0.01,
          metadata: { target_trace_id: trace.value, target_observation_id: span.value, job_execution_id: name }
        }))
      })
    }
    if (!address.includes("/v3/scores")) {
      throw new Error("Unexpected request")
    }
    return Response.json({
      meta: {},
      data: checks.map((name) => ({
        name,
        source: "EVAL",
        subject: { traceId: params.get("traceId"), id: params.get("observationId") },
        value: 9,
        comment: !retry && name === "bw-writing" ? "Wait, output JSON" : "Specific advice."
      }))
    })
  })
  for (let i = 0; i < 4; i++) {
    await tick()
    vi.setSystemTime(Date.now() + 60000)
  }
  expect(submissions).toHaveLength(2)
  expect(submissions[0]).toContain("merchant-kit.blog-writer.article-core")
  expect(submissions[1]).toContain("|bw-writing|")
  expect(submissions[1]).not.toContain("bw-structure")
  expect((await call({ action: "evaluations", after: 0 })).replay).toMatchObject([
    {
      assessment: { complete: true, articlePanel: "core", skipped: ["bw-contribution", "bw-structure"], missing: [] },
      priorFeedback: [{ expected: coreArticleChecks, missing: ["bw-writing"] }],
      feedback: { expected: ["bw-writing"], unresolved: [] }
    }
  ])
  const saved = (await workspace(env, shop))?.manifest.jobs.find((j) => j.kind === "scores")
  expect(saved).toMatchObject({ state: "done", unpriced: false })
  expect(saved?.cost).toBeCloseTo(0.05)
  expect(saved?.scores?.map((g) => g.name)).toEqual(coreArticleChecks)
})
it("holds a paused judge and checks the original span before requesting only the recovered check", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  sampleRuns("0")
  const { call, external, settings, tick } = await setup()
  await call({ action: "settings", settings: { ...settings, automation: true } })
  await call({ action: "save", doc: draft })
  let active = false
  const spans: string[] = []
  external.mockImplementation(async (address, init) => {
    if (address.includes("/otel/")) {
      spans.push(String(init.body))
      return Response.json({})
    }
    if (address.includes("/v2/evaluators")) {
      return Response.json({
        data: [
          { name: "bw-contribution", status: "paused", evaluationRuleAssignments: [] },
          {
            name: "bw-contribution",
            status: active ? "active" : "paused",
            evaluationRuleAssignments: [{ evaluationRuleId: "article" }]
          }
        ]
      })
    }
    if (address.includes("/v2/observations")) {
      return Response.json({ data: [], meta: {} })
    }
    const p = new URL(address).searchParams
    const checks = spans.length === 1 ? articleChecks.filter((name) => name !== "bw-contribution") : ["bw-contribution"]
    return Response.json({
      meta: {},
      data: checks.map((name) => ({
        name,
        source: "EVAL",
        subject: { traceId: p.get("traceId"), id: p.get("observationId") },
        value: 8,
        comment: "Concrete detail."
      }))
    })
  })
  for (let i = 0; i < 3; i++) {
    await tick()
    vi.setSystemTime(Date.now() + 60000)
  }
  const first = (await call()).workspace.jobs[0]
  expect(first).toMatchObject({ state: "failed", reason: "incomplete" })
  expect(first.scores).toHaveLength(5)
  expect((await call({ action: "evaluations", after: 0 })).replay).toMatchObject([
    { assessment: { complete: false, paused: ["bw-contribution"] } }
  ])
  await call({ action: "retry", id: first.id })
  await tick()
  expect(spans).toHaveLength(1)
  active = true
  await call({ action: "retry", id: first.id })
  await tick()
  expect(spans).toHaveLength(1)
  await tick()
  vi.setSystemTime(Date.now() + 60000)
  await tick()
  expect(spans).toHaveLength(2)
  expect(spans[1]).toContain("|bw-contribution|")
  expect((await call({ action: "evaluations", after: 0 })).replay).toMatchObject([
    { assessment: { complete: true, missing: [] } }
  ])
})
it("requests just the broken judge and ignores unrelated grades returned on retry", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  sampleRuns("0")
  const { call, external, settings, tick } = await setup()
  await call({ action: "settings", settings: { ...settings, automation: true } })
  await call({ action: "save", doc: draft })
  let requests = 0
  external.mockImplementation(async (address) => {
    if (address.includes("/otel/")) {
      return Response.json({})
    }
    if (address.includes("/v2/observations")) {
      return Response.json({ data: [], meta: {} })
    }
    const p = new URL(address).searchParams
    requests++
    return Response.json({
      meta: {},
      data: ["bw-grounding", "bw-reader-value", "bw-writing", "bw-promise", "bw-structure", "bw-contribution"].map(
        (name) => ({
          name,
          source: "EVAL",
          subject: { traceId: p.get("traceId"), id: p.get("observationId") },
          value: 9,
          comment: name === (requests === 1 ? "bw-structure" : "bw-writing") ? "Wait, output JSON" : "Strong opening."
        })
      )
    })
  })
  await tick()
  vi.setSystemTime(Date.now() + 60000)
  await tick()
  await tick()
  vi.setSystemTime(Date.now() + 60000)
  await tick()
  expect(requests).toBe(2)
  const result = await call({ action: "evaluations", after: 0 })
  const submissions = external.mock.calls.filter(([url]) => url.includes("/otel/")).map(([, init]) => String(init.body))
  expect(submissions).toHaveLength(2)
  expect(submissions[1]).toContain("merchant-kit.blog-writer.recheck")
  expect(submissions[1]).toContain("|bw-structure|")
  expect(submissions[1]).not.toContain("bw-writing")
  expect(result.replay).toMatchObject([
    {
      state: "done",
      assessment: { complete: true, missing: [] },
      priorFeedback: [{ missing: ["bw-structure"] }],
      feedback: { expected: ["bw-structure"], missing: [], unresolved: [], grades: [{ name: "bw-structure" }] }
    }
  ])
  expect((await call()).workspace.jobs.find((j) => j.kind === "scores")?.scores).toHaveLength(6)
})
it("collects a delivered article's grades after a lost answer request, without reporting an uncapped pass or charging twice", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  const { call, env, external, settings, tick } = await setup()
  await call({ action: "settings", settings: { ...settings, automation: true } })
  const row = await workspace(env, shop)
  if (!row || !env.BLOG_CONTENT) {
    throw new Error("No workspace")
  }
  const ctx = { row, env, bucket: env.BLOG_CONTENT }
  const score = enqueue(row.manifest, "scores", "draft", "A museum visit", "test")
  score.trace = "test-trace"
  score.span = "test-span"
  score.scope = "article"
  score.draftStage = "final"
  score.input = (
    await put(ctx, {
      name: "blog-writer/polish",
      version: 3,
      start: 1,
      end: 2,
      settings: {},
      input: {
        brief: { focus: "What does admission include?", commission: "hidden direction" },
        sources: [],
        critiques: ["secret critique"]
      },
      output: {
        title: "A museum visit",
        bodyHtml: "<p>Entry is free.</p>",
        excerpt: "Visiting",
        claims: ["private claim"],
        openQuestions: ["private question"]
      }
    })
  ).key
  await commit(ctx)
  external.mockImplementation(async (address) => {
    if (address.includes("/otel/")) {
      return Response.json({})
    }
    if (address.includes("/v2/prompts/")) {
      return testPrompt("blog-writer/review/answer", {})
    }
    if (address.includes("openrouter.ai")) {
      throw new Error("lost response")
    }
    if (address.includes("/v2/observations")) {
      return Response.json({ data: [], meta: {} })
    }
    if (address.includes("/v3/scores")) {
      return Response.json({
        meta: {},
        data: articleChecks.map((name) => ({
          name,
          source: "EVAL",
          subject: { traceId: score.trace, id: score.span },
          value: 9,
          comment: "Clear opening."
        }))
      })
    }
    throw new Error("Unexpected request")
  })
  await tick()
  vi.setSystemTime(Date.now() + 60000)
  await tick()
  const saved = await call({ action: "evaluations", after: 0 })
  expect(saved.replay).toMatchObject([
    {
      state: "failed",
      assessment: { complete: false, answerPending: true },
      feedback: { missing: [] },
      run: { output: { claims: ["private claim"] } }
    }
  ])
  const job = (await call()).workspace.jobs.find((j) => j.id === score.id)
  expect(job?.reason).toBe("uncertain")
  expect(job?.scores).toBeUndefined()
  await call({ action: "retry", id: score.id }, 409)
  expect(external.mock.calls.filter(([u]) => u.includes("openrouter.ai"))).toHaveLength(1)
  const submissions = external.mock.calls.filter(([u]) => u.includes("/otel/")).map(([, o]) => String(o.body))
  expect(submissions).toHaveLength(1)
  expect(submissions[0]).toContain("What does admission include?")
  expect(submissions[0]).toContain("Entry is free.")
  expect(submissions[0]).not.toMatch(/private claim|private question|secret critique|hidden direction/u)
})
it("uses the comparison with the original before revising, with no author notes in the comparison", async () => {
  const { env } = await setup()
  const row = await workspace(env, shop)
  if (!row || !env.BLOG_CONTENT) {
    throw new Error("No workspace")
  }
  const ctx = { row, env, bucket: env.BLOG_CONTENT }
  const job = enqueue(row.manifest, "draft", "idea", "Museum access", "test")
  job.editorial = { angles: ["Arrival"], focus: "Wheelchair access" }
  const pin: Evidence = {
    id: "a",
    kind: "feed",
    source: "archive",
    url: "https://museum.example/doors",
    title: "Museum doors",
    version: "1",
    excerpt: "Use the west door."
  }
  expect(draftWorkflow(ctx, job, [], false)).not.toContain("review/comparison")
  job.workflow = draftWorkflow(ctx, job, [pin], false)
  const plan = {
    brief: { focus: "Where do I enter?", commission: "private" },
    sources: [{ id: "R1", kind: "evidence", text: pin.excerpt }]
  }
  const piece = { title: "Accessible doors", bodyHtml: "<p>Use the west door.</p>", excerpt: "Doors" }
  const comparison = {
    sourceId: "R1",
    assessment: "The original gives the same directions.",
    action: "Explain how to find the west entrance.",
    verdict: "similar"
  }
  const outputs: Record<string, unknown> = {
    "planning/synthesis": { insights: [], gaps: [] },
    draft: { ...piece, claims: [], openQuestions: ["hidden"] },
    "review/comparison": comparison
  }
  job.snapshots = []
  for (const name of job.workflow.slice(0, job.workflow.indexOf("review/comparison"))) {
    job.snapshots.push((await put(ctx, { output: outputs[name] ?? {} })).key)
  }
  const submission = await editorialInput(ctx, job, "review/comparison", plan, [])
  expect(submission.article).toEqual(piece)
  expect(submission.brief).not.toHaveProperty("commission")
  job.snapshots.push((await put(ctx, { output: comparison })).key)
  const reader = await editorialInput(ctx, job, "planning/reader", plan, [])
  expect(reader).toMatchObject({ critiques: { comparison: { sourceId: "R1", action: comparison.action } } })
  job.snapshots.push((await put(ctx, { output: { summary: "Lead with directions." } })).key)
  expect(await editorialInput(ctx, job, "polish", plan, [])).toMatchObject({
    critiques: { comparison: { action: comparison.action }, reader: { summary: "Lead with directions." } }
  })
})
it("honors the publisher's retry time and resumes a temporarily busy sitemap", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  const { env, call, external, tick, messages } = await setup()
  const pending: Parameters<ArchiveQueue["sendBatch"]>[0] = []
  env.BLOG_FETCH = {
    async sendBatch(rows) {
      pending.push(...rows)
    }
  }
  env.BLOG_CLEAN = env.BLOG_FETCH
  env.BLOG_EMBED = env.BLOG_FETCH
  env.BLOG_AI = { run: vi.fn<NonNullable<Env["BLOG_AI"]>["run"]>() }
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
  const retry = Date.now() + 900000
  external.mockResolvedValueOnce(
    new Response("private", { status: 429, headers: { "Retry-After": new Date(retry).toUTCString() } })
  )
  external.mockResolvedValueOnce(new Response("User-agent: *"))
  for (let i = 0; i < 4; i++) {
    external.mockResolvedValueOnce(new Response("private", { status: 503, headers: { "Retry-After": "360" } }))
  }
  external.mockResolvedValueOnce(new Response("<urlset><url><loc>/story</loc></url></urlset>"))
  await call({ action: "connect", kind: "feed", archive: true, url, rights: true, cadence: "weekly" })
  await tick()
  expect((await workspace(env, shop))?.manifest.jobs[0]).toMatchObject({
    state: "waiting",
    diagnostic: { problem: "Publication HTTP 429" },
    due: retry
  })
  vi.setSystemTime(retry - 1)
  await dispatchBlog(env, Date.now())
  expect(messages).toHaveLength(0)
  vi.setSystemTime(retry)
  await tick()
  for (let i = 0; i < 4; i++) {
    expect(pending).toHaveLength(1)
    await consumeArchive(env, pending.splice(0, 1)[0].body)
    vi.setSystemTime(Date.now() + 299000)
    await tick()
    expect(pending).toHaveLength(0)
    vi.setSystemTime(Date.now() + 61000)
    await tick()
  }
  expect(warn).toHaveBeenLastCalledWith("Publication refresh deferred", { mode: "map", status: 503, wait: 360 })
  expect(pending).toHaveLength(1)
  await consumeArchive(env, pending.splice(0, 1)[0].body)
  expect(pending).toHaveLength(1)
  expect(external).toHaveBeenCalledTimes(7)
})

it.each(["headlines", "localized"])("imports newly published %s articles at the weekly deadline", async (mode) => {
  vi.useFakeTimers({ toFake: ["Date"] })
  const { env, call, external, tick, messages } = await setup()
  const pending: Parameters<ArchiveQueue["sendBatch"]>[0] = []
  const queue: ArchiveQueue = {
    async sendBatch(rows) {
      pending.push(...rows)
    }
  }
  env.BLOG_FETCH = queue
  env.BLOG_CLEAN = queue
  env.BLOG_EMBED = queue
  const run = vi.fn<NonNullable<Env["BLOG_AI"]>["run"]>(async (_model, params) => ({
    data: params.text.map(() => Array<number>(1024).fill(1))
  }))
  env.BLOG_AI = { run }
  const localized = mode === "localized"
  const suffix = localized ? "?lang=en_us" : ""
  const posts = ["spring"]
  const fetched: string[] = []
  external.mockImplementation(async (address) => {
    if (address === "https://journal.example/robots.txt" + suffix) {
      return new Response("Disallow: /posts/private")
    }
    if (address === url) {
      const names = [...posts, "private"]
      if (localized) {
        const entries = [...names, "tag/fruit", "excluded"].map(
          (name) => "<url><loc>/posts/" + name + "</loc><lastmod>2026-01-01</lastmod></url>"
        )
        return new Response("<urlset>" + entries.join("") + "</urlset>")
      }
      const cards = names.map((name) => '<div class="blogPost"><h1><a href="/posts/' + name + '">Post</a></h1></div>')
      return new Response('<!doctype html><nav><a href="/posts/shop">Store</a></nav>' + cards.join(""), {
        headers: { "Content-Type": "text/html" }
      })
    }
    fetched.push(address)
    const canonical = new URL(address).pathname
    const copy = "We measured the height of each sapling and recorded the date of the first blossoms in our orchard. "
    return new Response(
      '<link rel="canonical" href="' +
        canonical +
        '"><h1>429 Too Many Requests</h1><article><h1>Orchard ' +
        canonical +
        "</h1><p>" +
        copy.repeat(3) +
        "</p></article>",
      { headers: { "Content-Type": "text/html" } }
    )
  })
  await call({
    action: "connect",
    kind: "feed",
    archive: true,
    url,
    prefix: "/posts/",
    rights: true,
    cadence: "weekly"
  })
  const row = await workspace(env, shop)
  if (!row || !env.BLOG_CONTENT) {
    throw new Error("Missing publication")
  }
  row.manifest.sources[0].publication = localized
    ? { language: "en_us", directChildren: true, excludedPaths: ["/posts/excluded"] }
    : { headlines: true }
  await commit({ env, row, bucket: env.BLOG_CONTENT })
  async function refresh() {
    await tick()
    for (let n = 0; pending.length && n < 12; n++) {
      for (const message of pending.splice(0)) {
        await consumeArchive(env, message.body)
      }
    }
    expect(pending).toHaveLength(0)
    vi.setSystemTime(Date.now() + 61000)
    await tick()
    return (await call()).workspace.sources[0]
  }
  const first = await refresh()
  expect(first).toMatchObject({ count: 1, completed: Date.now() })
  posts.push("summer")
  vi.setSystemTime(Date.now() + 7 * 86400000 - 1)
  await dispatchBlog(env, Date.now())
  expect(messages).toHaveLength(0)
  vi.setSystemTime(Date.now() + 1)
  expect(await refresh()).toMatchObject({ count: 2, completed: Date.now() })
  expect(fetched).toEqual(posts.map((name) => "https://journal.example/posts/" + name + suffix))
  expect(run).toHaveBeenCalledTimes(2)
  const items = await call({ action: "inspect", id: first.id })
  expect(items.inspection?.items.map((item) => item.title).sort()).toEqual([
    "Orchard /posts/spring",
    "Orchard /posts/summer"
  ])
})

it("keeps headline discovery within approved article links and verifies language variants", () => {
  const seed = new URL(url)
  const html = [
    '<article><h2><a href="https://other.example/post">Outside</a></h2></article>',
    '<a class="blog-item" href="/inside"><h2>Card</h2></a>',
    '<div class="blog-box"><h3><a href="/nested">Card</a></h3></div>',
    '<article><h2><a rel="nofollow" href="/blocked">Blocked</a></h2></article>',
    '<article><h2><a href="/story">Story</a></h2><a href="/products">Shop</a></article>'
  ].join("")
  expect(() => locations(html, seed, "/", "")).toThrow("format")
  expect(locations(html, seed, "/", "", { headlines: true }).items).toEqual([
    { kind: "page", url: "https://journal.example/inside" },
    { kind: "page", url: "https://journal.example/nested" },
    { kind: "page", url: "https://journal.example/story" }
  ])
  expect(() => locations('<meta name="robots" content="nofollow">' + html, seed, "/", "", { headlines: true })).toThrow(
    "restricted"
  )
  expect(() => extractArticle(html, seed, true)).toThrow("canonical")
  expect(() => extractArticle('<link rel="canonical" href="/different">' + html, seed, true)).toThrow("canonical")
})

it("follows same-host nested sitemaps once, fans out, verifies ownership and reuses unchanged embeddings", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  const { env, call, external, tick, settings, objects } = await setup()
  const pending: Parameters<ArchiveQueue["sendBatch"]>[0] = []
  const queue: ArchiveQueue = {
    async sendBatch(rows) {
      pending.push(...rows)
    }
  }
  env.BLOG_FETCH = queue
  env.BLOG_CLEAN = queue
  env.BLOG_EMBED = queue
  const run = vi.fn<NonNullable<Env["BLOG_AI"]>["run"]>(async (_model: string, p: { text: string[] }) => ({
    data: p.text.map(() => Array<number>(1024).fill(1))
  }))
  env.BLOG_AI = { run }
  const root = "https://journal.example/"
  const text =
    "Rain in late spring gave the trees another chance to put out leaves. The gardeners kept track of the new growth every morning."
  const page =
    "<html><body><nav>Cart</nav><article><header><h1>Local orchard</h1></header><p>" +
    text +
    "</p><div class='advertisement'>Buy now</div><p>" +
    text +
    "</p><footer>Related links</footer></article></body></html>"
  const pages = Array.from(
    { length: 155 },
    (_, i) => "<url><loc>/stories/" + i + "</loc><lastmod>2025-02-22</lastmod></url>"
  ).join("")
  external.mockImplementation(async (address) => {
    if (address === root + "robots.txt") {
      return new Response("User-agent: *\nDisallow: /stories/private")
    }
    if (address === url) {
      return new Response(
        "<sitemapindex><sitemap><loc>/nested</loc></sitemap><sitemap><loc>https://other.example/map</loc></sitemap></sitemapindex>",
        { headers: { "X-Robots-Tag": "noindex, follow" } }
      )
    }
    if (address === root + "nested") {
      return new Response(
        "<urlset>" +
          pages +
          "<url><loc>/stories/0?utm_source=test</loc></url><url><loc>/stories/private</loc></url><url><loc>/shop</loc></url></urlset>"
      )
    }
    if (/^https:\/\/journal\.example\/stories\/\d+$/u.test(address)) {
      return new Response(page, { headers: { "Content-Type": "text/html" } })
    }
    throw new Error("Unexpected URL")
  })
  await call({ action: "settings", settings })
  const form = { kind: "feed", url, archive: true, prefix: "/stories/", rights: true, cadence: "manual" }
  expect((await call({ action: "preview", ...form })).results).toHaveLength(1)
  const { workspace: space } = await call({ action: "connect", ...form })
  const id = space.sources[0].id
  expect(space.sources[0]).not.toHaveProperty("owner")
  async function drain() {
    const first = pending[0].body
    await consumeArchive(env, first)
    await consumeArchive(env, first)
    pending.shift()
    let peak = 0
    for (let i = 0; i < 200 && pending.length; i++) {
      peak = Math.max(peak, pending.length)
      await Promise.all(pending.splice(0, 6).map((m) => consumeArchive(env, m.body)))
    }
    expect(pending).toHaveLength(0)
    vi.setSystemTime(Date.now() + 61000)
    await tick()
    return peak
  }
  await tick()
  expect(await drain()).toBeGreaterThan(10)
  expect(run).toHaveBeenCalledTimes(155)
  const inspect = { action: "inspect", id, after: "", filter: "", sample: "" }
  const { inspection } = await call(inspect)
  expect(inspection?.stats).toMatchObject({ ready: 155, queued: 0, maps: 2, cached: 155 })
  expect(inspection?.items).toHaveLength(12)
  const sample = inspection?.items[0].id
  const preview = await call({ ...inspect, sample })
  expect(preview.inspection?.sample?.clean).toContain(text)
  expect(preview.inspection?.sample?.clean).not.toContain("Buy now")
  expect((await call({ ...inspect, after: inspection?.next })).inspection?.items[0].id).not.toBe(sample)
  await call(inspect, 409, otherShop)
  const tenant = await workspace(env, shop)
  const payload = JSON.parse([...objects].find(([key]) => key.endsWith(".vector"))?.[1] ?? "{}")
  expect(payload.metadata).toMatchObject({
    installation: tenant?.installation,
    source: id,
    owner: tenant?.manifest.sources[0].owner
  })
  expect(payload.values).toHaveLength(1024)
  const upsert = vi.fn<NonNullable<Env["BLOG_VECTORS"]>["upsert"]>(async () => ({}))
  const query = vi.fn<NonNullable<Env["BLOG_VECTORS"]>["query"]>(async () => ({ matches: [] }))
  env.BLOG_VECTORS = { upsert, query, deleteByIds: async () => ({}) }
  await call({ action: "refresh", id })
  await tick()
  await drain()
  expect(run).toHaveBeenCalledTimes(155)
  expect(upsert).toHaveBeenCalledTimes(155)
  expect(upsert).toHaveBeenCalledWith([expect.objectContaining({ id: payload.id, namespace: tenant?.installation })])
  expect((await call({ action: "search", term: "tree" })).results?.[0].title).toBe("Local orchard")
  expect((await call({ action: "search", term: "tree" }, 200, otherShop)).results).toEqual([])
  const row = await workspace(env, shop)
  if (!row || !env.BLOG_CONTENT) {
    throw new Error("Missing context")
  }
  const ctx = { env, bucket: env.BLOG_CONTENT, row }
  const request = { ...row.manifest.jobs[0], kind: "ideas" as const, title: "Growing pears" }
  const scout = { ...request, title: "" }
  const discovery = enqueue(row.manifest, "ideas", "first-batch", "", "test")
  row.manifest.settings.automation = true
  discovery.settings = row.manifest.settings
  freezeStrategy(discovery, row.manifest.settings, {
    ideas: { preset: "editorial" },
    writing: { research: "existing", productLinks: "off" }
  })
  const signals = { products: ["Pear basket"], searches: [{ term: "local orchard", gap: "How do I judge ripeness?" }] }
  expect(await planningSignals(ctx, discovery, signals.searches)).toBeUndefined()
  discovery.input = (await put(ctx, { count: 5, instruction: "", passage: "" })).key
  const pitches = {
    ideas: ["Spring", "Harvest"].map((title) => ({
      title,
      question: title + " choices",
      reader: "Growers",
      sourceIds: ["R1"],
      angle: "Compare seasons",
      readerBenefit: "Plan the orchard",
      overlap: "",
      searchTerm: ""
    })),
    gaps: []
  }
  const grades = {
    assessments: ["P1", "P2"].map((id, i) => ({
      id,
      verdict: "accept",
      sourceId: "R1",
      readerValue: i ? "9" : "6",
      sourceDepth: "8",
      originality: "8",
      intent: "0",
      reason: "A useful perspective",
      productRelevance: "0",
      productId: "",
      productQuote: "",
      productBenefit: "",
      relatedReading: "0",
      readingId: "",
      readingQuote: "",
      readingBenefit: ""
    }))
  }
  const choices = [{ id: "D1", terms: "tree" }]
  const promptFor = (step: string) =>
    Response.json({
      name: "blog-writer/planning/" + step,
      version: 1,
      prompt: [{ role: "user", content: "{{articles}} {{coverage}}" }],
      config: {
        contract: "merchant-kit.write.1",
        max_tokens: 1200,
        temperature: 0,
        responseSchema: responseShape({ choices })
      }
    })
  external
    .mockResolvedValueOnce(promptFor("discover"))
    .mockResolvedValueOnce(testPrompt("blog-writer/planning/candidates", pitches))
    .mockResolvedValueOnce(testPrompt("blog-writer/planning/assess", grades))
    .mockResolvedValueOnce(
      Response.json({
        model: "astra",
        usage: { cost: 0.01 },
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ choices }) } }]
      })
    )
    .mockResolvedValueOnce(Response.json({}))
  await expect(processModel(ctx, discovery, async () => Promise.resolve())).resolves.toBe(false)
  expect(discovery.inspiration).toMatchObject([{ title: "Local orchard" }])
  const savedDiscovery = JSON.parse(objects.get(row.installation + "/" + discovery.snapshots?.[0]) ?? "{}")
  expect(savedDiscovery.input.articles).toMatchObject([{ id: "D1" }])
  // The uniform archive fixture above would make all pitch vectors identical.
  run.mockImplementation(async (_model, p) => ({
    data: p.text.map((text) => Array<number>(1024).fill(/harvest/iu.test(text) ? -1 : 1))
  }))
  for (const output of [pitches, grades]) {
    const name = "ideas" in output ? "planning/candidates" : "planning/assess"
    external
      .mockResolvedValueOnce(testPrompt("blog-writer/" + name, output))
      .mockResolvedValueOnce(
        Response.json({
          model: "test",
          usage: { cost: 0.01 },
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify(output) } }]
        })
      )
      .mockResolvedValueOnce(Response.json({}))
    expect(await processModel(ctx, discovery, async () => Promise.resolve())).toBe(output === grades)
  }
  expect(row.manifest.ideas[0]).toMatchObject({
    title: "Harvest",
    status: "proposed",
    writing: { productLinks: "off" }
  })
  expect(discovery.recommendation?.id).toBe(row.manifest.ideas[0].id)
  expect(discovery.cost).toBeCloseTo(0.03)
  const result = JSON.parse(objects.get(row.installation + "/" + discovery.result) ?? "{}")
  expect(result.assessment.ranking.rows[0]).toMatchObject({ candidate: "P2", score: 8.5 })
  expect(result.assessment.cards[0].scores.productRelevance).toBeNull()
  row.manifest.ideas = []
  discovery.state = "done"
  const next = enqueue(row.manifest, "ideas", "second-batch", "", "test")
  freezeStrategy(next, row.manifest.settings, { ideas: { preset: "editorial" } })
  await discoveryInput(ctx, next)
  if (!next.input) {
    throw new Error("Missing discovery input")
  }
  const { history } = await read<Instruction>(ctx, next.input)
  expect(history?.recent.map((p) => p.title)).toEqual(["Spring", "Harvest"])
  expect(history?.shown[0].archive).toEqual(["local orchard"])
  const archiveRank = rotation(history, "archive")
  expect(archiveRank("Which berries grow in shade?")).toBeLessThan(archiveRank("Harvest choices for growers"))
  expect(archiveRank("Harvest choices for growers")).toBeLessThan(archiveRank("LOCAL ORCHARD!"))
  // All 155 documents carry the same headline. A different URL isn't new material.
  const requests = external.mock.calls.length
  const embeddings = run.mock.calls.length
  expect(await processModel(ctx, next, async () => Promise.resolve())).toBe(true)
  expect(next.reason).toBe("noSuggestions")
  expect(external).toHaveBeenCalledTimes(requests)
  expect(run).toHaveBeenCalledTimes(embeddings)
  row.manifest.jobs = row.manifest.jobs.filter((item) => item.id !== discovery.id && item.id !== next.id)
  // An available archive alone cannot satisfy a request led by a missing signal.
  for (const preset of ["product", "search"]) {
    const directed = enqueue(row.manifest, "ideas", "focused", "", "test")
    freezeStrategy(directed, row.manifest.settings, { ideas: { preset } })
    await discoveryInput(ctx, directed)
    expect(await processModel(ctx, directed, async () => Promise.resolve())).toBe(true)
    expect(directed.reason).toBe("noSuggestions")
    row.manifest.jobs = row.manifest.jobs.filter((item) => item.id !== directed.id)
  }
  expect(external).toHaveBeenCalledTimes(requests)
  expect(run).toHaveBeenCalledTimes(embeddings)
  const batch = await discover(ctx, scout)
  expect(batch.articles).toEqual([{ id: "D1", title: "Local orchard" }])
  await batch.select([
    { id: "D1", terms: "tree" },
    { id: "D1", terms: "pear" },
    { id: "D5", terms: "pear" }
  ])
  expect(scout.inspiration).toHaveLength(1)
  const refs: Evidence[] = JSON.parse(objects.get(row.installation + "/" + scout.libraryKey) ?? "[]")
  expect((await expandEvidence(ctx, scout, refs))[0].excerpt).toContain(text)
  const owner = row.manifest.sources[0].owner
  row.manifest.sources[0].owner = "another"
  await expect(discover(ctx, scout)).rejects.toThrow("noSuggestions")
  await expect(expandEvidence(ctx, scout, refs)).rejects.toThrow("stale")
  row.manifest.sources[0].owner = owner
  for (let n = 1; n < 64; n++) {
    row.manifest.sources.push({ ...row.manifest.sources[0], id: "extra-" + n })
  }
  expect(await archiveMatches(ctx, "orchard")).toHaveLength(30)
  const matches = upsert.mock.calls.slice(0, 48).map(([[record]]) => ({
    id: record.id,
    metadata: record.metadata,
    score: 0.84
  }))
  query.mockResolvedValueOnce({ matches })
  expect(await archiveMatches(ctx, "similar topic")).toHaveLength(15)
  const match = { id: payload.id, score: 0.88, metadata: payload.metadata }
  query.mockResolvedValueOnce({ matches: [match] })
  expect((await inspiration(ctx, request, []))[0].material.similarity).toBe(0.88)
  expect(query).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({ namespace: row.installation }))
  for (const field of ["installation", "owner", "source", "version"]) {
    query.mockResolvedValueOnce({ matches: [{ ...match, metadata: { ...match.metadata, [field]: "other" } }] })
    expect((await inspiration(ctx, request, []))[0].material.similarity).toBe(1)
  }
  query.mockRejectedValueOnce(new Error("Vectorize unavailable"))
  expect((await inspiration(ctx, request, []))[0].material.similarity).toBe(1)
  const hits = await inspiration(ctx, request, [])
  expect(hits).toHaveLength(1)
  expect(hits[0].material).toMatchObject({ kind: "background", id: "B1", similarity: 1 })
  expect(hits[0].material.text).toContain(text)
  const use = { strength: "Specific orchard observations", addition: "Assess the effect on ripe pears." }
  const quote = hits[0].excerpts[0].slice(0, 60)
  const chosen = { ...request }
  await selectLibrary(
    ctx,
    chosen,
    hits,
    [
      { id: "B1", quote: "Fabricated text that never appeared in this article", ...use },
      { id: "B7", quote, ...use }
    ],
    3
  )
  expect(chosen.library).toEqual([])
  await selectLibrary(
    ctx,
    chosen,
    hits,
    [
      { id: "B1", quote, ...use },
      { id: "B1", quote, ...use }
    ],
    3
  )
  expect(chosen.library).toMatchObject([{ ...use, title: "Local orchard" }])
  const saved = JSON.parse(objects.get(row.installation + "/" + chosen.libraryKey) ?? "[]")
  expect((await archiveMatches(ctx, "", saved)).map((r) => r.match)).toEqual(saved)
  expect(saved).toHaveLength(1)
  const verdict = {
    sourceId: "R1",
    verdict: "similar",
    assessment: "Both cover the same orchard.",
    action: "Explain a practical difference."
  }
  expect(comparePassage(verdict, saved)).toMatchObject({ title: "Local orchard", verdict: "similar" })
  expect(() => comparePassage({ ...verdict, sourceId: "R2" }, saved)).toThrow("stale")
  expect(() => comparePassage({ ...verdict, verdict: "paid" }, saved)).toThrow("invalid")
  const candidate = { title: "Harvest", bodyHtml: "<p>" + text + "</p>", excerpt: "", claims: [], openQuestions: [] }
  expect(() => checkCandidate(candidate, [hits[0].material])).toThrow("Copied background")
  expect(() => checkCandidate(candidate, [{ kind: "evidence", archive: true, id: "R1", text }])).toThrow(
    "Copied background"
  )
  const supported = {
    ...candidate,
    bodyHtml: "<p>Inspect a pear.</p>",
    claims: [{ excerpt: "Inspect a pear.", sourceIds: ["R1"] }]
  }
  expect(checkCandidate(supported, [{ kind: "evidence", archive: true, id: "R1", text }]).claims).toBe(1)
  run.mockResolvedValueOnce({ data: [Array<number>(1024).fill(-1)] })
  expect(await inspiration(ctx, { ...request, title: "An unrelated topic" }, [])).toEqual([])
  row.manifest.sources[0].owner = "unrelated"
  expect(await archiveMatches(ctx, "", saved)).toEqual([])
  expect(await inspiration(ctx, request, [])).toEqual([])
  await call({ action: "disconnect", id })
  expect((await call({ action: "search", term: "tree" })).results).toEqual([])
  await pauseBlog(env, shop)
  await eraseBlog(env, shop)
  expect(objects.size).toBe(0)
}, 30000)
it("recognizes encoded international permalinks without following another canonical page", () => {
  const html = '<head><link rel="canonical" href="/Café/"></head><body><article>Story</article></body>'
  expect(() => extractArticle(html, new URL("https://journal.example/Caf%c3%a9/"))).not.toThrow()
  expect(() => extractArticle(html, new URL("https://journal.example/caf%c3%a9/"))).toThrow("canonical")
  expect(() => extractArticle(html, new URL("https://journal.example/another/"))).toThrow("canonical")
})
it("reads the public article inside a newsletter without the discussion and signup prompts", () => {
  const copy = "The museum reopened to visitors on Sunday. Its new collection includes local artists. ".repeat(2)
  const html =
    '<html><body><h1>Opening day</h1><article class="newsletter-post"><div class="body markup"><p>' +
    copy +
    "</p><p>" +
    copy +
    "</p></div></article><div>Discussion about this post</div></body></html>"
  const page = extractArticle(html, new URL("https://journal.example/opening"))
  expect(page.status).toBe("clean")
  expect(page.blocks).toEqual([copy.trim(), copy.trim()])
})
it("separates editorial text from listings and rejects invalid cleanup spans", () => {
  const page = new URL("https://journal.example/story")
  const text =
    "The market had opened early and there were still a few fresh pears left on the counter beside the painted wooden sign."
  const input =
    "<html><meta property='og:type' content='article'><body class='no-sidebar'><nav>Shop</nav><h1 class='site-title'>Brand</h1><h1 class='entry-title'>Pears</h1><div class='post_content'><p>" +
    text +
    "</p><p>" +
    text +
    "</p><div class='sharedaddy'>Share this</div></div><article>Other story</article><article>Another story</article></body></html>"
  expect(extractArticle(input, page)).toMatchObject({ title: "Pears", status: "clean", blocks: [text, text] })
  expect(extractArticle("<main><article>A</article><article>B</article></main>", page).status).toBe("listing")
  expect(() => extractArticle("<meta name='robots' content='noindex'>", page)).toThrow("restricted")
  expect(selectedBlocks(["Ad", text, "Subscribe"], { status: "article", ranges: ["1-1"] })).toBe(text)
  for (const ranges of [["0-1", "1-2"], ["0-7"], ["2-1"], ["rephrase"]]) {
    expect(() => selectedBlocks([text, text, text], { status: "article", ranges })).toThrow("uncertain")
  }
  expect(parsePolicy("User-agent: *\nCrawl-delay: 10").delay).toBe(10)
  const { rules: policy } = parsePolicy("User-agent: *\nDisallow: /sto*\nAllow: /story$")
  expect(permittedPath(page, policy)).toBe(true)
  expect(permittedPath(new URL("/store", page), policy)).toBe(false)
  const feed =
    "<?xml version='1.0'?><rss><channel><item><link>https://journal.example/articles/test</link></item></channel></rss>"
  expect(locations(feed, page, "/articles/", "").items).toHaveLength(1)
  expect(() => locations("<!DOCTYPE url><urlset/>", page, "/", "")).toThrow("format")
})

it("keeps the anchor and finds distinct relevant passages within a fixed text budget", () => {
  const article = "Text ".repeat(410) + "the pinned sentence" + "blank ".repeat(500) + "A second finding about pollen."
  const excerpt = contextPassages(article, "the pinned sentence", "pollen", 1500)
  expect(excerpt.length).toBeLessThanOrEqual(1500)
  expect(excerpt).toContain("the pinned sentence")
  expect(excerpt).toContain("second finding")
  expect(() => contextPassages(article, "unknown", "", 4000)).toThrow("stale")
})
it("counts one real grader charge per execution and ignores other observations", async () => {
  const observation = {
    environment: "langfuse-llm-as-a-judge",
    totalCost: 0.023,
    metadata: { target_trace_id: "t", target_observation_id: "o", job_execution_id: "one" }
  }
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ data: [observation, { ...observation, environment: "default" }], meta: { cursor: "more" } })
      )
      .mockResolvedValueOnce(
        Response.json({
          data: [
            observation,
            {
              ...observation,
              metadata: { ...observation.metadata, target_observation_id: "other", job_execution_id: "two" }
            },
            {
              ...observation,
              totalCost: null,
              level: "ERROR",
              name: "Execute evaluator: bw-grounding",
              statusMessage: "Operation aborted due to timeout"
            }
          ],
          meta: {}
        })
      )
  )
  expect(await gradingCharges({ publicKey: "p", secretKey: "s" }, "t", "o")).toEqual({
    complete: false,
    timedOut: ["bw-grounding"],
    charges: [{ id: "one", usd: 0.023 }]
  })
})
it("collects late grading costs without reopening the evaluation or changing its finish time", async () => {
  const { env, tick, external } = await setup()
  const row = await workspace(env, shop)
  if (!row || !env.BLOG_CONTENT) {
    throw new Error("Missing workspace")
  }
  const ctx = { row, env, bucket: env.BLOG_CONTENT }
  const m = row.manifest
  const job = enqueue(m, "scores", "article", "Coffee", "system")
  const finished = Date.now() - 3 * 60000
  const original = { span: "first", expected: ["value", "writing"], scores: [{ value: 9 }] }
  job.trace = "trace"
  job.state = "done"
  job.finished = finished
  job.answerCost = 0.04
  job.cost = 0.14
  job.unpriced = true
  job.snapshots = [(await put(ctx, original)).key]
  job.result = (await put(ctx, { span: "retry", expected: ["value", "writing"] })).key
  job.grading = {
    first: { usd: 0.03, complete: false, retry: false },
    retry: { usd: 0.07, complete: true, retry: true }
  }
  m.settings.automation = false
  expect(nextBillingCheck(m, job)).toBe(Infinity)
  m.settings.automation = true
  expect(nextBillingCheck(m, { ...job, billingChecks: 3 })).toBe(Infinity)
  await commit(ctx)
  const charge = (id: string, totalCost: number) => ({
    environment: "langfuse-llm-as-a-judge",
    totalCost,
    metadata: { target_trace_id: "trace", target_observation_id: "first", job_execution_id: id }
  })
  external.mockResolvedValueOnce(Response.json({ data: [charge("a", 0.03), charge("b", 0.05)], meta: {} }))
  const message = await tick()
  if (message) {
    await consumeBlog(env, message)
  }
  const saved = (await workspace(env, shop))?.manifest.jobs.find((j) => j.id === job.id)
  expect(saved).toMatchObject({ state: "done", finished, unpriced: false, billingChecks: 1 })
  expect(saved?.cost).toBeCloseTo(0.19)
  expect(saved?.result).toBe(job.result)
  expect(await read(ctx, saved?.snapshots?.[0] ?? "")).toMatchObject({ ...original, billing: { complete: true } })
  expect(external).toHaveBeenCalledTimes(1)
  expect(external.mock.calls[0]?.[0]).toContain("v2/observations?")
})
it("measures the full workflow through the last overlapping check and accounts for retries only once", () => {
  const base = {
    state: "done" as const,
    actor: "staff",
    attempts: 1,
    created: 10,
    finished: 30,
    due: 10,
    title: "",
    target: "idea"
  }
  const jobs: Parameters<typeof articleTimings>[0] = [
    { ...base, id: "ideas", kind: "ideas", suggestions: ["idea"], cost: 0.1 },
    { ...base, id: "draft", kind: "draft", created: 35, eligible: 60, finished: 140, cost: 1.2 },
    { ...base, id: "early", kind: "scores", draftStage: "first", parent: "draft", finished: 125, cost: 0.3 },
    {
      ...base,
      id: "late",
      kind: "scores",
      draftStage: "final",
      parent: "draft",
      finished: 198,
      cost: 0.6,
      span: "b",
      grading: { a: { usd: 0.2, complete: true, retry: false }, b: { usd: 0.4, complete: true, retry: true } }
    },
    { ...base, id: "review", kind: "review", parent: "draft", finished: 170, cost: 0.2 },
    { ...base, id: "unrelated", kind: "scores", finished: 300, cost: 12 },
    { ...base, id: "link", kind: "scores", parent: "review", finished: 215, cost: 0.1, state: "waiting" }
  ]
  expect(articleTimings(jobs).get("draft")?.wallMs).toBeUndefined()
  jobs[6].state = "done"
  const result = articleTimings(jobs).get("late")
  expect(result).toMatchObject({
    wallMs: 205,
    discoveryMs: 20,
    waitMs: 30,
    draftMs: 80,
    cost: { partial: false, retries: 0.4 }
  })
  expect(result?.cost.total).toBeCloseTo(2.5)
  jobs[3].unpriced = true
  expect(articleTimings(jobs).get("draft")?.cost.partial).toBe(true)
})
it("reviews unpinned store matches, verifies chosen links live and grades them when saved", async () => {
  const { call, external, tick, settings, syncShopify } = await setup()
  await call({ action: "settings", settings })
  const product = {
    id: "p",
    title: "Field notebook",
    onlineStoreUrl: "https://shop.test/products/field",
    body: "Blank pages"
  }
  const article = {
    id: "a",
    title: "Testing ink",
    handle: "ink",
    blog: { handle: "notes" },
    body: "Choose ink for different paper",
    isPublished: true,
    publishedAt: "2020-01-01"
  }
  const site = { primaryDomain: { url: "https://shop.test" } }
  await syncShopify(product, article)
  const doc = {
    ...draft,
    title: "A notebook for daily drawings",
    body: "<p>Use a Field notebook for sketches. Try testing ink before you draw.</p>"
  }
  const { articleId: id, revisionId: base } = await call({ action: "save", doc })
  await call({ action: "settings", settings: { ...settings, automation: true } })
  const outputs: Record<string, unknown> = {
    "blog-writer/review/claims": { findings: [] },
    "blog-writer/review/writing": { findings: [] },
    "blog-writer/review/links": Object.fromEntries(
      ["relevance", "naturalness", "accuracy", "restraint", "opportunities", "independence"].map((key) => [
        key,
        { score: "8", reason: "The links are useful." }
      ])
    ),
    "blog-writer/recommendations/commercial-crosslinks": {
      recommendations: [{ candidateId: "R1", anchor: "Field notebook", benefit: "Inspect the paper." }]
    },
    "blog-writer/recommendations/further-reading": {
      recommendations: [{ candidateId: "R2", anchor: "testing ink", benefit: "See how to test an ink." }]
    }
  }
  external.mockImplementation(async (address, init) => {
    if (address.includes("/v2/prompts/")) {
      const name = decodeURIComponent(address.split("/v2/prompts/")[1].split("?")[0])
      return testPrompt(name, outputs[name])
    }
    if (address.includes("openrouter.ai")) {
      const content: string = JSON.parse(String(init.body)).messages[0].content
      return Response.json({
        model: "model",
        usage: { cost: 0.001 },
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify(outputs[content.split(" ")[0]]) } }]
      })
    }
    return Response.json({})
  })
  await call({ action: "assist", kind: "review", id, base, instruction: "", passage: "" })
  for (let i = 0; i < 8; i++) {
    if ((await call()).workspace.jobs.find((j) => j.kind === "review")?.state === "done") {
      break
    }
    await tick()
  }
  const state = (await call()).workspace
  expect(state.jobs.find((job) => job.kind === "review")?.scores).toHaveLength(6)
  const results = state.articles[0].history[0].review ?? []
  expect(results.map((item) => item.target?.title)).toEqual(["Field notebook", "Testing ink"])
  expect((await call({ action: "open", id, revision: base })).document?.pins).toEqual([])
  const selection = { action: "links", id, base, evaluations: [results[0].evaluation] }
  external.mockResolvedValueOnce(Response.json({ data: { shop: site, node: null } }))
  await call(selection, 409)
  external.mockResolvedValueOnce(Response.json({ data: { shop: site, node: product } }))
  await call(selection)
  const next = await call({
    action: "save",
    id,
    base,
    doc: { ...doc, body: '<p>Use a <a href="https://shop.test/products/field">Field notebook</a> for sketches.</p>' }
  })
  for (let i = 0; i < 5; i++) {
    if ((await call()).workspace.jobs.some((j) => j.revision === next.revisionId && j.link?.mode === "saved")) {
      break
    }
    await tick()
  }
  expect((await call()).workspace.jobs).toContainEqual(
    expect.objectContaining({
      revision: next.revisionId,
      link: { mode: "saved", kind: "products", anchor: "Field notebook" }
    })
  )
})

it("freezes shop, brief and one-off preferences separately and replays a private batch without a model call", async () => {
  const { call, env, settings, external } = await setup()
  await call({
    action: "settings",
    settings: {
      ...settings,
      automation: true,
      strategy: { ideas: { preset: "search" }, writing: { depth: "inDepth" } }
    }
  })
  const { workspace: state } = await call({
    action: "idea",
    idea: {
      title: "Tending indoor plants",
      brief: "Watering guide",
      outline: "",
      question: "How often?",
      status: "approved",
      writing: { productLinks: "off" }
    }
  })
  const idea = state.ideas[0]
  expect(idea.writing).toMatchObject({ depth: "inDepth", productLinks: "off" })
  await call(
    {
      action: "plan",
      items: [{ id: idea.id, kind: "draft", strategy: { writing: { approach: "comparison", unknown: true } } }]
    },
    409
  )
  await call({
    action: "plan",
    items: [{ id: idea.id, kind: "draft", strategy: { writing: { approach: "comparison" } } }]
  })
  await call({
    action: "settings",
    settings: {
      ...settings,
      automation: true,
      strategy: { ideas: { preset: "product" }, writing: { depth: "concise" } }
    }
  })
  const row = await workspace(env, shop)
  if (!row || !env.BLOG_CONTENT) {
    throw new Error("No workspace")
  }
  expect(row.manifest.jobs[0].settings?.strategy).toMatchObject({
    ideas: { preset: "search" },
    writing: { depth: "inDepth", productLinks: "off", approach: "comparison" }
  })
  expect(row.manifest.ideas[0].writing?.approach).toBe("editorial")
  expect((await call(undefined, 200, otherShop)).workspace.settings.strategy).toBeUndefined()
  const ctx = { row, env, bucket: env.BLOG_CONTENT }
  const job = enqueue(row.manifest, "ideas", "batch", "", "actor")
  freezeStrategy(job, row.manifest.settings)
  job.result = (
    await put(ctx, {
      assessment: {
        rubric: 1,
        cards: [
          {
            candidate: "P1",
            id: "story",
            eligible: true,
            scores: {
              readerValue: 9,
              sourceDepth: 8,
              originality: 10,
              productRelevance: null,
              relatedReading: null,
              searchOpportunity: null
            }
          }
        ]
      }
    })
  ).key
  await commit(ctx)
  const version = (await workspace(env, shop))?.version
  const result = await call({ action: "replay", id: job.id, strategy: { ideas: { preset: "editorial" } } })
  expect(result.replay).toMatchObject({ ranking: { winner: "story", rows: [{ score: 9 }] } })
  expect((await workspace(env, shop))?.version).toBe(version)
  expect(external).not.toHaveBeenCalled()
  await call({ action: "replay", id: job.id, strategy: { ideas: { preset: "editorial" } } }, 409, otherShop)
})

it("gathers product evidence by search intent and skips search, catalog and paid research for editorial discovery", async () => {
  const { env, call, external, settings, syncShopify } = await setup()
  await call({ action: "settings", settings })
  await syncShopify({ id: "p", title: "Sketchbook", onlineStoreUrl: "https://shop.test/book", body: "Plain sheets" })
  const row = await workspace(env, shop)
  if (!row || !env.BLOG_CONTENT) {
    throw new Error("Missing workspace")
  }
  const ctx = { row, bucket: env.BLOG_CONTENT, env }
  const products = row.manifest.sources[0]
  const catalog = ["Paper notebook", "Travel notebook", "Desk lamp A", "Desk lamp B", "Ink bottle"].map((title, i) => ({
    title,
    id: String(i),
    source: products.id,
    kind: "products",
    version: "v",
    text: "Details for " + title,
    url: "https://shop.test/" + i
  }))
  products.index = (await put(ctx, catalog)).key
  products.catalog = undefined
  const archive = (
    await put(ctx, [{ title: "Drawing", url: "https://example.org/drawing", source: "guide", kind: "feed" }])
  ).key
  const terms = [
    { term: "ink bottle", gap: "" },
    { term: "desk lamp", gap: "" }
  ]
  row.manifest.settings.autoResearch = true
  env.FIRECRAWL_API_KEY = "test"
  external.mockClear()
  for (const preset of ["product", "editorial"]) {
    const job = enqueue(row.manifest, "ideas", "batch", "", "owner")
    freezeStrategy(job, row.manifest.settings, { ideas: { preset }, writing: { research: "existing" } })
    job.libraryKey = archive
    job.storeSources = [products.id]
    job.opportunities = terms
    job.searchDemand = [
      { term: "ink bottle", volume: 10 },
      { term: "desk lamp", volume: 200 }
    ]
    await prepareOpportunities(ctx, job, terms, async () => Promise.resolve())
    const pins = await read<Evidence[]>(ctx, job.libraryKey)
    expect(pins.map((p) => p.title)).toEqual(
      preset === "editorial" ? ["Drawing"] : ["Drawing", "Desk lamp A", "Desk lamp B", "Ink bottle"]
    )
  }
  expect(external).not.toHaveBeenCalled()
})

it("rotates untried terms and products before scouting, including held pitches and their sources", async () => {
  const { env, call, settings, syncShopify, external } = await setup()
  await call({ action: "settings", settings })
  await syncShopify({ id: "p", title: "Paper", onlineStoreUrl: "https://shop.test/book", body: "Plain sheets" })
  const row = await workspace(env, shop)
  if (!row || !env.BLOG_CONTENT) {
    throw new Error("Missing workspace")
  }
  const ctx = { row, env, bucket: env.BLOG_CONTENT }
  const m = row.manifest
  const products = m.sources[0]
  const inventory = ["Paper", "Pen", "Ink"].map((title, i) => ({
    title,
    id: String(i),
    version: "v",
    source: products.id,
    kind: "products" as const,
    text: title + " for travel",
    url: "https://shop.test/" + i
  }))
  products.catalog = undefined
  products.index = (await put(ctx, inventory)).key
  const prior = enqueue(m, "ideas", "prior", "", "owner")
  prior.state = "done"
  prior.libraryKey = (await put(ctx, [inventory[0]])).key
  prior.workflow = ["planning/discover", "planning/candidates"]
  prior.research = { questions: ["How do I paint?"], references: [] }
  const topics = ["watercolour", "drawing", "painting"].map((term) => ({
    term,
    gap: "How do I paint?",
    volume: 10,
    competitorPosition: 3,
    action: "new",
    intent: "editorial"
  }))
  env.BLOG_SEARCH_OPPORTUNITIES = {
    [row.installation]: { language: m.settings.language, market: "US", checked: new Date().toISOString(), topics }
  }
  prior.snapshots = [
    (await put(ctx, { input: { articles: { archive: [], products: ["Paper", "Pen"], searches: topics.slice(0, 2) } } }))
      .key,
    (await put(ctx, { output: { ideas: [{ title: "Held", question: "When to paint?", searchTerm: "WATERCOLOUR!" }] } }))
      .key
  ]
  const job = enqueue(m, "ideas", "new", "", "owner")
  job.storeSources = [products.id]
  m.settings.autoResearch = true
  freezeStrategy(job, m.settings)
  env.FIRECRAWL_API_KEY = "test"
  external.mockClear()
  job.opportunities = await discoveryInput(ctx, job)
  if (!job.input) {
    throw new Error("Missing discovery input")
  }
  const { signals, history } = await read<Instruction>(ctx, job.input)
  expect(signals?.products).toEqual(["Ink", "Pen"])
  expect(signals?.searches.map((s) => s.term)).toEqual(["painting", "drawing"])
  expect(unusedMaterial(history)({ ...inventory[0], version: "edited" })).toBe(true)
  const source = {
    kind: "feed",
    source: "publisher",
    id: "new",
    version: "one",
    title: "Sketch",
    url: "https://example.org/sketch",
    excerpt: "Sketch"
  }
  job.libraryKey = (await put(ctx, [source])).key
  await prepareOpportunities(ctx, job, job.opportunities, async () => Promise.resolve(), history)
  // Products may be discovery leads but need relevant text before they can become supporting evidence.
  expect((await read<Evidence[]>(ctx, job.libraryKey)).map((p) => p.title)).toEqual(["Sketch"])
  expect(external).not.toHaveBeenCalled()
})

it("keeps reviewed search gaps scoped to one installation, language, intent and month", async () => {
  const { call, env, settings, syncShopify } = await setup()
  await call({ action: "settings", settings })
  await syncShopify({ id: "p", title: "Notebook", onlineStoreUrl: "https://shop.test/book", body: "Plain sheets" })
  const row = await workspace(env, shop)
  if (!row || !env.BLOG_CONTENT) {
    throw new Error("Missing workspace")
  }
  const ctx = { row, env, bucket: env.BLOG_CONTENT }
  const job = enqueue(row.manifest, "ideas", "discover", "", "author")
  const topic = {
    term: "notebook paper",
    gap: "How does paper weight affect ink?",
    volume: 50,
    competitorPosition: 7,
    action: "new",
    intent: "mixed"
  }
  const batch = {
    market: "US",
    language: settings.language,
    checked: new Date().toISOString(),
    topics: [
      topic,
      topic,
      { ...topic, term: "refresh", action: "refresh" },
      { ...topic, term: "shop", intent: "transactional" },
      { ...topic, term: "unknown", volume: 0 },
      { ...topic, term: "ineligible", competitorPosition: 21 }
    ]
  }
  for (const invalid of [
    { other: batch },
    { [row.installation]: { ...batch, language: "French" } },
    { [row.installation]: { ...batch, checked: "2001-01-01" } }
  ]) {
    env.BLOG_SEARCH_OPPORTUNITIES = invalid
    expect(await planningSignals(ctx, job)).toBeUndefined()
  }
  env.BLOG_SEARCH_OPPORTUNITIES = { [row.installation]: batch }
  expect(await planningSignals(ctx, job)).toEqual({ searches: [{ term: topic.term, gap: topic.gap }], products: [] })
  job.storeSources = [row.manifest.sources[0].id]
  expect((await planningSignals(ctx, job))?.products).toEqual(["Notebook"])
  const doc = { ...draft, title: "Notebook paper" }
  const review = enqueue(row.manifest, "review", "draft", doc.title, "author")
  expect(await reviewLinks(ctx, review, doc, [])).toEqual([])
  review.storeSources = job.storeSources
  const pins: Evidence[] = Array.from({ length: 8 }, (_, i) => ({
    kind: "feed",
    id: String(i),
    title: "Research",
    source: "external",
    url: url + i,
    version: "v",
    excerpt: ""
  }))
  expect(await reviewLinks(ctx, review, doc, pins)).toMatchObject([{ id: "R9", title: "Notebook" }])
  row.manifest.sources[0].unavailable = true
  await expect(reviewLinks(ctx, review, doc, pins)).rejects.toThrow("stale")
})
it("grounds a planned example before outline and draft, preserves its version and excludes unsupported uses", async () => {
  const { env, call, tick, settings, external, syncShopify } = await setup()
  await call({ action: "settings", settings: { ...settings, automation: true } })
  const product = {
    id: "p1",
    title: "Coffee scale",
    onlineStoreUrl: "https://shop.test/scale",
    body: "A tare button resets the reading."
  }
  const site = { primaryDomain: { url: "https://shop.test" } }
  await syncShopify(product)
  const article = {
    title: "Consistent coffee",
    bodyHtml: "<p>Press the tare button.</p>",
    excerpt: "Weigh each ingredient.",
    claims: [{ excerpt: "Press the tare button.", sourceIds: ["R1"] }],
    openQuestions: []
  }
  const pick = {
    id: "S1",
    need: "How do I exclude the cup weight?",
    benefit: "Reset the reading before adding water.",
    quote: "A tare button"
  }
  const outputs: Record<string, unknown> = {
    ...plannedOutputs(article),
    "blog-writer/planning/synthesis": {
      insights: [],
      gaps: [],
      followUp: "",
      storeUses: [{ ...pick, id: "S99" }, { ...pick, quote: "Not in the listing" }, pick, pick]
    },
    "blog-writer/outline": {
      sections: [{ heading: "Weighing water", purpose: "Exclude the cup", sourceIds: ["R1"] }],
      gaps: []
    }
  }
  const messages: string[] = []
  external.mockImplementation(async (address, init) => {
    if (address.includes("/v2/prompts/")) {
      const name = decodeURIComponent(address.split("/v2/prompts/")[1].split("?")[0])
      return testPrompt(name, outputs[name])
    }
    if (address.includes("openrouter.ai")) {
      const content: string = JSON.parse(String(init.body)).messages[0].content
      messages.push(content)
      return Response.json({
        model: "writer",
        usage: { cost: 0.001 },
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify(outputs[content.split(" ")[0]]) } }]
      })
    }
    if (String(init.body).includes("WriterCheck")) {
      return Response.json({ data: { shop: site, node: product } })
    }
    return Response.json({})
  })
  const { id } = (
    await call({
      action: "idea",
      idea: {
        title: "Coffee for two",
        brief: "",
        outline: "",
        question: "How do I measure coffee?",
        status: "approved"
      }
    })
  ).workspace.ideas[0]
  await call({ action: "plan", items: [{ kind: "draft", id }] })
  for (let i = 0; i < 15; i++) {
    const job = (await call()).workspace.jobs.find((item) => item.kind === "draft")
    if (job?.state !== "waiting") {
      break
    }
    await tick()
  }
  const job = (await call()).workspace.jobs.find((item) => item.kind === "draft")
  expect(job).toMatchObject({ state: "done", editorial: { examples: [{ title: "Coffee scale", need: pick.need }] } })
  expect(messages.find((msg) => msg.includes("planning/angles"))).toContain("storeCandidates")
  expect(messages.find((msg) => msg.includes("planning/pitch"))).toContain("storeCandidates")
  expect(messages.find((msg) => msg.includes("planning/synthesis"))).toContain("storeCandidates")
  const outline = messages.find((msg) => msg.startsWith("blog-writer/outline"))
  expect(outline).toContain(pick.benefit)
  expect(outline).not.toContain("https://shop.test")
  const draftInput = messages.find((msg) => msg.startsWith("blog-writer/draft"))
  expect(draftInput).toContain('"storeType":"products"')
  expect(draftInput).toContain('"title":"Coffee scale"')
  expect(draftInput).toContain('"text":"A tare button resets the reading."')
  const row = await workspace(env, shop)
  expect(row?.manifest.jobs.find((item) => item.kind === "review")?.storeSources).toEqual([
    row?.manifest.sources[0].id,
    row?.manifest.sources[1].id,
    row?.manifest.sources[2].id
  ])
  const rev = row?.manifest.articles.find((a) => a.id === job?.article)?.history[0].id
  expect((await call({ action: "open", id: job?.article, revision: rev })).document?.pins.map((p) => p.id)).toEqual([
    "p1"
  ])
})

it("claims a market once per month, preserves the last result on failure and reuses it without billing discovery", async () => {
  const { env, call, settings, external, syncShopify } = await setup()
  await call({ action: "settings", settings })
  const product = { id: "p", title: "Coffee grinder", onlineStoreUrl: "https://shop.test/coffee", body: "Grinds beans" }
  await syncShopify(product)
  const row = await workspace(env, shop)
  if (!row || !env.BLOG_CONTENT) {
    throw new Error("Missing workspace")
  }
  const ctx = { env, row, bucket: env.BLOG_CONTENT }
  const term = "choose a coffee grinder"
  const config = {
    domain: "shop.test",
    competitors: ["peer.test"],
    monthly: true,
    locationCode: 2840,
    language: settings.language,
    languageCode: "en"
  }
  env.BLOG_SEARCH_MARKETS = JSON.stringify({ [row.installation]: { ...config, monthly: false } })
  env.DATAFORSEO_API_KEY = "dummy"
  const job = enqueue(row.manifest, "ideas", "request", "", "actor")
  job.settings = settings
  job.storeSources = [row.manifest.sources[0].id]
  const now = Date.now()
  await refreshMarket(ctx, now)
  expect(row.manifest.marketResearch).toBeUndefined()
  env.BLOG_SEARCH_MARKETS = JSON.stringify({ [row.installation]: config })
  expect(await marketSearches(ctx, job)).toEqual([])
  const organic = Array.from({ length: 5 }, (_, i) => ({
    type: "organic",
    rank_group: i + 1,
    title: "Guide",
    url: "https://" + (i ? "site" + i : "peer") + ".test/blog/grinder"
  }))
  let calls = 0
  external.mockImplementation(async (address, init) => {
    expect((await workspace(env, shop))?.manifest.marketResearch?.started).toBe(now)
    expect(address).toMatch(/^https:\/\/api\.dataforseo\.com\/v3\//u)
    calls++
    const payload = JSON.parse(String(init.body))[0]
    expect(payload.resolve_goto_urls).toBe(payload.keyword ? true : undefined)
    const rankings =
      payload.target === "shop.test"
        ? []
        : [
            {
              keyword_data: { keyword: term, keyword_info: { search_volume: 300 } },
              ranked_serp_element: { serp_item: organic[0] }
            }
          ]
    const items = payload.keyword ? organic : rankings
    return Response.json({ cost: 0.002, status_code: 20000, tasks: [{ status_code: 20000, result: [{ items }] }] })
  })
  const collection = await refreshMarket(ctx, now)
  expect(collection).toMatchObject({ cost: 0.006, partial: false, decisions: [{ term, action: "consider" }] })
  const current = await workspace(env, shop)
  if (!current) {
    throw new Error("Missing market")
  }
  ctx.row = current
  expect(await marketSearches(ctx, job)).toEqual([expect.objectContaining({ term })])
  const history = await discoveryHistory(ctx, job)
  history.terms.push(term)
  expect(await marketSearches(ctx, { ...job }, history)).toEqual([])
  await dispatchMarkets(env, now)
  const next = { ...job, searchReview: undefined, searchKey: undefined }
  await marketSearches(ctx, next)
  expect(next.searchReview).toMatchObject({ charged: 0, reused: true })
  await queueOpportunities(ctx)
  await queueOpportunities(ctx)
  expect(ctx.row.manifest.jobs.filter((item) => item.opportunities)).toMatchObject([
    { opportunities: [{ term }], searchKey: current.manifest.marketResearch?.key }
  ])
  const report = await call({ action: "report", kind: "keywords" })
  expect(report.report?.terms).toMatchObject([{ term, rankings: [{ domain: "peer.test", position: 1 }] }])
  env.BLOG_SEARCH_MARKETS = { [row.installation]: { ...config, locationCode: 2124 } }
  expect((await call({ action: "report", kind: "keywords" })).report?.terms).toEqual([])
  const changedMarket = { ...job, searchReview: undefined, searchKey: undefined }
  expect(await marketSearches(ctx, changedMarket)).toEqual([])
  expect(calls).toBe(3)
  env.BLOG_SEARCH_MARKETS = { [row.installation]: config }
  external.mockResolvedValue(Response.json({}, { status: 503 }))
  const later = now + 32 * 86400000
  const key = current.manifest.marketResearch?.key
  await dispatchMarkets(env, later)
  const failed = (await workspace(env, shop))?.manifest.marketResearch
  expect(failed?.started).toBe(later)
  expect(failed?.key).toBe(key)
  expect(failed?.attemptKey).not.toBe(key)
  await dispatchMarkets(env, later)
  expect((await workspace(env, shop))?.manifest.marketResearch).toEqual(failed)
  expect(JSON.stringify(row.manifest)).not.toContain("dummy")
})

async function scheduledWorkspace() {
  const { env, call, external } = await setup()
  const { articleId: id, revisionId: base } = await call({ action: "save", doc: draft })
  const article: {
    id: string
    title: string
    body: string
    summary: null
    handle: string
    blog: { id: string; handle: string }
    author: { name: string }
    tags: string[]
    isPublished: boolean
    publishedAt: string | null
    updatedAt: null
  } = {
    id: "gid://shopify/Article/25",
    title: draft.title,
    body: draft.body,
    summary: null,
    handle: draft.handle,
    blog: { id: draft.blog, handle: "journal" },
    author: { name: draft.author },
    tags: [],
    isPublished: false,
    publishedAt: null,
    updatedAt: null
  }
  const writes: Record<string, unknown>[] = []
  const flags = { ignoreDate: false, loseResponse: false }
  external.mockImplementation(async (_url, init) => {
    const { query, variables } = JSON.parse(String(init.body))
    if (query.includes("WriterArticle")) {
      return Response.json({ data: { article, shop: { primaryDomain: { url: "https://shop.test" } } } })
    }
    if (!query.includes("mutation")) {
      throw new Error("Unexpected read")
    }
    writes.push(variables.input)
    if (!flags.ignoreDate) {
      article.publishedAt = variables.input.publishDate
    }
    if (flags.loseResponse) {
      throw new Error("Mutation result lost")
    }
    return Response.json({ data: { result: { article: { id: article.id }, userErrors: [] } } })
  })
  const date = (local: string) => ({ local, at: Date.parse(local + "Z") })
  const schedule = { action: "handoff", id, base, mode: "schedule", date: date("2099-12-21T09:30") }
  return { schedule, env, call, flags, article, writes, date, revision: { id, base } }
}
it("gates an automatic publication by date, scope, approval and revision, then locks the scheduled copy", async () => {
  const { call, env, writes, schedule, revision } = await scheduledWorkspace()
  await call(schedule, 409)
  await call({ action: "approve", ...revision })
  env.BLOG_WRITES = "draft"
  await call(schedule, 403)
  env.BLOG_WRITES = "publish"
  await call({ ...schedule, date: { ...schedule.date, at: schedule.date.at + 3600000 } }, 409)
  await call({ ...schedule, date: { local: "2020-05-01T09:30", at: Date.parse("2020-05-01T09:30Z") } }, 409)
  await call({ ...schedule, base: "other" }, 409)
  expect(writes).toHaveLength(0)
  const scheduled = await call(schedule)
  expect(writes[0]).toMatchObject({
    isPublished: false,
    publishDate: "2099-12-21T09:30:00.000Z",
    body: draft.body,
    title: draft.title
  })
  expect(JSON.stringify(writes)).not.toContain(draft.note)
  expect(scheduled.workspace.articles[0].remote).toMatchObject({ published: false, scheduledFor: schedule.date.at })
  await call({ action: "save", doc: draft, ...revision }, 409)
  await call({ ...schedule, mode: "publish" }, 409)
  await call({ ...schedule, version: scheduled.workspace.version - 1 }, 409)
  expect(writes).toHaveLength(1)
})
it("reschedules only the timestamp and cancels back to a verified Shopify draft", async () => {
  const { call, date, schedule, writes, revision } = await scheduledWorkspace()
  await call({ action: "approve", ...revision })
  await call({ ...schedule, mode: "draft" })
  await call(schedule)
  await call({ ...schedule, date: date("2099-12-23T14:00") })
  const draftAgain = await call({ ...schedule, mode: "cancelPublication" })
  expect(writes.slice(-2)).toEqual([
    { isPublished: false, publishDate: "2099-12-23T14:00:00.000Z" },
    { isPublished: false, publishDate: null }
  ])
  expect(draftAgain.workspace.articles[0].remote?.scheduledFor).toBeUndefined()
  expect(draftAgain.workspace.articles[0].remote?.published).toBe(false)
  const saved = await call({ action: "save", doc: draft, ...revision })
  expect(saved.workspace.articles[0].history[0].approved).toBeUndefined()
})
it("checks Shopify for actual publication and refuses to overwrite an external change", async () => {
  const { call, article, schedule, writes, revision } = await scheduledWorkspace()
  await call({ action: "approve", ...revision })
  await call(schedule)
  article.title = "Changed elsewhere"
  await call({ ...schedule, mode: "cancelPublication" }, 409)
  expect(writes).toHaveLength(1)
  article.title = draft.title
  article.isPublished = true
  article.publishedAt = new Date().toISOString()
  const result = await call({ action: "publicationStatus", ...revision })
  expect(result.workspace.articles[0].remote?.published).toBe(true)
  expect(result.workspace.articles[0].remote?.scheduledFor).toBeUndefined()
})
it("never reports an unconfirmed cancellation as successful or sends a second create after a timeout", async () => {
  const { call, article, flags, schedule, writes, revision } = await scheduledWorkspace()
  await call({ action: "approve", ...revision })
  flags.loseResponse = true
  await call(schedule, 503)
  flags.loseResponse = false
  await call(schedule, 409)
  expect(writes).toHaveLength(1)
  await call({ ...schedule, mode: "reconcile", gid: article.id })
  flags.ignoreDate = true
  await call({ ...schedule, mode: "cancelPublication" }, 409)
  const pending = (await call()).workspace.articles[0]
  expect(pending.pending?.action).toBe("cancelPublication")
  expect(pending.remote?.scheduledFor).toBe(schedule.date.at)
})
it("stores seven competitors per merchant and never bills for editing the tracking list", async () => {
  const { call, external } = await setup()
  for (let i = 0; i < 7; i++) {
    await call({ action: "track", kind: "competitor", value: "https://www.peer" + i + ".example/" })
  }
  expect((await call()).workspace.competitors).toHaveLength(7)
  expect((await call(undefined, 200, otherShop)).workspace.competitors).toEqual([])
  await call({ action: "track", kind: "competitor", value: "peer8.example" }, 409)
  await call({ action: "track", kind: "competitor", value: "bad.example/tools" }, 409)
  await call({ action: "track", kind: "keyword", value: "French press" })
  expect((await call()).workspace.keywords).toEqual(["french press"])
  expect(external).not.toHaveBeenCalled()
})

it("reads article performance with staff access and keeps unavailable metrics separate from zero sales", async () => {
  const { call, external } = await setup()
  await call({ action: "report", kind: "performance", id: "unknown" }, 409)
  external.mockImplementation(async (_url, init) => {
    const { query, variables } = JSON.parse(String(init.body))
    if (
      !query.includes("WriterReport") ||
      !variables.visits.includes("landing_page_path") ||
      !variables.sales.includes("net_sales")
    ) {
      throw new Error("Unexpected reporting query")
    }
    return Response.json({
      data: {
        shop: { currencyCode: "CAD" },
        visits: {
          tableData: {
            rows: [
              {
                landing_page_path: "/blogs/journal/grind",
                referrer_source: "search",
                sessions: "23",
                products_viewed: "6"
              }
            ]
          },
          parseErrors: []
        },
        sales: { tableData: null, parseErrors: ["Unavailable"] }
      }
    })
  })
  const { report } = await call({ action: "report", kind: "performance" })
  expect(report?.visits).toEqual([{ path: "/blogs/journal/grind", source: "search", visits: 23, products: 6 }])
  expect(report?.currency).toBe("CAD")
  expect(report?.sales).toBeUndefined()
})

it("saves a brief and its writing task together, validates keyword limits and never schedules publication", async () => {
  const { call, settings } = await setup()
  const idea = {
    title: "Writing for multiple audiences",
    brief: "Start from **one** example.",
    reader: "Store owners",
    question: "",
    outline: "",
    pins: [],
    status: "approved",
    keywords: ["Merchandising", "merchandising"]
  }
  await call({ action: "idea", idea: { ...idea, keywords: Array(9).fill("one") } }, 409)
  await call({ action: "idea", idea, next: "draft" }, 409)
  expect((await call()).workspace.ideas).toHaveLength(0)
  await call({ action: "settings", settings: { ...settings, automation: true } })
  const { workspace: state } = await call({
    action: "idea",
    idea,
    next: "draft",
    date: { local: "2099-12-21T09:30", at: Date.parse("2099-12-21T09:30Z") }
  })
  expect(state.ideas[0]).toMatchObject({
    origin: "merchant",
    reader: idea.reader,
    brief: idea.brief,
    keywords: ["merchandising"]
  })
  expect(state.jobs[0]).toMatchObject({
    kind: "draft",
    target: state.ideas[0].id,
    due: Date.parse("2099-12-21T09:30Z")
  })
  expect(state.articles).toHaveLength(0)
})
it("requires a supported query for the exact published revision and rejects invented passages and repeated updates", async () => {
  const { env, call } = await setup()
  await call({ action: "save", doc: draft })
  const m = (await workspace(env, shop))!.manifest
  const article = m.articles[0]
  const revision = article.history[0].id
  const url = "https://example.com/blogs/brewing/coffee"
  article.remote = {
    gid: "gid://shopify/Article/1",
    blog: draft.blog,
    handle: draft.handle,
    hash: "abc",
    url,
    at: Date.now(),
    revision,
    published: true
  }
  const term = "how much coffee"
  const report = {
    terms: [],
    start: "2026-11-17",
    end: "2026-12-14",
    queries: [{ keys: [term, url], impressions: 800, clicks: 16, position: 5 }]
  }
  expect(updateCandidate(m, report)).toBeUndefined()
  m.keywords = [term]
  expect(
    updateCandidate(m, { ...report, queries: [{ ...report.queries[0], keys: [term, url + "-other"] }] })
  ).toBeUndefined()
  const target = { articleId: article.id, revision, term }
  expect(updateCandidate(m, report)).toEqual(target)
  const metric = report.queries[0]
  const baseline = updatePriority(metric, report)
  const sales = { path: new URL(url).pathname, orders: 3, net: 140 }
  const result = updatePriority(metric, { ...report, sales: [sales] })
  expect(result).toBeGreaterThan(baseline)
  expect(result).toBeLessThanOrEqual(baseline * 1.25)
  expect(updatePriority(metric, { ...report, sales: [{ ...sales, path: "/other" }] })).toBe(baseline)
  expect(updatePriority({ ...metric, position: 43 }, report)).toBeLessThan(baseline)
  expect(updatePriority({ ...metric, clicks: 0 }, report)).toBe(0)
  const outcome = searchFeedback({ ...report, terms: [{ term, volume: 300, rankings: [] }] })
  expect(outcome.covered.has(term)).toBe(true)
  expect(outcome.boosts.size).toBe(0)
  const lead = searchFeedback({
    ...report,
    terms: [{ term, volume: 300, rankings: [] }],
    queries: [{ ...metric, keys: [term, "https://example.com/products/cup"] }]
  })
  expect(lead.covered.size).toBe(0)
  expect(lead.boosts.get(term)).toBeGreaterThan(0)
  expect(searchFeedback(report).covered.size).toBe(0)
  const overlap = "Start with the smallest batch you usually make."
  const proposal = {
    title: "Scale the batch",
    question: "How do ratios change?",
    angle: "Add a second batch size.",
    readerBenefit: "Compare by weight.",
    sourceIds: ["R1"],
    overlap
  }
  const input = { sources: [{ id: "R1", text: overlap }] }
  expect(updateResult(m, target, input, { ideas: [] })).toBeUndefined()
  expect(
    updateResult(m, target, input, { ideas: [{ ...proposal, overlap: "An unsupported passage that does not exist." }] })
  ).toBeUndefined()
  const suggestion = updateResult(m, target, input, { ideas: [proposal] })
  if (!suggestion) {
    throw new Error("Missing suggestion")
  }
  m.ideas.push(suggestion)
  expect(updateCandidate(m, report)).toBeUndefined()
  expect(updateResult(m, target, input, { ideas: [proposal] })).toBeUndefined()
  article.remote.published = false
  expect(() => updateResult(m, target, input, { ideas: [proposal] })).toThrow("changed")
})

it("uses one Shopify switch, cancels all store scans together and leaves external publications alone", async () => {
  const { call, settings, external } = await setup()
  const auto = { action: "syncStore", automatic: true }
  expect((await call()).workspace.storeSetupNeeded).toBe(true)
  const { workspace: first } = await call(auto)
  expect(first.sources.map((s) => s.kind)).toEqual(["products", "pages", "articles"])
  expect(first.sources.every((s) => s.cadence === "daily")).toBe(true)
  expect(first.storeSetupNeeded).toBe(false)
  expect((await call({ action: "syncStore" })).workspace.jobs).toHaveLength(3)
  await call({ action: "connect", kind: "products", cadence: "daily" }, 403)
  for (const action of ["disconnect", "pause", "refresh"]) {
    await call({ action, id: first.sources[1].id }, 403)
  }
  await call({ action: "cancel", id: first.jobs[0].id }, 403)
  external.mockResolvedValueOnce(new Response(feed))
  await call({ action: "connect", kind: "feed", cadence: "daily", url, rights: true, limit: 5 })
  const off = (await call({ action: "syncStore", enabled: false })).workspace
  expect(off.shopifySync).toBe(false)
  expect(off.storeSetupNeeded).toBe(false)
  expect(off.jobs.filter((j) => j.state === "waiting").map((j) => j.target)).toEqual([off.sources[3].id])
  expect(off.jobs.filter((j) => j.state === "canceled")).toHaveLength(3)
  await call(auto, 409)
  await call({ action: "syncStore" }, 409)
  await call({ action: "settings", settings })
  expect((await call()).workspace.shopifySync).toBe(false)
  const on = (await call({ action: "syncStore", enabled: true })).workspace
  expect(on.shopifySync).toBe(true)
  expect(on.sources).toHaveLength(4)
  expect(on.jobs.filter((j) => j.state === "waiting")).toHaveLength(4)
  const onlyStore = (await call({ action: "settings", settings: { ...settings, sync: false } })).workspace
  expect(onlyStore.shopifySync).toBe(true)
  expect(onlyStore.jobs.filter((j) => j.state === "waiting")).toHaveLength(3)
})
it("waits for all Shopify permissions before starting any scan", async () => {
  const { call } = await setup("read_products")
  expect((await call()).workspace.storeSetupNeeded).toBe(false)
  await call({ action: "syncStore", automatic: true }, 403)
  expect((await call()).workspace.sources).toEqual([])
})

it.each([
  { total: 205, cursors: [null], probes: 0, launches: 0 },
  { total: 250, cursors: [null], probes: 0, launches: 0 },
  { total: 251, cursors: [null, "after-250"], probes: 1, launches: 0 },
  { total: 500, cursors: [null, "after-250"], probes: 1, launches: 0 },
  { total: 501, cursors: [null, "after-250", "after-500"], probes: 1, launches: 1 }
])("reads $total products with $launches bulk attempts, retaining all pages if bulk is disabled", async (test) => {
  const { call, env, external, messages } = await setup()
  let exports = 0
  const cursors: unknown[] = []
  const probes: string[] = []
  external.mockImplementation(async (_url, init) => {
    const body = String(init.body)
    if (body.includes("WriterLookahead")) {
      probes.push(body)
      return Response.json({ data: { items: { pageInfo: { hasNextPage: test.total > 500 } } } })
    }
    if (body.includes("WriterExport")) {
      exports++
      return Response.json({
        errors: [{ message: "Access denied for bulkOperationRunQuery field. Required access: see docs." }]
      })
    }
    const products = body.includes("items:products(first:250,")
    const start = cursors.length * 250
    if (products) {
      cursors.push(JSON.parse(body).variables.after)
    }
    const nodes = Array.from({ length: products ? Math.min(250, test.total - start) : 0 }, (_, i) => ({
      id: "gid://shopify/Product/" + (start + i),
      title: "Notebook " + (start + i),
      handle: "book-" + (start + i),
      publishedAt: start + i < test.total - 10 ? "2024-01-01T00:00:00Z" : null
    }))
    const pageInfo = { hasNextPage: products && start + 250 < test.total, endCursor: "after-" + (start + 250) }
    return Response.json({
      data: { shop: { primaryDomain: { url: "https://shop.test" } }, items: { nodes, pageInfo } }
    })
  })
  await call({ action: "syncStore" })
  await dispatchBlog(env, Date.now())
  for (let step = 0; step < 3; step++) {
    await Promise.all(messages.splice(0).map((m) => consumeBlog(env, m)))
  }
  expect(exports).toBe(test.launches)
  expect(cursors).toEqual(test.cursors)
  expect(probes).toHaveLength(test.probes)
  for (const probe of probes) {
    expect(JSON.parse(probe)).toMatchObject({ variables: { after: "after-250", filter: null } })
    expect(probe).toContain("items:products(first:250,")
    expect(probe).not.toContain("nodes")
  }
  const { workspace: result } = await call()
  expect(result.sources[0]).toMatchObject({ count: test.total - 10, skipped: 10 })
  expect(result.sources.every((s) => s.completed && !s.progress)).toBe(true)
})

it.each(["pages", "articles"] as const)("sizes a %s export against the daily change filter", async (kind) => {
  const { call, external } = await setup()
  const { workspace: result } = await call({ action: "syncStore" })
  external
    .mockResolvedValueOnce(
      Response.json({
        data: {
          shop: { primaryDomain: { url: "https://shop.test" } },
          items: { nodes: Array.from({ length: 100 }, () => ({})), pageInfo: { hasNextPage: true, endCursor: "next" } }
        }
      })
    )
    .mockResolvedValueOnce(Response.json({ data: { items: { pageInfo: { hasNextPage: true } } } }))
    .mockResolvedValueOnce(
      Response.json({ data: { bulkOperationRunQuery: { bulkOperation: { id: "export" }, userErrors: [] } } })
    )
  await storeBatch(adminQuery(shop, "offline"), {
    ...result.sources[1],
    kind,
    watermark: Date.parse("2026-12-15T12:00Z"),
    transfer: { cycle: 1, offset: 0, skipped: 0, failures: 0, base: "" },
    progress: { stage: "counting", processed: 0, delta: true }
  })
  const [scan, probe, launch] = external.mock.calls.map(([, init]) => JSON.parse(String(init.body)))
  const filter = "updated_at:>='2026-12-15T11:59:00.000Z'"
  expect(scan.query).toContain("items:" + kind + "(first:100,")
  expect(scan.variables).toEqual({ after: null, filter })
  expect(probe.query).toContain("items:" + kind + "(first:250,")
  expect(probe.variables).toEqual({ after: "next", filter })
  expect(launch.variables.query).toContain(kind + "(query:" + JSON.stringify(filter) + ")")
})

it("keeps product read denials visible instead of treating them as a disabled bulk query", async () => {
  const { call, env, external, messages } = await setup()
  external.mockImplementation(async () => Response.json({ errors: [{ message: "Access denied for products field." }] }))
  await call({ action: "syncStore" })
  await dispatchBlog(env, Date.now())
  await Promise.all(messages.map((message) => consumeBlog(env, message)))
  const { workspace: result } = await call()
  expect(result.jobs.find((j) => j.target === result.sources[0].id)).toMatchObject({
    state: "failed",
    reason: "denied"
  })
  expect(result.sources.every((s) => !s.completed)).toBe(true)
})

it("refuses a cursor snapshot at Shopify's pagination cap even if the last page looks complete", async () => {
  const { call, external } = await setup()
  const { workspace: result } = await call({ action: "syncStore" })
  external.mockResolvedValueOnce(
    Response.json({
      data: {
        shop: { primaryDomain: { url: "https://shop.test" } },
        items: { nodes: Array.from({ length: 100 }, () => ({})), pageInfo: { hasNextPage: false } }
      }
    })
  )
  await expect(
    storeBatch(adminQuery(shop, "offline"), {
      ...result.sources[0],
      transfer: { cursor: "last-page", cycle: 1, offset: 0, skipped: 0, failures: 0, base: "" },
      progress: { stage: "importing", processed: 24900, delta: false }
    })
  ).rejects.toThrow("paginationLimit")
})

it("fans out a bulk snapshot, resumes at byte offsets and publishes only after every source succeeds", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  const { env, call, external, messages } = await setup()
  const links = "https://storage.googleapis.com/test-store/items.jsonl?signature=private"
  const data = new TextEncoder().encode(
    Array.from({ length: 1201 }, (_, i) =>
      JSON.stringify({
        id: "gid://shopify/Product/" + i,
        title: "Café 🌱 " + i,
        body: i === 1200 ? "specialterm" : "Other",
        onlineStoreUrl: "https://shop.test/" + i
      })
    ).join("\n")
  )
  const offsets: number[] = []
  let started = 0
  let polls = 0
  external.mockImplementation(async (url, init) => {
    if (url === links) {
      if (new Headers(init.headers).has("x-shopify-access-token")) {
        throw new Error("Unexpected Shopify token")
      }
      const first = Number(new Headers(init.headers).get("Range")?.slice(6, -1))
      offsets.push(first)
      if (offsets.length === 2) {
        return new Response("", { status: 503 })
      }
      return new Response(data.slice(first), {
        status: 206,
        headers: { "content-range": "bytes " + first + "-" + (data.length - 1) + "/" + data.length }
      })
    }
    const body = String(init.body)
    if (body.includes("WriterExportStatus")) {
      polls++
      return Response.json({
        data: { bulkOperation: { status: polls === 1 ? "RUNNING" : "COMPLETED", rootObjectCount: "1201", url: links } }
      })
    }
    if (body.includes("WriterLookahead")) {
      return Response.json({ data: { items: { pageInfo: { hasNextPage: true } } } })
    }
    if (body.includes("WriterExport")) {
      started++
      return Response.json({
        data: { bulkOperationRunQuery: { bulkOperation: { id: "gid://shopify/BulkOperation/1" }, userErrors: [] } }
      })
    }
    const products = body.includes("items:products(")
    return Response.json({
      data: {
        shop: { primaryDomain: { url: "https://shop.test" } },
        items: {
          nodes: products ? Array.from({ length: 250 }, () => ({})) : [],
          pageInfo: { hasNextPage: products, endCursor: "next" }
        }
      }
    })
  })
  if (!env.BLOG_JOBS) {
    throw new Error("Missing queue")
  }
  env.BLOG_JOBS.sendBatch = async (batch) => {
    messages.push(...batch.map((m) => m.body))
  }
  const continuations = vi.spyOn(env.BLOG_JOBS, "send")
  await call({ action: "syncStore" })
  const batch = messages.splice(0)
  expect(batch).toHaveLength(3)
  await Promise.all([...batch, batch[0]].map((m) => consumeBlog(env, m)))
  expect(started).toBe(1)
  expect(messages).toHaveLength(1)
  expect(continuations).toHaveBeenLastCalledWith(messages[0], { delaySeconds: 1 })
  const deliver = async () => {
    const msg = messages.shift()
    if (!msg) {
      throw new Error("Missing continuation")
    }
    vi.setSystemTime(Date.now() + 125000)
    await consumeBlog(env, msg)
  }
  await deliver()
  expect(continuations).toHaveBeenLastCalledWith(messages[0], { delaySeconds: 5 })
  await deliver()
  const mid = await call()
  expect(mid.workspace.sources[0].progress).toMatchObject({ processed: 400, total: 1201 })
  expect(JSON.stringify(mid)).not.toContain("signature")
  expect((await call({ action: "search", term: "Café" })).results).toEqual([])
  await deliver()
  expect((await call()).workspace.jobs.find((j) => j.target === mid.workspace.sources[0].id)?.reason).toBe(
    "unavailable"
  )
  await deliver()
  await deliver()
  await deliver()
  expect(offsets[1]).toEqual(offsets[2])
  expect(offsets).toHaveLength(5)
  const ready = await call()
  expect(ready.workspace.sources.map((s) => s.count)).toEqual([1201, 0, 0])
  expect(ready.workspace.sources.every((s) => s.completed && !s.progress)).toBe(true)
  expect((await call({ action: "search", term: "specialterm" })).results?.[0]?.title).toBe("Café 🌱 1200")
  expect((await call({ action: "search", term: "specialterm" }, 200, otherShop)).results).toEqual([])
  expect(messages).toHaveLength(0)
})
it("keeps the last snapshot through a canceled delta and withdraws unpublished products on retry", async () => {
  const { env, call, external, messages, syncShopify } = await setup()
  const gid = "gid://shopify/Product/33"
  await syncShopify({ id: gid, title: "Lemon grinder", onlineStoreUrl: "https://shop.test/lemon" })
  const search = async () => (await call({ action: "search", term: "lemon" })).results
  const queries: string[] = []
  external.mockImplementation(async (_url, init) => {
    const body = String(init.body)
    queries.push(body)
    return Response.json({
      data: {
        shop: { primaryDomain: { url: "https://shop.test" } },
        items: {
          nodes: body.includes("items:products(")
            ? [{ id: gid, title: "Lemon grinder", onlineStoreUrl: null, publishedAt: null }]
            : [],
          pageInfo: { hasNextPage: false }
        }
      }
    })
  })
  await call({ action: "syncStore" })
  await dispatchBlog(env, Date.now())
  const batch = messages.splice(0).reverse()
  await consumeBlog(env, batch[0])
  expect(await search()).toHaveLength(1)
  await call({ action: "syncStore", enabled: false })
  await Promise.all(batch.map((m) => consumeBlog(env, m)))
  expect(await search()).toHaveLength(1)
  expect(queries).toHaveLength(1)
  await call({ action: "syncStore", enabled: true })
  await dispatchBlog(env, Date.now())
  await Promise.all(messages.splice(0).map((m) => consumeBlog(env, m)))
  expect(queries).toHaveLength(4)
  expect(queries.every((q) => q.includes("updated_at:>="))).toBe(true)
  expect(await search()).toEqual([])
  expect((await call()).workspace.sources[0].count).toBe(0)
})
it("reconciles hard deletes on the weekly full scan", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  const { env, call, external, messages, syncShopify } = await setup()
  await syncShopify({
    id: "gid://shopify/Product/33",
    title: "Lemon grinder",
    onlineStoreUrl: "https://shop.test/lemon"
  })
  vi.setSystemTime(Date.now() + 8 * 86400000)
  env.TOKENS = (await testEnv()).TOKENS
  external.mockImplementation(async () =>
    Response.json({
      data: {
        shop: { primaryDomain: { url: "https://shop.test" } },
        items: { nodes: [], pageInfo: { hasNextPage: false } }
      }
    })
  )
  await dispatchBlog(env, Date.now())
  expect(messages).toHaveLength(3)
  await Promise.all(messages.splice(0).map((m) => consumeBlog(env, m)))
  expect((await call()).workspace.sources.map((s) => s.count)).toEqual([0, 0, 0])
})

it("waits for the article embedding queue before exposing the new store catalog", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  const { env, call, external, messages } = await setup()
  const pending: Parameters<ArchiveQueue["sendBatch"]>[0] = []
  const queue: ArchiveQueue = {
    async sendBatch(rows) {
      pending.push(...rows)
    }
  }
  env.BLOG_FETCH = queue
  env.BLOG_CLEAN = queue
  env.BLOG_EMBED = queue
  env.BLOG_AI = { run: async (_model, p) => ({ data: p.text.map(() => Array<number>(1024).fill(1)) }) }
  const article = {
    id: "gid://shopify/Article/1",
    title: "Restoring a notebook",
    body: "Repair the binding.",
    handle: "binding",
    blog: { handle: "news" },
    isPublished: true,
    publishedAt: "2024-01-01T00:00:00Z"
  }
  external.mockImplementation(async (_url, init) =>
    Response.json({
      data: {
        shop: { primaryDomain: { url: "https://shop.test" } },
        items: {
          nodes: String(init.body).includes("items:articles(") ? [article] : [],
          pageInfo: { hasNextPage: false }
        }
      }
    })
  )
  await call({ action: "syncStore" })
  await dispatchBlog(env, Date.now())
  await Promise.all(messages.splice(0).map((m) => consumeBlog(env, m)))
  expect((await call()).workspace.sources[2].progress?.stage).toBe("preparing")
  expect((await call({ action: "search", term: "notebook" })).results).toEqual([])
  expect(pending).toHaveLength(1)
  await consumeArchive(env, pending[0].body)
  vi.setSystemTime(Date.now() + 6000)
  await consumeBlog(env, messages[0])
  expect((await call({ action: "search", term: "notebook" })).results?.[0]?.id).toBe(article.id)
  expect((await call()).workspace.sources[2].archive?.stats?.ready).toBe(1)
})

it("does not report a change when the overlap returns an identical record", async () => {
  const { call, syncShopify } = await setup()
  const product = { id: "gid://shopify/Product/9", title: "Sketchbook", onlineStoreUrl: "https://shop.test/book" }
  await syncShopify(product)
  const first = (await call()).workspace.sources[0]
  await syncShopify(product)
  const result = (await call()).workspace
  expect(result.sources.every((s) => s.unchanged)).toBe(true)
  expect(result.sources[0].changed).toBe(first.changed)
  expect((await call({ action: "search", term: "sketchbook" })).results).toHaveLength(1)
})

it("never downloads partial exports and retries only the incomplete source after bounded restarts", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  const { env, call, external, messages } = await setup()
  let refused = true
  const partial = "https://storage.googleapis.com/test/partial"
  external.mockImplementation(async (_url, init) => {
    const query = String(init.body)
    if (query.includes("WriterExportStatus")) {
      return Response.json({
        data: { bulkOperation: { status: "FAILED", errorCode: "INTERNAL_SERVER_ERROR", partialDataUrl: partial } }
      })
    }
    if (query.includes("WriterExport")) {
      return Response.json({ data: { bulkOperationRunQuery: { bulkOperation: { id: "export" }, userErrors: [] } } })
    }
    if (query.includes("WriterLookahead")) {
      return Response.json({ data: { items: { pageInfo: { hasNextPage: true } } } })
    }
    const more = refused && query.includes("items:products(")
    return Response.json({
      data: {
        shop: { primaryDomain: { url: "https://shop.test" } },
        items: {
          nodes: more ? Array.from({ length: 250 }, () => ({})) : [],
          pageInfo: { hasNextPage: more, endCursor: "next" }
        }
      }
    })
  })
  await call({ action: "syncStore" })
  await dispatchBlog(env, Date.now())
  for (let step = 0; step < 6; step++) {
    vi.setSystemTime(Date.now() + 600000)
    await Promise.all(messages.splice(0).map((m) => consumeBlog(env, m)))
  }
  const failed = (await call()).workspace
  expect(failed.jobs.filter((j) => j.state === "failed")).toHaveLength(1)
  expect(messages).toHaveLength(0)
  expect(external.mock.calls.map((c) => c[0])).not.toContain(partial)
  refused = false
  await call({ action: "syncStore" })
  await dispatchBlog(env, Date.now())
  expect(messages).toHaveLength(1)
  await consumeBlog(env, messages[0])
  expect((await call()).workspace.sources.every((s) => s.completed && !s.progress)).toBe(true)
})
