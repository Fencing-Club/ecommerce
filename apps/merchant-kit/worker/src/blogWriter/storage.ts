import { and, eq, inArray, lt } from "drizzle-orm"
import {
  activeJob,
  storeKinds,
  type Article,
  type BlogSource,
  type Job,
  type JobKind,
  type Workspace,
  type DocBody,
  type Idea
} from "../../../shared/blogWriter"
import { database } from "../db"
import { blogDocuments as docs, blogWorkspaces as spaces } from "../db/schema"
import type { Env } from "../shopify"
import type { Answer } from "./answer"
import { panelForRun, type ArticlePanel } from "./generation"

export interface ContentBucket {
  put(
    key: string,
    content: string,
    options?: { onlyIf: { etagMatches: string } | { etagDoesNotMatch: string } }
  ): Promise<{ size: number; etag: string } | null>
  get(key: string): Promise<{ etag: string; json<T>(): Promise<T> } | null>
  list(options: {
    prefix: string
    limit: number
    cursor?: string
  }): Promise<{ objects: { key: string; uploaded: Date }[]; truncated: boolean; cursor?: string }>
  delete(key: string | string[]): Promise<void>
}
export type Source = BlogSource & {
  owner?: string
  // Reviewed import settings for an approved publication. Never supplied by a browser request.
  publication?: {
    baseline?: string
    headlines?: boolean
    language?: string
    directChildren?: boolean
    excludedPaths?: string[]
  }
  cycle?: number
  delay?: number
  robots?: { allow: boolean; path: string }[]
  cleanupVersion?: number
  index?: string
  catalog?: number[]
  transfer?: {
    cycle: number
    cursor?: string
    bulk?: string
    offset: number
    skipped: number
    base: string
    published?: number
    bytes?: number
    failures: number
    changed?: boolean
    restarts?: number
  }
  full?: number
  watermark?: number
  retry?: number
}
export type Work = Job & {
  /** Runs saved before sampling required the full set of article checks. */
  articlePanel?: ArticlePanel
  evaluationSkipped?: boolean
  answer?: Answer
  answerKey?: string
  answerSpan?: string
  deliveredSpan?: string
  gradingSlot?: { key: string; etag: string }
  recheck?: string[]
  pausedJudges?: string[]
  reviewedLinks?: string[]
  productEditsKey?: string
  originality?: { step: string; sourceId: string; evaluation: string }[]
  rejectedCopy?: boolean
  answerCost?: number
  originalKeywords?: string[]
  originalReader?: string
  diagnostic?: { step: string; problem: string }
  suggestions?: string[]
  update?: Idea["update"]
  unpriced?: boolean
  billingChecks?: number
  grading?: Record<string, { usd: number; complete: boolean; retry: boolean }>
  eligible?: number
  input?: string
  result?: string
  storeSources?: string[]
  destinationsKey?: string
  storePlanKey?: string
  searchKey?: string
  searchDemand?: { term: string; volume: number; referenceUrls?: string[]; opportunity?: number; related?: string[] }[]
  opportunities?: { term: string; gap: string }[]
  libraryKey?: string
  researchKey?: string
  workflow?: string[]
  additionalFrom?: number
  snapshots?: string[]
  lease?: number
  ticket?: string
  actor: string
  span?: string
  trace?: string
  observed?: boolean
  settings?: Workspace["settings"]
  idea?: Idea
  purpose?: string
  question?: string
  charged?: number
  intermediate?: { key: string; span: string }
  prompts?: Record<string, number>
  sources?: string[]
}
export type Manifest = Pick<Workspace, "settings" | "ideas" | "articles" | "competitors" | "keywords"> & {
  shopifySync?: boolean
  // A background progress checkpoint doesn't invalidate an editor's open form.
  editorVersion?: number
  coverage?: string
  storeVectors?: string
  marketResearch?: {
    batch: string
    market: string
    started: number
    key?: string
    attemptKey?: string
    completed?: number
  }
  sources: Source[]
  jobs: Work[]
  sweep: number
  cursor?: string
  purge: string[]
  budget: { day: string; calls: number }
  researchBudget?: { day: string; calls: number }
}
export type Space = typeof spaces.$inferSelect
export type Context = { env: Env; row: Space; bucket: ContentBucket }
export class Rejected extends Error {}
export function ensure(condition: unknown, reason = "invalid"): asserts condition {
  if (!condition) {
    throw new Rejected(reason)
  }
}
export const uid = () => crypto.randomUUID().replaceAll("-", "")
export const day = 86400000
export async function digest(value: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("")
}
export function initialSpace(shop: string, zone: string): Space {
  const manifest: Manifest = {
    shopifySync: true,
    settings: {
      zone,
      language: "English",
      voice: "",
      author: "",
      blog: "",
      style: "",
      sync: true,
      automation: false,
      dailyLimit: 20
    },
    sources: [],
    ideas: [],
    articles: [],
    jobs: [],
    sweep: Date.now() + day,
    purge: [],
    budget: { day: "", calls: 0 }
  }
  return { shop, installation: uid(), version: 1, paused: false, due: manifest.sweep, manifest }
}
export async function workspace(env: Env, shop: string) {
  const [row] = await database(env).select().from(spaces).where(eq(spaces.shop, shop))
  return row
}
export function shopifySyncEnabled(m: Manifest) {
  return m.shopifySync ?? m.settings.sync
}
export function storeReady(m: Manifest) {
  return storeKinds.every((kind) => m.sources.some((s) => s.kind === kind && !s.paused && s.cadence === "daily"))
}
export function syncEnabled(m: Manifest, source: Source) {
  if (source.kind === "feed") {
    return m.settings.sync && !source.paused
  }
  return shopifySyncEnabled(m) && storeReady(m)
}
export function nextScan(source: Source) {
  if (source.transfer) {
    return Number.MAX_SAFE_INTEGER
  }
  return Math.max(source.retry ?? 0, (source.completed ?? 0) + (source.cadence === "daily" ? day : 7 * day))
}
// Judge usage can arrive after the score. Keep finished grades available while the invoice settles.
export function nextBillingCheck(m: Manifest, job: Work) {
  const minutes = [2, 5, 15][job.billingChecks ?? 0]
  if (
    m.settings.automation &&
    job.kind === "scores" &&
    (job.state === "done" || (job.state === "failed" && job.reason === "incomplete")) &&
    job.finished !== undefined &&
    job.unpriced &&
    minutes !== undefined &&
    job.grading &&
    Object.values(job.grading).some((entry) => !entry.complete)
  ) {
    return job.finished + minutes * 60000
  }
  return Infinity
}
export function nextDue(m: Manifest) {
  const due = [m.sweep]
  if (m.purge.length) {
    due.push(0)
  }
  for (const j of m.jobs) {
    if (activeJob(j)) {
      due.push(j.lease ?? j.due)
    } else {
      due.push(nextBillingCheck(m, j))
    }
  }
  for (const s of m.sources) {
    if (syncEnabled(m, s) && !m.jobs.some((j) => j.target === s.id && activeJob(j))) {
      due.push(nextScan(s))
    }
  }
  return Math.min(...due)
}
export async function commit({ env, row }: Context, progressOnly = false) {
  const { shop, installation, version, manifest } = row
  manifest.editorVersion = progressOnly ? (manifest.editorVersion ?? version) : undefined
  ensure(new TextEncoder().encode(JSON.stringify(manifest)).byteLength < 1_650_000, "capacity")
  const result = await database(env)
    .update(spaces)
    .set({ manifest, version: version + 1, due: nextDue(manifest) })
    .where(
      and(
        eq(spaces.shop, shop),
        eq(spaces.installation, installation),
        eq(spaces.version, version),
        eq(spaces.paused, false)
      )
    )
    .returning({ version: spaces.version })
  ensure(result.length, "changed")
  row.version++
}
export async function put(ctx: Context, value: unknown, prefix = "files") {
  const key = prefix + "/" + uid()
  const body = JSON.stringify(value)
  const result = await ctx.bucket.put(ctx.row.installation + "/" + key, body)
  ensure(result?.size === new TextEncoder().encode(body).length, "storage")
  const current = await database(ctx.env)
    .select({ paused: spaces.paused })
    .from(spaces)
    .where(eq(spaces.installation, ctx.row.installation))
  if (!current.length || current[0].paused) {
    await ctx.bucket.delete(ctx.row.installation + "/" + key)
    throw new Rejected("changed")
  }
  return { key, bytes: result.size }
}
export async function read<T>(ctx: Context, key: string) {
  const obj = await ctx.bucket.get(ctx.row.installation + "/" + key)
  ensure(obj, "storage")
  return obj.json<T>()
}
export function enqueue(m: Manifest, kind: JobKind, target: string, title: string, actor: string, due = Date.now()) {
  const job: Work = {
    id: uid(),
    target,
    title: title.slice(0, 180),
    kind,
    actor,
    due,
    created: Date.now(),
    state: "waiting",
    attempts: 0
  }
  if (kind === "draft" || kind === "polish") {
    job.articlePanel = panelForRun(job.id)
  }
  m.jobs.unshift(job)
  return job
}
export function end(job: Work, state: "failed" | "canceled" | "blocked" | "done" | "missed", reason?: string) {
  job.state = state
  job.reason = reason
  job.finished = Date.now()
  job.lease = undefined
  job.ticket = undefined
}
export function articleHead(m: Manifest, id: string, revision: unknown) {
  const article = m.articles.find((a) => a.id === id)
  ensure(article && article.history[0]?.id === revision, "changed")
  return article
}
export async function revise(
  ctx: Context,
  doc: DocBody,
  actor: string,
  id?: string,
  base?: unknown,
  generated = false,
  original?: unknown
) {
  const m = ctx.row.manifest
  const article: Article = id ? articleHead(m, id, base) : { id: uid(), history: [] }
  ensure(!article.pending, "uncertain")
  ensure(!article.remote?.scheduledFor, "scheduledPost")
  const { key, bytes } = await put(ctx, { doc, original })
  if (!id) {
    m.articles.unshift(article)
  }
  article.history.unshift({ id: key, title: doc.title, writer: actor, at: Date.now(), bytes, generated })
  if (m.settings.automation && !generated) {
    const score = enqueue(m, "scores", article.id, doc.title, actor)
    article.history[0].evaluation = score.id
    score.scope = "article"
    score.articlePanel = panelForRun(score.id)
    score.settings = m.settings
    inheritBrief(m, score, article.id)
    score.revision = key
    score.trace = uid()
    score.span = uid().slice(0, 16)
    score.sources = doc.pins.map((pin) => pin.source)
  }
  return { articleId: article.id, revisionId: key }
}
/** Keep the original reader and purpose through subsequent manual edits without restoring old evidence. */
export function inheritBrief(m: Manifest, job: Work, id: string) {
  const original = m.jobs.find((j) => j.kind === "draft" && j.article === id)
  if (job.settings && original?.settings?.strategy) {
    job.settings = { ...job.settings, strategy: original.settings.strategy }
  }
  job.purpose = original?.idea?.brief
  job.question = original?.idea?.question || original?.question || original?.idea?.title
  job.originalKeywords = original?.idea?.keywords
  job.originalReader = original?.idea?.reader
}
export async function pauseBlog(env: Env, shop: string) {
  await database(env).update(spaces).set({ paused: true, due: null }).where(eq(spaces.shop, shop))
}
export async function purgeDocuments(env: Env, installation: string, folder?: string, before?: number) {
  const db = database(env)
  const where = and(
    eq(docs.installation, installation),
    folder ? eq(docs.source, folder) : undefined,
    before ? lt(docs.cycle, before) : undefined
  )
  const rows = await db.select({ id: docs.id }).from(docs).where(where).limit(80)
  if (rows.length) {
    const ids = rows.map((r) => r.id)
    await env.BLOG_VECTORS?.deleteByIds(ids)
    await db.delete(docs).where(and(where, inArray(docs.id, ids)))
  }
  return rows.length < 80
}
export async function eraseBlog(env: Env, shop: string) {
  const row = await workspace(env, shop)
  if (!row) {
    return
  }
  ensure(env.BLOG_CONTENT && row.paused, "storage")
  const bucket = env.BLOG_CONTENT
  while (!(await purgeDocuments(env, row.installation))) {
    // Remove every tenant vector before cascading the workspace deletion.
  }
  for (;;) {
    const page = await bucket.list({ prefix: row.installation + "/", limit: 500 })
    if (page.objects.length) {
      await bucket.delete(page.objects.map((item) => item.key))
    }
    if (!page.truncated) {
      break
    }
  }
  await database(env)
    .delete(spaces)
    .where(and(eq(spaces.installation, row.installation), eq(spaces.paused, true)))
}
/** Sweep only objects that predate any in-flight write. Deleted sources take precedence. */
export async function sweep(ctx: Context) {
  const m = ctx.row.manifest
  const prefix = ctx.row.installation + "/"
  const folder = m.purge[0]
  if (folder && !(await purgeDocuments(ctx.env, ctx.row.installation, folder))) {
    return
  }
  const page = await ctx.bucket.list({
    prefix: prefix + (folder ? folder + "/" : ""),
    limit: 200,
    cursor: folder ? undefined : m.cursor
  })
  const keep = new Set([
    m.coverage,
    m.storeVectors,
    m.marketResearch?.key,
    m.marketResearch?.attemptKey,
    ...m.articles.flatMap((a) => a.history.map((r) => r.id)),
    ...m.sources.flatMap((s) => [s.index, s.publication?.baseline]),
    ...m.jobs.flatMap((j) => [
      j.input,
      j.answerKey,
      j.result,
      j.destinationsKey,
      j.productEditsKey,
      j.storePlanKey,
      j.searchKey,
      j.libraryKey,
      j.researchKey,
      j.intermediate?.key,
      ...(j.snapshots ?? [])
    ])
  ])
  if (!folder) {
    const ids = [
      ...new Set(
        page.objects.flatMap((o) => {
          const [source, area, id] = o.key.slice(prefix.length).split("/")
          return area === "archive" && id && m.sources.some((s) => s.id === source) ? [id] : []
        })
      )
    ]
    for (let i = 0; i < ids.length; i += 80) {
      const refs = await database(ctx.env)
        .select({ raw: docs.raw, body: docs.body, vector: docs.vector })
        .from(docs)
        .where(and(eq(docs.installation, ctx.row.installation), inArray(docs.id, ids.slice(i, i + 80))))
      for (const r of refs) {
        for (const key of [r.raw, r.body, r.vector]) {
          if (key) {
            keep.add(key)
          }
        }
      }
    }
  }
  const obsolete = page.objects.filter(
    (o) => folder || (!keep.has(o.key.slice(prefix.length)) && o.uploaded.getTime() < Date.now() - day)
  )
  if (obsolete.length) {
    await ctx.bucket.delete(obsolete.map((item) => item.key))
  }
  if (folder) {
    if (!page.truncated) {
      m.purge.shift()
    }
  } else {
    m.cursor = page.truncated ? page.cursor : undefined
    m.sweep = Date.now() + (m.cursor ? 60000 : day)
  }
}
