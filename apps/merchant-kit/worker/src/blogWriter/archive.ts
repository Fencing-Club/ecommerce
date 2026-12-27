import { and, eq, inArray, lte, ne, sql, gt, isNotNull } from "drizzle-orm"
import { activeJob } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { database } from "../db"
import { blogCleanupUsage as usage, blogDocuments as docs, blogWorkspaces as spaces } from "../db/schema"
import type { Env } from "../shopify"
import { archiveStats, discover } from "./archiveStore"
import { type Document, embed, publishVector, scope, signature } from "./embeddings"
import { type Extraction, extractArticle, selectedBlocks } from "./extraction"
import { generate, loadPrompt, observe, record } from "./generation"
import {
  approvedSeed,
  CrawlFailure,
  fetchPublic,
  languageVariant,
  type Location,
  locations,
  normalizeLink,
  permittedPath,
  policy
} from "./publication"
import {
  type Context,
  day,
  digest,
  ensure,
  purgeDocuments,
  put,
  read,
  Rejected,
  type Source,
  syncEnabled,
  uid,
  type Work,
  workspace
} from "./storage"

type Stage = "fetch" | "clean" | "embed"
type Message = { stage: Stage; installation: string; source: string; document: string; ticket: string }
export interface ArchiveQueue {
  sendBatch(messages: { body: Message; delaySeconds?: number }[]): Promise<void>
}
export function isArchiveMessage(v: unknown): v is Message {
  return (
    isRecord(v) &&
    (v.stage === "fetch" || v.stage === "clean" || v.stage === "embed") &&
    typeof v.installation === "string" &&
    typeof v.source === "string" &&
    typeof v.document === "string" &&
    typeof v.ticket === "string"
  )
}
const lease = 300000
const model = "deepseek/deepseek-v4.1-flash-1017"
type Update = Partial<Document> & Pick<Document, "state">
function running(ctx: Context, s: Source) {
  return (
    !ctx.row.paused &&
    syncEnabled(ctx.row.manifest, s) &&
    s.owner &&
    s.archive &&
    ctx.row.manifest.jobs.some((j) => j.target === s.id && j.kind === "refresh" && activeJob(j))
  )
}
async function pump(ctx: Context, s: Source, stage: Stage) {
  const queue = { fetch: ctx.env.BLOG_FETCH, clean: ctx.env.BLOG_CLEAN, embed: ctx.env.BLOG_EMBED }[stage]
  ensure(queue, "disabled")
  const db = database(ctx.env)
  const where = and(scope(ctx, s), eq(docs.state, stage), lte(docs.due, Date.now()), eq(docs.cycle, s.cycle ?? 0))
  const delaySeconds = stage === "fetch" ? (s.delay ?? 0) : 0
  // Keep the queue lease window small enough that a long backfill cannot outrun its consumers.
  const maximum = delaySeconds ? 1 : 80
  const [waiting] = await db
    .select({ count: sql`count(*)`.mapWith(Number) })
    .from(docs)
    .where(
      and(
        scope(ctx, s),
        eq(docs.cycle, s.cycle ?? 0),
        eq(docs.state, stage),
        gt(docs.due, Date.now()),
        isNotNull(docs.ticket)
      )
    )
  if (waiting.count >= maximum) {
    return
  }
  const rows = await db
    .select({ id: docs.id })
    .from(docs)
    .where(where)
    .orderBy(docs.due, docs.id)
    .limit(Math.min(40, maximum - waiting.count))
  if (!rows.length) {
    return
  }
  const ticket = uid()
  const claims = await db
    .update(docs)
    .set({ ticket, due: Date.now() + lease + delaySeconds * 1000 })
    .where(
      and(
        where,
        inArray(
          docs.id,
          rows.map((r) => r.id)
        )
      )
    )
    .returning({ id: docs.id })
  if (claims.length) {
    await queue.sendBatch(
      claims.map((r) => ({
        delaySeconds,
        body: { stage, installation: ctx.row.installation, source: s.id, document: r.id, ticket }
      }))
    )
  }
}
export async function dispatchArchive(ctx: Context, s: Source) {
  if (!running(ctx, s)) {
    return
  }
  await Promise.all([pump(ctx, s, "fetch"), pump(ctx, s, "clean"), pump(ctx, s, "embed")])
}
export async function refreshArchive(ctx: Context, s: Source, job: Work) {
  ensure(s.archive && running(ctx, s), "paused")
  if (s.kind === "feed") {
    approvedSeed(ctx.env, s.url)
    if (job.stage !== "crawling") {
      const restriction = await policy(ctx.env, s.url, s.publication?.language)
      ensure(restriction.delay <= 15, "feed")
      s.robots = restriction.rules
      s.delay = restriction.delay
      s.cycle = Date.now()
      s.attempted = s.cycle
      s.cleanupVersion = undefined
      if (s.archive.cleanup && ctx.row.manifest.settings.automation) {
        const { LANGFUSE_PUBLIC_KEY: publicKey, LANGFUSE_SECRET_KEY: secretKey } = ctx.env
        ensure(publicKey && secretKey, "disabled")
        s.cleanupVersion = (await loadPrompt({ publicKey, secretKey }, "cleanup/blocks")).version
      }
      await discover(ctx, s, [{ url: s.url, kind: "map" }])
    }
  }
  job.stage = "crawling"
  const stats = await archiveStats(ctx, s)
  s.archive.stats = stats
  if (s.kind === "feed") {
    if (s.count !== stats.ready || s.bytes !== stats.bytes) {
      s.changed = Date.now()
    }
    s.count = stats.ready
    s.bytes = stats.bytes
    s.skipped = stats.skipped + stats.review
  }
  if (stats.queued) {
    job.due = Date.now() + 60000
    return false
  }
  s.fetched = Date.now()
  ensure(!stats.failed, "importFailed")
  if (
    s.kind === "articles" &&
    !s.progress?.delta &&
    !(await purgeDocuments(ctx.env, ctx.row.installation, s.id, s.cycle))
  ) {
    job.due = Date.now()
    return false
  }
  if (s.kind === "articles") {
    return true
  }
  s.completed = s.fetched
  s.unavailable = false
  s.retry = undefined
  return true
}
function path(doc: Document) {
  return doc.source + "/archive/" + doc.id
}
async function saveBody(ctx: Context, doc: Document, title: string, text: string): Promise<Update> {
  const version = await digest(JSON.stringify([title, text]))
  if (doc.version === version && doc.body && doc.vector && doc.signature) {
    return { state: ctx.env.BLOG_VECTORS && !doc.indexed ? "embed" : "ready" }
  }
  const saved = await put(ctx, { title, text }, path(doc))
  return {
    state: "embed",
    version,
    title,
    body: saved.key,
    bytes: saved.bytes,
    excerpt: text.slice(0, 12000),
    updated: Date.now(),
    vector: null,
    signature: null,
    indexed: false
  }
}
async function fetchEntry(ctx: Context, s: Source, doc: Document): Promise<Update> {
  const seed = approvedSeed(ctx.env, s.url)
  const url = new URL(doc.url)
  ensure(s.archive && s.robots, "paused")
  if (!normalizeLink(seed, doc.url, doc.kind === "page" ? s.archive.prefix : "/") || !permittedPath(url, s.robots)) {
    throw new CrawlFailure("restricted")
  }
  if (doc.kind === "map") {
    let raw = doc.raw
    let items: Location[]
    if (doc.cursor && raw) {
      items = (await read<{ items: Location[] }>(ctx, raw)).items
    } else {
      const response = await fetchPublic(seed, url, s.publication?.headlines ? "page" : "map")
      const found = locations(response.text, url, s.archive.prefix, s.exclude, s.publication)
      const rules = s.robots
      const excluded = new Set(s.publication?.baseline ? await read<string[]>(ctx, s.publication.baseline) : [])
      items = found.items.filter((item) => !excluded.has(item.url) && permittedPath(new URL(item.url), rules))
      raw = items.length > 150 ? (await put(ctx, { items }, path(doc))).key : null
    }
    const end = Math.min(doc.cursor + 150, items.length)
    await discover(ctx, s, items.slice(doc.cursor, end))
    return end < items.length ? { raw, cursor: end, state: "fetch" } : { state: "mapped", raw: null, cursor: 0 }
  }
  const variant = languageVariant(url, s.publication?.language)
  if (!permittedPath(variant, s.robots)) {
    throw new CrawlFailure("restricted")
  }
  const result = await fetchPublic(seed, variant, "page", doc.vector && doc.body ? doc.etag : null)
  if (result.unchanged) {
    return { state: ctx.env.BLOG_VECTORS && !doc.indexed ? "embed" : "ready" }
  }
  const page = extractArticle(result.text, url, variant.href !== url.href)
  const raw = (await put(ctx, page, path(doc))).key
  const fields = { raw, etag: result.etag, title: page.title, model: null, trace: null }
  if (page.status === "listing") {
    return { ...fields, state: "skipped", reason: "listing" }
  }
  if (page.status === "uncertain") {
    const eligible =
      s.cleanupVersion &&
      s.archive.cleanup &&
      ctx.row.manifest.settings.automation &&
      page.blocks.length <= 480 &&
      page.blocks.join("").length <= 60000
    return { ...fields, state: eligible ? "clean" : "review", reason: eligible ? null : "uncertain" }
  }
  return { ...fields, ...(await saveBody(ctx, doc, page.title, page.blocks.join("\n\n"))) }
}
async function reserve(ctx: Context) {
  const limit = Number(ctx.env.BLOG_CLEAN_DAILY_LIMIT ?? 100)
  if (!Number.isSafeInteger(limit) || limit < 1) {
    return false
  }
  const today = Math.floor(Date.now() / day)
  const rows = await database(ctx.env)
    .insert(usage)
    .values({ installation: ctx.row.installation, day: today, calls: 1 })
    .onConflictDoUpdate({
      target: usage.installation,
      set: { day: today, calls: sql`case when ${usage.day}<${today} then 1 else ${usage.calls}+1 end` },
      setWhere: sql`${usage.day}<${today} or ${usage.calls}<${limit}`
    })
    .returning({ calls: usage.calls })
  return !!rows.length
}
async function cleanEntry(ctx: Context, s: Source, doc: Document): Promise<Update> {
  const { LANGFUSE_PUBLIC_KEY: publicKey, LANGFUSE_SECRET_KEY: secretKey, OPENROUTER_API_KEY: router } = ctx.env
  if (
    !publicKey ||
    !secretKey ||
    !router ||
    !s.archive?.cleanup ||
    !s.cleanupVersion ||
    !ctx.row.manifest.settings.automation
  ) {
    return { state: "review", reason: "paused" }
  }
  ensure(doc.raw, "storage")
  const { blocks, title } = await read<Extraction>(ctx, doc.raw)
  const keys = { publicKey, secretKey }
  const prompt = await loadPrompt(keys, "cleanup/blocks", s.cleanupVersion)
  if (!(await reserve(ctx))) {
    return { state: "review", reason: "budget" }
  }
  const run = await generate(router, ctx.env.BLOG_CLEAN_MODEL || model, prompt, {
    blocks: blocks.map((t, i) => [i, t])
  })
  const trace = uid()
  const details = {
    trace,
    model: run.actualModel,
    cost: doc.cost + (record(run.usage) && typeof run.usage.cost === "number" ? run.usage.cost : 0)
  }
  try {
    if (ctx.env.BLOG_EVALUATIONS === "on") {
      await observe(keys, trace, uid().slice(0, 16), run)
    }
  } catch {
    return { ...details, state: "review", reason: "telemetry" }
  }
  try {
    const text = selectedBlocks(blocks, run.output)
    return { ...details, ...(await saveBody(ctx, doc, title, text)) }
  } catch (error) {
    if (!(error instanceof CrawlFailure)) {
      throw error
    }
    return { ...details, state: error.message === "uncertain" ? "review" : "skipped", reason: error.message }
  }
}

