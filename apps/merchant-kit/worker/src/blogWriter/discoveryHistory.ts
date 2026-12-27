import type { Evidence } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { topicKey } from "./coverage"
import { tokens } from "./inspiration"
import { read, type Context, type Work } from "./storage"

type Slate = { archive: string[]; products: string[]; searches: string[] }
export type DiscoveryHistory = {
  recent: { title: string; question: string }[]
  material: string[]
  articles: [string, string][]
  shown: Slate[]
  terms: string[]
  queries: string[]
}

type Identity = Pick<Evidence, "id" | "source" | "version">
const materialKey = (item: Identity) => JSON.stringify([item.source, item.id, item.version])

// An updated article can return. A syndicated copy with a different id and the
// same headline shouldn't immediately put yesterday's question back on the list.
export function unusedMaterial(history?: DiscoveryHistory) {
  const used = new Set(history?.material)
  const articles = new Map(history?.articles)
  return (item: Identity & Pick<Evidence, "title" | "kind">) => {
    const original = item.kind === "feed" ? articles.get(topicKey(item.title)) : undefined
    return !used.has(materialKey(item)) && (!original || original === item.id)
  }
}

// A shared phrase is a reason to explore other subjects first. It can't tell
// us whether a related article answers a different question, so keep it eligible.
function phrases(text: string) {
  const words = [...tokens(text)]
  return words.slice(1).map((word, i) => words[i] + " " + word)
}

// Prefer unseen choices, then the least recently offered. Within a batch
// prefer different subjects to near copies of a previous lead.
export function rotation(history: DiscoveryHistory | undefined, key: keyof Slate) {
  const recent = new Set(history?.recent.flatMap((p) => [...phrases(p.title), ...phrases(p.question)]))
  const rank = new Map<string, number>()
  for (const [index, slate] of (history?.shown ?? []).entries()) {
    for (const value of slate[key]) {
      if (!rank.has(value)) {
        rank.set(value, (history?.shown.length ?? 0) - index)
      }
    }
  }
  const scores = new Map<string, number>()
  return (text: string) => {
    const cached = scores.get(text)
    if (cached !== undefined) {
      return cached
    }
    const age = rank.get(topicKey(text)) ?? 0
    const score = age * 2 + Number(recent.size > 0 && phrases(text).some((pair) => recent.has(pair)))
    scores.set(text, score)
    return score
  }
}

function slate(input: unknown): Slate {
  const signals = isRecord(input) ? input : {}
  const keys = (rows: unknown, field: string) =>
    Array.isArray(rows)
      ? rows.flatMap((row: unknown) => {
          const value = isRecord(row) ? row[field] : row
          return typeof value === "string" ? [topicKey(value)] : []
        })
      : []
  return {
    archive: keys(signals.archive ?? input, "title"),
    products: keys(signals.products, "title"),
    searches: keys(signals.searches, "term")
  }
}

// Use this installation's saved planning runs, including pitches that never
// became approved ideas. No article bodies or raw passages go to the next job.
export async function discoveryHistory(ctx: Context, job: Work): Promise<DiscoveryHistory> {
  const m = ctx.row.manifest
  const prior = m.jobs
    .filter(
      (j) =>
        j.id !== job.id && j.kind === "ideas" && !j.title && j.libraryKey && j.snapshots?.length && j.state === "done"
    )
    .slice(0, 8)
  const recent: DiscoveryHistory["recent"] = []
  const material = new Set<string>()
  const articles = new Map<string, string>()
  const terms = new Set(m.ideas.flatMap((i) => i.keywords ?? []).map(topicKey))
  const queries = prior.flatMap((j) => j.research?.questions ?? []).map(topicKey)
  const batches = await Promise.all(
    prior.map(async (j) => {
      const snapshot = async (step: string) => {
        const key = j.snapshots?.[j.workflow?.indexOf(step) ?? -1]
        return key ? read<{ input: Record<string, unknown>; output: Record<string, unknown> }>(ctx, key) : undefined
      }
      const [pins, proposals, scout] = await Promise.all([
        j.libraryKey ? read<Evidence[]>(ctx, j.libraryKey) : [],
        snapshot("planning/candidates"),
        snapshot("planning/discover")
      ])
      return { pins, pitches: proposals?.output.ideas, shown: slate(scout?.input.articles) }
    })
  )
  for (const [index, { pins, pitches }] of batches.entries()) {
    for (const pin of pins) {
      material.add(materialKey(pin))
      if (pin.kind === "feed") {
        articles.set(topicKey(pin.title), pin.id)
      }
    }
    if (!Array.isArray(pitches)) {
      continue
    }
    for (const pitch of pitches) {
      if (isRecord(pitch) && typeof pitch.title === "string" && typeof pitch.question === "string") {
        recent.push({ title: pitch.title.slice(0, 250), question: pitch.question.slice(0, 240) })
        // A held pitch cools down for one batch. Saved ideas still own their keywords.
        if (index === 0 && typeof pitch.searchTerm === "string" && pitch.searchTerm) {
          terms.add(topicKey(pitch.searchTerm))
        }
      }
    }
  }
  job.sources = [...new Set([...(job.sources ?? []), ...batches.flatMap((b) => b.pins.map((p) => p.source))])]
  return {
    recent,
    material: [...material],
    articles: [...articles],
    shown: batches.map((b) => b.shown),
    terms: [...terms],
    queries
  }
}
