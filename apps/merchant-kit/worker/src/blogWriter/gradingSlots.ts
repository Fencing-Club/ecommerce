import type { ContentBucket, Work } from "./storage"
import { ensure } from "./storage"

// Langfuse fans an observation out to multiple evaluators. OpenRouter reserves credit for
// each in-flight request. Limit submissions across installations, including delayed jobs.
export async function reserveGradingSlot(bucket: ContentBucket, job: Work) {
  ensure(job.span && job.scope)
  const single = job.scope === "link" || job.recheck?.length === 1
  const count = single ? 4 : 2
  const pool = single ? "single" : "panel"
  const start = job.span.charCodeAt(0) % count
  const now = Date.now()
  for (let i = 0; i < count; i++) {
    const key = "internal/grading/" + pool + "/" + ((start + i) % count)
    const current = await bucket.get(key)
    if (current) {
      const lease = await current.json<{ span: string; until: number }>()
      if (lease.until > now) {
        if (lease.span === job.span) {
          job.gradingSlot = { key, etag: current.etag }
          return true
        }
        continue
      }
    }
    const onlyIf = current ? { etagMatches: current.etag } : { etagDoesNotMatch: "*" }
    const body = JSON.stringify({ span: job.span, until: now + 300000 })
    const result = await bucket.put(key, body, { onlyIf })
    if (result) {
      job.gradingSlot = { key, etag: result.etag }
      return true
    }
  }
  // Admission waits are neither grading attempts nor provider failures.
  job.attempts = Math.max(0, job.attempts - 1)
  job.due = now + 9000 + start * 1000
  job.stage = "scoring"
  return false
}

export async function releaseGradingSlot(bucket: ContentBucket, job: Work) {
  if (!job.gradingSlot) {
    return
  }
  // A late response cannot free a slot that has since been reassigned. A failed
  // release expires on its own and must never cause another paid submission.
  const { key, etag } = job.gradingSlot
  await bucket.put(key, JSON.stringify({ span: "", until: 0 }), { onlyIf: { etagMatches: etag } }).catch(() => null)
  job.gradingSlot = undefined
}
