import { isRecord } from "../../../shared/valueGuards"
import { catalogEntries } from "./catalog"
import { topicKey } from "./coverage"
import { rotation, unusedMaterial, type DiscoveryHistory } from "./discoveryHistory"
import { tokens } from "./inspiration"
import type { Entry } from "./sources"
import { type Context, day, type Work } from "./storage"
import { ideaWeights, leads } from "./strategy"

// Only editorial opportunities reviewed for this installation. Do not send raw SERPs,
// domains, search history or vendor metrics to a writing model.
function reviewedTerms(ctx: Context, history?: DiscoveryHistory) {
  const batch = ctx.env.BLOG_SEARCH_OPPORTUNITIES?.[ctx.row.installation]
  if (
    !isRecord(batch) ||
    batch.language !== ctx.row.manifest.settings.language ||
    typeof batch.market !== "string" ||
    !/^[A-Z]{2}$/u.test(batch.market) ||
    typeof batch.checked !== "string" ||
    !Array.isArray(batch.topics)
  ) {
    return []
  }
  const age = Date.now() - Date.parse(batch.checked)
  if (!(age >= 0 && age <= 30 * day)) {
    return []
  }
  const seen = new Set(history?.terms)
  const recent = rotation(history, "searches")
  return batch.topics
    .slice(0, 50)
    .flatMap((topic: unknown) => {
      if (
        !isRecord(topic) ||
        topic.action !== "new" ||
        !["editorial", "mixed"].some((intent) => intent === topic.intent) ||
        typeof topic.term !== "string" ||
        !topic.term.trim() ||
        topic.term.length > 120 ||
        typeof topic.gap !== "string" ||
        !topic.gap.trim() ||
        topic.gap.length > 300 ||
        typeof topic.competitorPosition !== "number" ||
        !Number.isInteger(topic.competitorPosition) ||
        topic.competitorPosition < 1 ||
        topic.competitorPosition > 10 ||
        typeof topic.volume !== "number" ||
        !Number.isFinite(topic.volume) ||
        topic.volume <= 0
      ) {
        return []
      }
      const key = topicKey(topic.term)
      if (seen.has(key)) {
        return []
      }
      seen.add(key)
      return [{ term: topic.term.trim(), gap: topic.gap.trim(), volume: topic.volume }]
    })
    .sort((a, b) => recent(a.term) - recent(b.term))
    .slice(0, 5)
}

export async function storeEntries(
  ctx: Context,
  job: Pick<Work, "storeSources">,
  kind: "products" | "articles" | "pages",
  terms: string[] = []
) {
  const entries: Entry[] = []
  for (const source of ctx.row.manifest.sources) {
    if (
      !job.storeSources?.includes(source.id) ||
      source.unavailable ||
      source.kind !== kind ||
      (!source.index && !source.catalog)
    ) {
      continue
    }
    const rows = await catalogEntries(ctx, source, terms.slice(0, 16))
    for (const entry of rows) {
      if (entry.source === source.id && entry.kind === kind) {
        entries.push(entry)
      }
    }
  }
  return entries
}

export async function planningSignals(
  ctx: Context,
  job: Work,
  measured?: { term: string; gap: string }[],
  history?: DiscoveryHistory
) {
  const weights = ideaWeights(job)
  const reviewed =
    weights.searchOpportunity && !measured
      ? reviewedTerms(ctx, history).slice(0, leads(weights, "searchOpportunity") ? 1 : 5)
      : []
  if (reviewed.length) {
    job.searchDemand = reviewed.map(({ term, volume }) => ({ term, volume }))
  }
  const searches = weights.searchOpportunity ? (measured ?? reviewed.map(({ term, gap }) => ({ term, gap }))) : []
  const terms = tokens(searches.map((s) => s.term).join(" "))
  const products = weights.productRelevance
    ? (await storeEntries(ctx, job, "products", [...terms])).filter(unusedMaterial(history))
    : []
  const recent = rotation(history, "products")
  job.sources = [...new Set([...(job.sources ?? []), ...products.map((p) => p.source)])]
  const titles = [...new Set(products.map((p) => p.title.slice(0, 90)))]
  const inventory = titles
    .map((title) => ({
      title,
      hits: [...tokens(title)].filter((t) => terms.has(t)).length
    }))
    .sort((a, b) => b.hits - a.hits || recent(a.title) - recent(b.title))
  if (!searches.length && !inventory.length) {
    return
  }
  return { searches, products: inventory.slice(0, 24).map((p) => p.title) }
}
