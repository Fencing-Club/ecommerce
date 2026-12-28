import type { ArticleTiming } from "../../../shared/blogWriter"
import type { Work } from "./storage"

// Timelines are derived from the persisted queue graph. Never add durations
// for overlapping reviews, and never treat a failed check as a completed one.
export function articleTimings(jobs: Work[]) {
  const origins = new Map<string, Work>()
  const children = new Map<string, Work[]>()
  for (const job of jobs) {
    if (job.parent) {
      const list = children.get(job.parent) ?? []
      list.push(job)
      children.set(job.parent, list)
    }
    if (job.kind === "ideas" && job.state === "done") {
      for (const id of job.suggestions ?? []) {
        origins.set(id, job)
      }
    }
  }
  const timings = new Map<string, ArticleTiming>()
  for (const draft of jobs) {
    if (draft.kind !== "draft" || draft.state !== "done" || draft.finished === undefined) {
      continue
    }
    const origin = origins.get(draft.target)
    const requestedAt = origin?.created ?? draft.created
    const draftRequestedAt = draft.eligible ?? draft.created
    const direct = children.get(draft.id) ?? []
    const checks = direct.flatMap((job) => [job, ...(children.get(job.id) ?? [])])
    const costs = (kind: Work["kind"]) =>
      checks.filter((j) => j.kind === kind).reduce((sum, j) => sum + (j.cost ?? 0), 0)
    const ideas = origin?.cost ?? 0,
      drafting = draft.cost ?? 0,
      review = costs("review"),
      grading = costs("scores")
    const retries = checks.reduce(
      (sum, j) =>
        sum + Object.values(j.grading ?? {}).reduce((value, entry) => value + (entry.retry ? entry.usd : 0), 0),
      0
    )
    const search = origin?.searchReview?.charged
    const cost = {
      search,
      ideas,
      drafting,
      review,
      grading,
      total: ideas + drafting + review + grading + (search ?? 0),
      partial: true,
      retries
    }
    const timing: ArticleTiming = {
      requestedAt,
      draftRequestedAt,
      cost,
      draftReadyAt: draft.finished,
      draftMs: draft.finished - draftRequestedAt
    }
    if (origin?.finished !== undefined) {
      timing.discoveryMs = origin.finished - origin.created
      timing.waitMs = Math.max(0, draftRequestedAt - origin.finished)
    } else if (draftRequestedAt > requestedAt) {
      timing.waitMs = draftRequestedAt - requestedAt
    }
    if (
      direct.some((j) => j.kind === "review") &&
      direct.some((j) => j.draftStage === "first") &&
      direct.some((j) => j.draftStage === "final") &&
      checks.every((j) => j.state === "done" && j.finished !== undefined)
    ) {
      timing.completedAt = Math.max(draft.finished, ...checks.map((j) => j.finished ?? 0))
      timing.wallMs = timing.completedAt - requestedAt
      cost.partial = [draft, ...(origin ? [origin] : []), ...checks].some((j) => j.unpriced || j.cost === undefined)
    }
    timings.set(draft.id, timing)
    for (const check of checks) {
      timings.set(check.id, timing)
    }
  }
  return timings
}
