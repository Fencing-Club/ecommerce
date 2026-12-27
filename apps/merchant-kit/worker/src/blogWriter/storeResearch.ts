import type { Evidence, Grade } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { storeDestinations } from "./links"
import { search } from "./sources"
import { ensure, put, read, type Context, type Work } from "./storage"

type Use = { pin: Evidence; need: string; benefit: string; quote: string }
export async function storePlan(ctx: Context, job: Work) {
  return job.storePlanKey ? read<Use[]>(ctx, job.storePlanKey) : []
}

/** Candidates are leads. Only exact, selected evidence may enter the article's claim map. */
export async function findStoreExamples(ctx: Context, job: Work, pins: Evidence[]) {
  if (pins.length >= 8 || !job.storeSources?.length) {
    return []
  }
  if (job.destinationsKey) {
    const saved = await read<Evidence[]>(ctx, job.destinationsKey)
    await search(ctx, "", true, true, saved)
    return saved
  }
  const found = await storeDestinations(ctx, job, pins)
  if (found.length) {
    job.destinationsKey = (await put(ctx, found)).key
    job.sources = [...new Set([...(job.sources ?? []), ...found.map((p) => p.source)])]
  }
  return found
}

export function storeExamples(candidates: Evidence[]) {
  const redact = (s: string) => s.replace(/https?:\/\/\S+/giu, "")
  return candidates.map((p, i) => ({
    id: "S" + (i + 1),
    title: redact(p.title),
    kind: p.kind,
    excerpt: redact(p.excerpt)
  }))
}

export async function chooseExamples(ctx: Context, job: Work, pins: Evidence[], selected: unknown) {
  if (!job.destinationsKey || !Array.isArray(selected)) {
    return
  }
  const found = await read<Evidence[]>(ctx, job.destinationsKey)
  const choices: Use[] = []
  for (const pick of selected) {
    if (!isRecord(pick) || choices.length >= Math.min(3, 8 - pins.length)) {
      continue
    }
    const pin = found.find((_, i) => pick.id === "S" + (i + 1))
    if (
      !pin ||
      [...pins, ...choices.map((v) => v.pin)].some((p) => p.url === pin.url || p.id === pin.id) ||
      typeof pick.quote !== "string" ||
      pick.quote.trim().length < 5 ||
      pick.quote.length > 160 ||
      !pin.excerpt.includes(pick.quote.trim()) ||
      typeof pick.need !== "string" ||
      !pick.need.trim() ||
      pick.need.length > 300 ||
      typeof pick.benefit !== "string" ||
      !pick.benefit.trim() ||
      pick.benefit.length > 300
    ) {
      continue
    }
    choices.push({ pin, need: pick.need.trim(), benefit: pick.benefit.trim(), quote: pick.quote.trim() })
  }
  if (choices.length) {
    job.storePlanKey = (await put(ctx, choices)).key
    if (job.editorial) {
      job.editorial.examples = choices.map(({ pin, need, benefit }) => ({ title: pin.title, need, benefit }))
    }
  }
}

// Article-level assessment of the proposed placements, separate from per-link grades.
const dimensions = ["relevance", "naturalness", "accuracy", "restraint", "opportunities", "independence"]
export function linkAudit(output: Record<string, unknown>, hasPlacements: boolean): Grade[] {
  const criteria = Object.hasOwn(output, "productCoverage") ? [...dimensions, "productCoverage"] : dimensions
  return criteria.flatMap((name, index) => {
    const entry = output[name]
    ensure(
      isRecord(entry) &&
        typeof entry.score === "string" &&
        typeof entry.reason === "string" &&
        entry.reason.trim() &&
        entry.reason.length <= 800
    )
    if ((index < 3 && !hasPlacements) || (name === "productCoverage" && entry.score === "na")) {
      ensure(entry.score === "na")
      return []
    }
    ensure(/^(?:[1-9]|10)$/u.test(entry.score))
    return [
      {
        name: "bw-links-" + (name === "productCoverage" ? "product-coverage" : name),
        value: Number(entry.score),
        comment: entry.reason,
        scale: "1-10" as const
      }
    ]
  })
}
