import { and, eq } from "drizzle-orm"
import { activeJob, storeKinds } from "../../../shared/blogWriter"
import { chunks, database } from "../db"
import { blogDocuments as docs } from "../db/schema"
import { dispatchArchive, refreshArchive, retireArticle, storeArticle } from "./archive"
import { generations, stage, summarize } from "./catalog"
import { scope } from "./embeddings"
import { background, entry, storeItem } from "./sources"
import {
  commit,
  day,
  end,
  enqueue,
  ensure,
  Rejected,
  shopifySyncEnabled,
  storeReady,
  uid,
  workspace,
  type Context,
  type Manifest,
  type Source,
  type Work
} from "./storage"
import { storeBatch } from "./storeExport"

export function isStoreJob(m: Manifest, j: Work) {
  return j.kind === "refresh" && m.sources.some((s) => s.kind !== "feed" && s.id === j.target)
}

export function startStore(m: Manifest, actor: string, now: number) {
  if (!shopifySyncEnabled(m) || !storeReady(m) || m.jobs.some((j) => activeJob(j) && isStoreJob(m, j))) {
    return
  }
  const sources = m.sources.filter((s) => s.kind !== "feed")
  const delta = sources.every(
    (s) => s.catalog?.length && s.catalog.length < 14 && s.full && s.watermark && now - s.full < 7 * day
  )
  for (const s of sources) {
    if (s.progress?.stage === "ready") {
      continue
    }
    if (!s.transfer) {
      const cycle = Math.max(now, (s.cycle ?? 0) + 1, (s.watermark ?? 0) + 1)
      s.attempted = now
      s.transfer = { cycle, offset: 0, base: "", skipped: 0, failures: 0 }
      s.progress = { stage: "counting", processed: 0, delta }
      s.cycle = cycle
    } else {
      s.transfer.failures = 0
      s.transfer.restarts = 0
    }
    enqueue(m, "refresh", s.id, s.kind, actor, now)
  }
}

export function queueStore(m: Manifest, installation: string, now: number) {
  return m.jobs
    .filter((j) => isStoreJob(m, j) && j.state === "waiting" && j.due <= now)
    .map((j) => {
      j.state = "queued"
      j.lease = now + 300000
      return { body: { installation, job: j.id } }
    })
}

async function advance(ctx: Context, s: Source, job: Work) {
  const { transfer: t, progress: p, kind } = s
  ensure(t && p && kind !== "feed", "stale")
  if (p.stage !== "preparing") {
    const hasExport = !!t.bulk
    const batch = await storeBatch(await background(ctx), s)
    if (!batch) {
      // Check short exports early. Keep the regular interval for longer ones.
      job.due = Date.now() + (hasExport ? 5000 : 1000)
      return false
    }
    const results = []
    for (const part of chunks(batch.nodes, s.archive ? 4 : 32)) {
      const docs = await Promise.all(
        part.map(async (node) => {
          ensure(typeof node.id === "string" && !!node.id && typeof node.title === "string", "invalidExport")
          const item = storeItem(kind, t.base, node)
          if (s.archive && kind === "articles") {
            if (item) {
              await storeArticle(ctx, s, item)
            } else if (p.delta) {
              await retireArticle(ctx, s, node.id)
            }
          }
          return { id: node.id, doc: item ? await entry(s, item) : undefined }
        })
      )
      results.push(...docs)
    }
    const changes = await stage(ctx, s, t.cycle, results)
    if (changes) {
      t.changed = true
    }
    s.fetched = Date.now()
    p.processed += results.length
    t.skipped += results.filter((item) => !item.doc).length
    p.skipped = t.skipped
    p.stage = batch.more ? "importing" : "preparing"
    if (batch.more) {
      return false
    }
    const stats = await summarize(ctx, s)
    t.published = stats.count
    t.bytes = stats.bytes
  }
  if (s.archive) {
    if (job.attempts === 1 && job.actor !== "system") {
      await database(ctx.env)
        .update(docs)
        .set({ state: "embed", attempts: 0, due: 0, ticket: null })
        .where(and(scope(ctx, s), eq(docs.cycle, t.cycle), eq(docs.state, "failed")))
    }
    if (!(await refreshArchive(ctx, s, job))) {
      job.due = Math.min(job.due, Date.now() + 5000)
      return false
    }
  }
  p.stage = "ready"
  return true
}

