import { and, asc, eq, lte, inArray } from "drizzle-orm"
import { activeJob } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { database } from "../db"
import { blogWorkspaces as spaces } from "../db/schema"
import type { Env } from "../shopify"
import { dispatchArchive, refreshArchive } from "./archive"
import { feedback, processModel, reconcileCharges } from "./assistant"
import { applyAutomaticLinks } from "./autoLinks"
import { discardExpired } from "./catalog"
import { CrawlFailure } from "./publication"
import { refresh } from "./sources"
import {
  type Context,
  type Work,
  commit,
  end,
  enqueue,
  ensure,
  nextBillingCheck,
  nextScan,
  put,
  read,
  Rejected,
  sweep,
  syncEnabled,
  uid,
  workspace
} from "./storage"
import { startStore, isStoreJob, queueStore, consumeStore } from "./storeSync"

const minute = 60000
// Only keep fixed categories and HTTP status codes. Provider responses, SQL, source URLs and
// article text must never reach logs or merchant-visible errors.
function diagnosis(error: unknown) {
  if (error instanceof CrawlFailure && error.status) {
    return "Publication HTTP " + error.status
  }
  const message = error instanceof Error ? error.message : ""
  const http = /^(Prompt|OpenRouter|The Admin API|Langfuse).*?\b([45]\d\d)\b/u.exec(message)
  if (http) {
    return http[1] + " " + http[2]
  }
  if (/d1_error|failed query/iu.test(message)) {
    return "database"
  }
  if (/^R2|^put:|^get:/iu.test(message)) {
    return "storage"
  }
  if (/aierror|inference|embedding|workers ai/iu.test(message)) {
    return "embedding"
  }
  if (/subrequests/iu.test(message)) {
    return "subrequests"
  }
  if (/prompt/iu.test(message)) {
    return "prompt"
  }
  if (/timeout|timed out/iu.test(message)) {
    return "timeout"
  }
  const frame = error instanceof Error ? error.stack?.match(/index\.js:\d+:\d+/gu)?.slice(0, 3) : undefined
  return [error instanceof TypeError ? "type" : "unavailable", ...(frame ?? [])].join(" ")
}
export function isBlogMessage(body: unknown): body is { installation: string; job: string } {
  return isRecord(body) && typeof body.installation === "string" && typeof body.job === "string"
}
async function execute(ctx: Context, job: Work, checkpoint: () => Promise<void>) {
  const m = ctx.row.manifest
  switch (job.kind) {
    case "refresh": {
      const source = m.sources.find((s) => s.id === job.target)
      ensure(source?.kind === "feed", "stale")
      return source.archive ? refreshArchive(ctx, source, job) : refresh(ctx, source)
    }
    case "probe": {
      const object = await put(ctx, job.id)
      ensure((await read(ctx, object.key)) === job.id, "storage")
      await ctx.bucket.delete(ctx.row.installation + "/" + object.key)
      return true
    }
    case "scores":
      return feedback(ctx, job, checkpoint)
    case "manual":
    case "reminder":
      return true
    default:
      return processModel(ctx, job, checkpoint)
  }
}
/** Separate queue deliveries can race a manual save. Merge only records unchanged since the claim. */
function merge<T extends { id: string }>(before: T[], local: T[], remote: T[]) {
  for (const item of local) {
    const base = before.find((v) => v.id === item.id)
    if (JSON.stringify(base) === JSON.stringify(item)) {
      continue
    }
    const pos = remote.findIndex((v) => v.id === item.id)
    ensure(JSON.stringify(remote[pos]) === JSON.stringify(base), "changed")
    if (pos === -1) {
      remote.unshift(item)
    } else {
      remote[pos] = item
    }
  }
}
export async function consumeBlog(env: Env, message: { installation: string; job: string }) {
  const bucket = env.BLOG_CONTENT
  if (!bucket) {
    return
  }
  const [row] = await database(env).select().from(spaces).where(eq(spaces.installation, message.installation))
  if (!row || row.paused || !env.BLOG_SHOPS?.split(",").includes(row.shop)) {
    return
  }
  const ctx = { env, row, bucket }
  const m = row.manifest
  const wake = message.job.startsWith("feedback/")
  const job = m.jobs.find((j) => j.id === (wake ? message.job.slice("feedback/".length) : message.job))
  if (wake) {
    // A delayed nudge holds no lease. A cancellation, competing delivery or cron claim wins.
    if (
      !job ||
      job.state !== "waiting" ||
      !awaitingFeedback(job) ||
      job.due > Date.now() ||
      m.jobs.some((j) => j.lease && j.lease > Date.now() && !isStoreJob(m, j))
    ) {
      return
    }
    job.state = "queued"
  }
  if (job && nextBillingCheck(m, job) <= Date.now()) {
    await reconcileCharges(ctx, job)
    await commit(ctx, true)
    return
  }
  if (!job || job.state !== "queued" || job.due > Date.now()) {
    return
  }
  if (isStoreJob(m, job)) {
    return consumeStore(ctx, job.id)
  }
  if (job.kind === "draft") {
    job.eligible ??= Math.max(job.due, job.created)
  }
  job.state = "working"
  job.diagnostic = undefined
  job.attempts++
  job.lease = Date.now() + 5 * minute
  job.ticket = uid()
  await commit(ctx)
  let base = structuredClone(m)
  try {
    const done = await execute(ctx, job, async () => {
      await commit(ctx)
      base = structuredClone(m)
    })
    if (done) {
      end(job, "done", job.reason)
      await applyAutomaticLinks(ctx, job)
    } else {
      job.state = "waiting"
      job.lease = undefined
      job.ticket = undefined
    }
  } catch (error) {
    const fallback = job.charged ? "uncertain" : "unavailable"
    const reason = error instanceof Rejected ? error.message : fallback
    job.diagnostic = {
      step: job.workflow?.[job.snapshots?.length ?? 0] ?? job.kind,
      problem: error instanceof Rejected ? reason : diagnosis(error)
    }
    const source = m.sources.find((s) => s.id === job.target)
    const wait = error instanceof CrawlFailure ? error.wait * 1000 : 0
    if (source) {
      source.retry = Date.now() + Math.max(60 * minute, wait)
      if (
        reason === "denied" ||
        (error instanceof Error && /access denied|access scope|unauthorized|forbidden/iu.test(error.message))
      ) {
        source.unavailable = true
      }
    }
    if (job.kind === "scores" && job.charged && job.stage === "review/answer" && job.deliveredSpan && !job.observed) {
      // The article is already in Langfuse. Resume with read-only score collection.
      job.observed = true
      job.unpriced = true
      job.state = "waiting"
      job.due = Date.now() + 30000
      job.lease = undefined
    } else if ((job.kind === "scores" || job.kind === "refresh") && reason === "unavailable" && job.attempts < 6) {
      job.state = "waiting"
      job.due = Date.now() + Math.max(minute * 2 ** job.attempts, wait)
      job.lease = undefined
    } else {
      end(
        job,
        ["budget", "paused", "covered", "researchGap", "editorialHold"].includes(reason) ? "blocked" : "failed",
        reason
      )
    }
  }
  try {
    await commit(ctx)
  } catch (error) {
    if (!(error instanceof Rejected) || error.message !== "changed") {
      throw error
    }
    const latest = await workspace(env, row.shop)
    if (!latest || latest.paused || latest.installation !== row.installation) {
      return
    }
    const other = latest.manifest
    const original = base.jobs.find((j) => j.id === job.id)
    if (
      !original ||
      !other.jobs.some((j) => j.id === job.id && j.ticket === original.ticket && j.state === "working")
    ) {
      return
    }
    merge(base.articles, m.articles, other.articles)
    merge(base.sources, m.sources, other.sources)
    merge(base.ideas, m.ideas, other.ideas)
    merge(base.jobs, m.jobs, other.jobs)
    await commit({ env, row: latest, bucket })
  }
  const source = m.sources.find((s) => s.id === job.target)
  if (source?.archive && job.state === "waiting") {
    await dispatchArchive(ctx, source)
  }
  if (job.kind !== "refresh" && env.BLOG_JOBS?.sendBatch) {
    // Continue ready work without paying a minute of cron latency for each model call.
    // Re-read after the commit to honor cancellations, input edits and other consumers.
    const latest = await workspace(env, row.shop)
    if (!latest || latest.paused || latest.installation !== row.installation) {
      return
    }
    const next = takeReady(latest.manifest, Date.now())
    if (next) {
      try {
        await commit({ env, bucket, row: latest }, true)
      } catch (error) {
        if (error instanceof Rejected && error.message === "changed") {
          return
        }
        throw error
      }
      await env.BLOG_JOBS.sendBatch([{ body: { installation: row.installation, job: next.id } }])
    } else {
      const now = Date.now()
      const soon = latest.manifest.jobs
        .filter((j) => j.state === "waiting" && awaitingFeedback(j) && j.due > now && j.due <= now + 60000)
        .toSorted((a, b) => a.due - b.due)[0]
      if (soon) {
        await env.BLOG_JOBS.send(
          { installation: row.installation, job: "feedback/" + soon.id },
          { delaySeconds: Math.ceil((soon.due - now) / 1000) }
        )
      }
    }
  }
}
function awaitingFeedback(job: Work) {
  return (
    (job.kind === "scores" && (job.observed || job.stage === "scoring")) ||
    ((job.kind === "review" || job.kind === "draft") &&
      ["planning/reader", "review/links"].includes(job.workflow?.[job.snapshots?.length ?? 0] ?? ""))
  )
}
function takeReady(m: Context["row"]["manifest"], now: number) {
  if (m.jobs.some((j) => j.lease && j.lease > now && !isStoreJob(m, j))) {
    return
  }
  const job = m.jobs
    .filter((j) => j.state === "waiting" && j.due <= now && !isStoreJob(m, j))
    .toSorted((a, b) => a.due - b.due)[0]
  if (job && !(job.kind === "draft" && job.due < now - 30 * minute)) {
    job.state = "queued"
    job.lease = now + 5 * minute
    return job
  }
}
export async function dispatchBlog(env: Env, now: number) {
  const bucket = env.BLOG_CONTENT
  if (!bucket || !env.BLOG_SHOPS?.length) {
    return
  }
  const shops = env.BLOG_SHOPS.split(",")
  ensure(shops.length <= 90, "capacity")
  const due = await database(env)
    .select()
    .from(spaces)
    .where(and(eq(spaces.paused, false), lte(spaces.due, now), inArray(spaces.shop, shops)))
    .orderBy(asc(spaces.due))
    .limit(10)
  for (const row of due) {
    const ctx = { env, row, bucket }
    const m = row.manifest
    for (const job of m.jobs) {
      if (job.lease && job.lease <= now) {
        if (job.charged) {
          end(job, "failed", "uncertain")
        } else {
          job.lease = undefined
          job.state = "waiting"
        }
      }
      if (job.kind === "draft" && job.state === "waiting" && job.due < now - 30 * minute) {
        end(job, "missed")
      }
    }
    if (m.sweep <= now || m.purge.length) {
      if (!m.cursor && !m.purge.length) {
        await discardExpired(ctx)
      }
      await sweep(ctx)
    }
    for (const s of m.sources) {
      if (syncEnabled(m, s) && nextScan(s) <= now && !m.jobs.some((j) => j.target === s.id && activeJob(j))) {
        if (s.kind === "feed") {
          enqueue(m, "refresh", s.id, s.url, "system", now)
        } else {
          startStore(m, "system", now)
        }
      }
    }
    const batch = queueStore(m, row.installation, now)
    const job = takeReady(m, now) ?? m.jobs.find((j) => nextBillingCheck(m, j) <= now)
    await commit(ctx)
    if (batch.length && env.BLOG_JOBS?.sendBatch) {
      await env.BLOG_JOBS.sendBatch(batch)
    } else {
      for (const { body } of batch) {
        if (env.BLOG_JOBS) {
          await env.BLOG_JOBS.send(body)
        } else {
          await consumeBlog(env, body)
        }
      }
    }
    if (job) {
      const message = { installation: row.installation, job: job.id }
      if (env.BLOG_JOBS) {
        await env.BLOG_JOBS.send(message)
      } else {
        await consumeBlog(env, message)
      }
    }
  }
}