export async function retireArticle(ctx: Context, s: Source, gid: string) {
  const id = await digest(JSON.stringify([ctx.row.installation, s.id, gid]))
  await ctx.env.BLOG_VECTORS?.deleteByIds([id])
  await database(ctx.env)
    .delete(docs)
    .where(and(scope(ctx, s), eq(docs.id, id)))
}
export async function storeArticle(
  ctx: Context,
  s: Source,
  item: { gid?: string; url: string; title: string; text: string }
) {
  const { owner, cycle } = s
  ensure(owner && cycle && item.gid)
  const installation = ctx.row.installation
  const id = await digest(JSON.stringify([installation, s.id, item.gid]))
  const version = await digest(JSON.stringify([item.title, item.text]))
  const db = database(ctx.env)
  const [prior] = await db
    .select()
    .from(docs)
    .where(and(scope(ctx, s), eq(docs.id, id)))
  if (prior?.version === version && prior.state === "ready") {
    await db
      .update(docs)
      .set({ cycle, url: item.url, state: ctx.env.BLOG_VECTORS && !prior.indexed ? "embed" : "ready", due: 0 })
      .where(and(scope(ctx, s), eq(docs.id, id)))
    return
  }
  const saved = await put(ctx, { text: item.text, title: item.title }, s.id + "/archive/" + id)
  const data = {
    id,
    installation,
    owner,
    source: s.id,
    cycle,
    kind: "store" as const,
    state: "embed" as const,
    url: item.url,
    version,
    body: saved.key,
    title: item.title,
    bytes: saved.bytes,
    updated: Date.now(),
    ticket: null,
    attempts: 0,
    due: 0,
    reason: null,
    vector: null,
    indexed: false,
    signature: null
  }
  await db
    .insert(docs)
    .values(data)
    .onConflictDoUpdate({ target: docs.id, set: data, setWhere: lte(docs.cycle, cycle) })
}
async function processEntry(ctx: Context, s: Source, doc: Document, stage: Stage): Promise<Update> {
  if (s.kind === "feed") {
    approvedSeed(ctx.env, s.url)
  }
  switch (stage) {
    case "fetch":
      return fetchEntry(ctx, s, doc)
    case "clean":
      return cleanEntry(ctx, s, doc)
    case "embed": {
      const vector = await embed(ctx, doc)
      const { values } = await read<{ values: number[] }>(ctx, vector)
      const indexed = await publishVector(ctx, doc, vector)
      return { state: "ready", vector, indexed, signature: signature(values) }
    }
  }
}
export async function consumeArchive(env: Env, message: Message) {
  const bucket = env.BLOG_CONTENT
  if (!bucket) {
    return
  }
  const db = database(env)
  const [row] = await db.select().from(spaces).where(eq(spaces.installation, message.installation))
  if (!row || !env.BLOG_SHOPS?.split(",").includes(row.shop)) {
    return
  }
  const ctx = { env, bucket, row }
  const s = row.manifest.sources.find((source) => source.id === message.source)
  if (!s || !running(ctx, s)) {
    return
  }
  const ticket = uid()
  const where = and(
    scope(ctx, s),
    eq(docs.id, message.document),
    eq(docs.cycle, s.cycle ?? 0),
    eq(docs.state, message.stage)
  )
  const [doc] = await db
    .update(docs)
    .set({ ticket, due: Date.now() + lease })
    .where(and(where, eq(docs.ticket, message.ticket)))
    .returning()
  if (!doc) {
    return
  }
  let update: Update
  try {
    update = await processEntry(ctx, s, doc, message.stage)
  } catch (error) {
    const reason = error instanceof CrawlFailure || error instanceof Rejected ? error.message : "unavailable"
    // A busy index holds up the entire publication. Give it more time without increasing page traffic.
    const retries = doc.kind === "map" && reason === "busy" ? 6 : 3
    if (error instanceof CrawlFailure && !error.wait) {
      const outcome = reason === "size" ? "review" : "skipped"
      update = { state: doc.kind === "map" ? "failed" : outcome, reason }
    } else if (
      doc.attempts >= retries ||
      message.stage === "clean" ||
      (error instanceof Rejected && reason === "feed")
    ) {
      update = { state: message.stage === "clean" ? "review" : "failed", reason }
    } else {
      const wait = error instanceof CrawlFailure ? error.wait : 0
      update = {
        state: doc.state,
        reason,
        due: Date.now() + Math.max(wait, 30 * 2 ** doc.attempts) * 1000,
        attempts: doc.attempts + 1
      }
    }
  }
  const latest = await workspace(env, row.shop)
  const current = latest?.manifest.sources.find((item) => item.id === s.id)
  const active =
    latest &&
    current &&
    latest.installation === row.installation &&
    current.cycle === s.cycle &&
    running({ ...ctx, row: latest }, current)
  if (update.state === "review" || update.state === "skipped") {
    // Never revive an older body on a later 304 for newly rejected content.
    update = {
      ...update,
      etag: null,
      body: null,
      bytes: 0,
      vector: null,
      version: null,
      signature: null,
      indexed: false,
      excerpt: null
    }
  }
  const changed = active
    ? await db
        .update(docs)
        .set({ ticket: null, due: 0, attempts: 0, reason: null, ...update })
        .where(and(where, eq(docs.ticket, ticket)))
        .returning({ id: docs.id })
    : []
  if (!changed.length) {
    if (!current || !latest || latest.installation !== row.installation) {
      if (update.indexed) {
        await env.BLOG_VECTORS?.deleteByIds([doc.id])
      }
      for (const key of [update.raw, update.body, update.vector]) {
        if (key) {
          await bucket.delete(row.installation + "/" + key)
        }
      }
    }
    return
  }
  if (update.reason === "busy" && update.due && message.stage === "fetch") {
    // Revoke outstanding fetch tickets for this source while the origin is throttling.
    await db
      .update(docs)
      .set({ ticket: null, due: update.due })
      .where(and(scope(ctx, s), eq(docs.cycle, doc.cycle), eq(docs.state, "fetch"), ne(docs.id, doc.id)))
  }
  if (update.state === "clean" || update.state === "embed") {
    await pump(ctx, s, update.state)
  }
  // An unchanged sitemap entry can go straight to reindexing with no page fetch
  // to wake up the embedding queue. Dispatch those cached vectors immediately.
  if (doc.kind === "map" && env.BLOG_VECTORS && !update.reason) {
    await pump(ctx, s, "embed")
  }
  if (doc.kind === "map" || message.stage !== update.state || update.due) {
    await pump(ctx, s, message.stage)
  }
}