/** One workspace compare-and-swap publishes all three indexes. Siblings may finish in any order. */
function publish(m: Manifest) {
  const sources = m.sources.filter((s) => s.kind !== "feed")
  if (sources.length !== storeKinds.length || !sources.every((s) => s.progress?.stage === "ready")) {
    return
  }
  const completed = Date.now()
  for (const s of sources) {
    const { transfer: t, progress: p } = s
    ensure(t && p && t.published !== undefined && t.bytes !== undefined)
    if (!p.delta || t.changed) {
      s.catalog = generations(s)
    }
    s.index = undefined
    s.completed = completed
    s.watermark = t.cycle
    s.count = t.published
    s.bytes = t.bytes
    s.skipped = t.skipped
    s.unavailable = false
    s.retry = undefined
    if (!p.delta) {
      s.full = t.cycle
    }
    s.unchanged = p.delta && !t.changed
    if (!s.unchanged) {
      s.changed = completed
    }
    s.progress = undefined
    s.transfer = undefined
  }
}

async function atomic(ctx: Context, change: (m: Manifest) => boolean) {
  for (let attempt = 0; attempt < 6; attempt++) {
    if (ctx.row.paused || !shopifySyncEnabled(ctx.row.manifest) || !change(ctx.row.manifest)) {
      return false
    }
    try {
      await commit(ctx, true)
      return true
    } catch (error) {
      if (!(error instanceof Rejected && error.message === "changed")) {
        throw error
      }
      const next = await workspace(ctx.env, ctx.row.shop)
      if (!next || next.installation !== ctx.row.installation) {
        return false
      }
      ctx.row = next
    }
  }
  throw new Rejected("changed")
}

function interrupt(s: Source, j: Work, error: unknown) {
  const t = s.transfer
  ensure(t)
  const message = error instanceof Error ? error.message : ""
  const denied = /denied|access scope|unauthorized|forbidden|answered 40[13]/iu.test(message)
  if (denied) {
    s.unavailable = true
  }
  if (["Expired export", "invalidRange", "invalidExport", "paginationLimit"].includes(message)) {
    const cycle = Math.max(t.cycle + 1, Date.now())
    s.cycle = cycle
    s.transfer = { cycle, offset: 0, base: "", skipped: 0, failures: t.failures, restarts: (t.restarts ?? 0) + 1 }
    s.progress = { stage: "counting", processed: 0, delta: s.progress?.delta ?? false }
  }
  ensure(s.transfer)
  const attempts = ++s.transfer.failures
  if (
    !denied &&
    attempts < 5 &&
    (s.transfer.restarts ?? 0) < 3 &&
    !["importFailed", "paginationLimit"].includes(message)
  ) {
    j.state = "waiting"
    j.due = Date.now() + 60000 * 2 ** attempts
    j.reason = "unavailable"
  } else {
    end(j, "failed", denied ? "denied" : "importFailed")
  }
}

/** Each queue task owns one source. Concurrent edits and other tasks can advance the
 * workspace independently. A canceled ticket can never commit or start another chunk. */
export async function consumeStore(ctx: Context, id: string) {
  const ticket = uid()
  const claimed = await atomic(ctx, (m) => {
    const job = m.jobs.find((j) => j.id === id)
    if (!job || job.state !== "queued" || job.due > Date.now() || !isStoreJob(m, job)) {
      return false
    }
    job.ticket = ticket
    job.state = "working"
    job.lease = Date.now() + 300000
    job.attempts++
    job.reason = undefined
    return true
  })
  if (!claimed) {
    return
  }
  const manifest = ctx.row.manifest
  const job = structuredClone(manifest.jobs.find((j) => j.id === id))
  ensure(job)
  const original = manifest.sources.find((s) => s.id === job.target)
  ensure(original?.transfer)
  let s = structuredClone(original)
  job.due = Date.now()
  job.lease = undefined
  job.ticket = undefined
  try {
    const done = await advance(ctx, s, job)
    if (s.transfer) {
      s.transfer.failures = 0
    }
    if (done) {
      end(job, "done")
    } else {
      job.state = "waiting"
    }
  } catch (error) {
    s = structuredClone(original)
    interrupt(s, job, error)
  }
  const queue = ctx.env.BLOG_JOBS
  const delaySeconds = Math.max(0, Math.ceil((job.due - Date.now()) / 1000))
  if (queue && job.state === "waiting") {
    job.state = "queued"
    job.lease = job.due + 300000
  }
  const saved = await atomic(ctx, (m) => {
    const index = m.jobs.findIndex((j) => j.id === id && j.ticket === ticket)
    const pos = m.sources.findIndex(
      (source) => source.id === s.id && source.transfer?.cycle === original.transfer?.cycle
    )
    if (index < 0 || pos < 0) {
      return false
    }
    m.jobs[index] = structuredClone(job)
    m.sources[pos] = structuredClone(s)
    publish(m)
    return true
  })
  if (!saved) {
    return
  }
  if (queue && job.state === "queued") {
    await queue.send({ installation: ctx.row.installation, job: id }, { delaySeconds })
  }
  if (s.archive && activeJob(job) && !job.reason) {
    await dispatchArchive(ctx, s)
  }
}
