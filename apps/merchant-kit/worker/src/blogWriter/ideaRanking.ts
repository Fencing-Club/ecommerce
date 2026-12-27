import type { Evidence, Idea, IdeaWeights } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { minimumFit } from "./autoLinks"
import { str } from "./content"
import { finalists } from "./discovery"
import { storeDestinations } from "./links"
import { search } from "./sources"
import { type Context, type Work, ensure, put, read } from "./storage"
import { storeExamples } from "./storeResearch"
import { factors, ideaWeights, leads } from "./strategy"

type Factor = keyof IdeaWeights
type Scores = Record<Factor, number | null>
type Link = { id: string; source: string; benefit: string; quote: string }
export type Scorecard = {
  id: string
  candidate: string
  title: string
  term?: string
  intent: number
  sourceId: string
  rejectedLinks: string[]
  reason: string
  eligible: boolean
  scores: Scores
  links: Link[]
}

export function rankIdeas(cards: Scorecard[], weights: IdeaWeights) {
  const active = factors.filter((f) => weights[f] > 0)
  const total = active.reduce((sum, f) => sum + weights[f], 0)
  ensure(total > 0)
  const eligible = cards.filter((c) => c.eligible)
  const missing = active.filter((f) => eligible.some((c) => c.scores[f] === null))
  const rows = missing.length
    ? []
    : eligible
        .map((card) => {
          const contributions = active.map((factor) => ({
            factor,
            points: ((card.scores[factor] ?? 0) * weights[factor]) / total
          }))
          // Use integer products for ties. Divide only once, after summing.
          const score = active.reduce((sum, f) => sum + (card.scores[f] ?? 0) * weights[f], 0) / total
          return {
            id: card.id,
            candidate: card.candidate,
            score,
            contributions,
            reader: card.scores.readerValue,
            depth: card.scores.sourceDepth
          }
        })
        .sort(
          (a, b) =>
            b.score - a.score ||
            (b.reader ?? 0) - (a.reader ?? 0) ||
            (b.depth ?? 0) - (a.depth ?? 0) ||
            a.candidate.localeCompare(b.candidate)
        )
  const gap = (key: Factor) => weights[key] > 0 && eligible.length > 0 && eligible.every((c) => c.scores[key] === 0)
  const productGap = gap("productRelevance")
  const searchGap = gap("searchOpportunity")
  const hold = (productGap && leads(weights, "productRelevance")) || (searchGap && leads(weights, "searchOpportunity"))
  const winner = hold ? undefined : rows[0]?.id
  return {
    weights,
    rows,
    missing,
    productGap,
    searchGap,
    winner,
    margin: winner && rows.length > 1 ? rows[0].score - rows[1].score : undefined
  }
}

function rating(input: unknown) {
  ensure(typeof input === "string" && /^(?:[0-9]|10)$/u.test(input))
  return Number(input)
}

function destination(input: unknown, group: Evidence[], product: boolean) {
  if (input === "") {
    return
  }
  return group.find((p, i) => "S" + (i + 1) === input && (p.kind === "products") === product)
}

export async function assessmentEvidence(ctx: Context, job: Work, ideas: Idea[], pins: Evidence[]) {
  const weights = ideaWeights(job)
  const enabled = (p: Evidence) =>
    p.kind === "products" ? weights.productRelevance : p.kind !== "feed" && weights.relatedReading
  const available = (kind: "products" | "articles" | "pages") =>
    ctx.row.manifest.sources.some(
      (s) => job.storeSources?.includes(s.id) && s.kind === kind && !s.unavailable && (s.index || s.catalog)
    )
  const products = !!weights.productRelevance && available("products")
  const reading = !!weights.relatedReading && (available("articles") || available("pages"))
  const choices = finalists(ideas, pins)
  let groups: Evidence[][]
  if (job.destinationsKey) {
    groups = await read<Evidence[][]>(ctx, job.destinationsKey)
    ensure(groups.length === ideas.length, "stale")
    await Promise.all(groups.filter((g) => g.length).map((g) => search(ctx, "", true, true, g)))
  } else {
    groups = await Promise.all(
      ideas.map(async (idea) => {
        if (!products && !reading) {
          return []
        }
        const found = await storeDestinations(ctx, { ...job, title: idea.title, idea }, idea.pins)
        const options = [...idea.pins.filter(enabled), ...found]
        return [
          ...options.filter((p) => p.kind === "products").slice(0, 2),
          ...options.filter((p) => p.kind !== "products").slice(0, 2)
        ]
      })
    )
    job.destinationsKey = (await put(ctx, groups)).key
    job.sources = [...new Set([...(job.sources ?? []), ...groups.flat().map((p) => p.source)])]
  }
  return {
    groups,
    products,
    reading,
    choices: choices.map((c, i) => ({ ...c, destinations: storeExamples(groups[i]) }))
  }
}

type Assessment = Awaited<ReturnType<typeof assessmentEvidence>>

function link(row: Record<string, unknown>, group: Evidence[], key: "product" | "reading", available: boolean) {
  const pin = destination(row[key + "Id"], group, key === "product")
  const score = rating(row[key === "product" ? "productRelevance" : "relatedReading"])
  const quote = str(row[key + "Quote"], 1000).trim()
  const benefit = str(row[key + "Benefit"], 1000).trim()
  // A bad placement must never block other pitches or contribute points to this one.
  if (
    !available ||
    !pin ||
    score < minimumFit ||
    quote.length < 5 ||
    quote.length > 160 ||
    !pin.excerpt.includes(quote) ||
    !benefit ||
    benefit.length > 300
  ) {
    return { score: available ? 0 : null, rejected: score > 0 ? key : undefined }
  }
  return { score, pin, detail: { source: pin.source, id: pin.id, quote, benefit } }
}

export function assessIdeas(job: Work, ideas: Idea[], evidence: Assessment, output: Record<string, unknown>) {
  const rows = output.assessments
  ensure(Array.isArray(rows) && rows.length === ideas.length)
  const demand = job.searchDemand
  const peak = Math.max(1, ...(demand ?? []).map((d) => d.volume))
  const cards: Scorecard[] = ideas.map((idea, index) => {
    const candidate = evidence.choices[index]
    const row: unknown = rows.find((r: unknown) => isRecord(r) && r.id === candidate.id)
    ensure(isRecord(row) && (row.verdict === "accept" || row.verdict === "hold"), "stale")
    const eligible = row.verdict === "accept"
    const sourceId = str(row.sourceId)
    ensure(!eligible || candidate.sourceIds.includes(sourceId), "stale")
    const product = link(row, evidence.groups[index], "product", evidence.products)
    const reading = link(row, evidence.groups[index], "reading", evidence.reading)
    const links: Link[] = []
    for (const item of [product, reading]) {
      if (item.pin && item.detail) {
        links.push(item.detail)
        if (!idea.pins.some((p) => p.url === item.pin.url)) {
          idea.pins.push(item.pin)
        }
      }
    }
    if (links.length) {
      idea.linkUses = links.map(({ id, source, benefit }) => ({ id, source, benefit }))
    }
    const term = idea.keywords?.[0]
    const measured = demand?.find((d) => d.term === term)
    const intent = rating(row.intent)
    let searchOpportunity = demand && !term ? 0 : null
    if (measured) {
      const opportunity =
        measured.opportunity === undefined ? Math.log1p(measured.volume) / Math.log1p(peak) : measured.opportunity / 100
      searchOpportunity = Math.round(intent * opportunity)
    }
    const scores = {
      readerValue: rating(row.readerValue),
      sourceDepth: rating(row.sourceDepth),
      originality: rating(row.originality),
      productRelevance: product.score,
      relatedReading: reading.score,
      searchOpportunity
    }
    return {
      id: idea.id,
      candidate: candidate.id,
      title: idea.title,
      term,
      intent,
      sourceId,
      eligible: eligible && (!term || intent >= 7) && (!leads(ideaWeights(job), "searchOpportunity") || !!measured),
      reason: str(row.reason, 800, true),
      scores,
      rejectedLinks: [product.rejected, reading.rejected].filter((key) => key !== undefined),
      links
    }
  })
  const ranking = rankIdeas(cards, ideaWeights(job))
  const selected = cards.find((c) => c.id === ranking.winner)
  if (selected) {
    job.recommendation = { id: selected.id, reason: selected.reason }
  }
  const order = ranking.rows.length ? ranking.rows : cards.filter((c) => c.eligible)
  const claimed = new Set<string>()
  const accepted = order.flatMap(({ id }) => {
    const idea = ideas.find((i) => i.id === id)
    ensure(idea)
    // Alternative pitches remain available in the scorecard for replay, never as competing assignments.
    const primary = idea.keywords?.[0]
    if (primary && claimed.has(primary)) {
      return []
    }
    if (primary) {
      claimed.add(primary)
    }
    return [idea]
  })
  return { accepted, report: { rubric: 1, cards, ranking } }
}
