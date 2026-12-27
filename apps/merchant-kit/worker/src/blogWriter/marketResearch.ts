import { activeJob, type BlogReport, type BlogTerm } from "../../../shared/blogWriter"
import { isRecord, isStringList } from "../../../shared/valueGuards"
import type { Env } from "../shopify"
import { topicKey } from "./coverage"
import { searchClient, type Ranking, type Results } from "./dataForSeo"
import { discoveryHistory, rotation, type DiscoveryHistory } from "./discoveryHistory"
import { storeEntries, planningSignals } from "./opportunities"
import { contenderQueries, decisions, opportunityScore, relatedQuestion } from "./searchDecisions"
import { commit, type Context, day, digest, enqueue, ensure, put, read, uid, type Work, workspace } from "./storage"
import { freezeStrategy, ideaWeights, leads } from "./strategy"
import { searchFeedback } from "./updateIdeas"

type Coverage = { domain: string; total: number; fetched: number; accepted: number }
export type Research = {
  terms: BlogTerm[]
  market: string
  decisions: ReturnType<typeof decisions>
  cost: number
  partial: boolean
  checked: number
  domains: Coverage[]
  candidates: number
  requested: number
  rankings: Ranking[]
  results: Results[]
}

export const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u
function markets(env: Env) {
  const value = env.BLOG_SEARCH_MARKETS
  try {
    const data: unknown = typeof value === "string" ? JSON.parse(value) : value
    return isRecord(data) ? data : {}
  } catch {
    return {}
  }
}
export function marketConfig(ctx: Context) {
  return markets(ctx.env)[ctx.row.installation]
}
export function tracking(ctx: Context) {
  const config = marketConfig(ctx)
  const defaults = isRecord(config) && isStringList(config.competitors) ? config.competitors : []
  return ctx.row.manifest.competitors ?? defaults.filter((d) => domain.test(d))
}
function configuration(ctx: Context) {
  const competitors = tracking(ctx)
  const config = marketConfig(ctx)
  if (
    !isRecord(config) ||
    config.monthly !== true ||
    typeof config.domain !== "string" ||
    !domain.test(config.domain) ||
    config.language !== ctx.row.manifest.settings.language ||
    typeof config.locationCode !== "number" ||
    !Number.isSafeInteger(config.locationCode) ||
    config.locationCode <= 0 ||
    typeof config.languageCode !== "string" ||
    !/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/u.test(config.languageCode) ||
    competitors.length > 7 ||
    new Set(competitors).size !== competitors.length ||
    !competitors.every((d) => domain.test(d) && d !== config.domain)
  ) {
    return
  }
  return {
    domain: config.domain,
    competitors,
    locationCode: config.locationCode,
    languageCode: config.languageCode,
    storefront: config.storefront === ctx.row.shop ? ctx.row.shop : config.domain,
    suggest: config.suggest === true
  }
}
type Configuration = NonNullable<ReturnType<typeof configuration>>
function fingerprint(config: Configuration) {
  return digest(JSON.stringify([config.domain, config.languageCode, config.locationCode, config.storefront]))
}
export async function currentMarket(ctx: Context) {
  const saved = ctx.row.manifest.marketResearch
  const config = configuration(ctx)
  if (saved?.key && config && saved.market === (await fingerprint(config))) {
    return saved.key
  }
}
function summarize(config: Configuration, results: Results[], rows: Ranking[]): BlogTerm[] {
  const volumes = new Map(rows.map((r) => [r.term.toLowerCase(), r.volume]))
  return results.map((result) => ({
    term: result.term,
    volume: volumes.get(result.term.toLowerCase()) ?? 0,
    rankings: [config.domain, ...config.competitors].flatMap((d) => {
      const hit = result.pages
        .filter((p) => p.domain === d || p.domain.endsWith("." + d))
        .toSorted((a, b) => a.position - b.position)[0]
      return hit
        ? [{ domain: d === config.domain ? "" : d, position: hit.position, title: hit.title, url: hit.url }]
        : []
    })
  }))
}

async function collect(
  config: Configuration,
  credential: string,
  terms: string[],
  products: { title: string }[],
  articles: { title: string; text: string }[],
  now: number
) {
  const client = searchClient(credential, config, 5)
  const domains: Coverage[] = []
  const rows: Ranking[] = []
  const results: Results[] = []
  const snapshot: Research = {
    terms: [],
    market: config.languageCode + " / " + config.locationCode,
    checked: now,
    decisions: [],
    cost: 0,
    partial: true,
    domains,
    rankings: rows,
    results,
    candidates: 0,
    requested: 0
  }
  for (const target of [config.domain, ...config.competitors]) {
    try {
      const page = await client.rankings(target)
      domains.push({ domain: target, total: page.total, fetched: page.fetched, accepted: page.rows.length })
      rows.push(...page.rows)
    } catch {
      // Missing domain coverage is not a competitive gap. Keep the attempt for diagnosis.
      snapshot.cost = client.cost()
      return snapshot
    }
  }
  const related = contenderQueries(
    config,
    rows,
    [...products, ...articles].map((p) => p.title)
  )
  snapshot.candidates = related.length
  const unique = new Map<string, string>()
  for (const term of [...terms, ...related.map((c) => c.term)]) {
    if (!unique.has(term.toLowerCase())) {
      unique.set(term.toLowerCase(), term)
    }
  }
  // Reserve capacity for editorial research even with all 100 merchant terms in use.
  const candidates = [...unique.values()].slice(0, 160)
  snapshot.requested = candidates.length
  for (let i = 0; i < candidates.length; i += 5) {
    const pages = await Promise.allSettled(candidates.slice(i, i + 5).map((t) => client.verify(t)))
    for (const page of pages) {
      if (page.status === "fulfilled" && page.value.pages.length) {
        results.push(page.value)
      }
    }
  }
  snapshot.terms = summarize(config, results, rows)
  snapshot.decisions = decisions(config, related, results, articles)
  snapshot.cost = client.cost()
  snapshot.partial = results.length !== candidates.length || domains.some((d) => d.total > d.fetched)
  return snapshot
}

function storeSources(ctx: Context) {
  return ctx.row.manifest.sources.filter((s) => !s.paused && !s.unavailable && s.kind !== "feed").map((s) => s.id)
}

// The claim is durably committed before the first paid request. Neither a duplicate
// trigger nor a merchant editing the tracking list can reopen a month.
export async function refreshMarket(ctx: Context, now: number) {
  const m = ctx.row.manifest
  const config = configuration(ctx)
  const credential = ctx.env.DATAFORSEO_API_KEY
  const batch = new Date(now).toISOString().slice(0, 7)
  if (
    ctx.row.paused ||
    !config ||
    !credential?.trim() ||
    (!config.competitors.length && !m.keywords?.length) ||
    (m.marketResearch && m.marketResearch.batch >= batch)
  ) {
    return
  }
  const job = { storeSources: storeSources(ctx) }
  const [products, articles] = await Promise.all([
    storeEntries(ctx, job, "products"),
    storeEntries(ctx, job, "articles")
  ])
  if (![...products, ...articles].some((p) => new URL(p.url).hostname.replace(/^www\./u, "") === config.storefront)) {
    return
  }
  const market = await fingerprint(config)
  const prior = m.marketResearch?.market === market ? m.marketResearch.key : undefined
  m.marketResearch = { batch, market, started: now, key: prior }
  await commit(ctx, true)
  const snapshot = await collect(config, credential, m.keywords ?? [], products, articles, now)
  const key = (await put(ctx, snapshot)).key
  const latest = await workspace(ctx.env, ctx.row.shop)
  if (!latest || latest.paused || latest.installation !== ctx.row.installation) {
    return
  }
  const current = { ...ctx, row: latest }
  const next = latest.manifest
  const claim = next.marketResearch
  ensure(claim?.batch === batch && claim.started === now, "changed")
  claim.attemptKey = key
  claim.completed = Date.now()
  const completeDomains = snapshot.domains.length === config.competitors.length + 1
  if (completeDomains && (snapshot.terms.length || !snapshot.requested) && (!snapshot.partial || !prior)) {
    claim.key = key
  }
  await commit(current, true)
  if (
    claim.key === key &&
    config.suggest &&
    next.settings.automation &&
    ctx.env.OPENROUTER_API_KEY &&
    ctx.env.LANGFUSE_PUBLIC_KEY &&
    ctx.env.LANGFUSE_SECRET_KEY &&
    next.sources.some((s) => s.kind === "feed" && s.archive && s.count && !s.unavailable && !s.paused) &&
    !next.jobs.some((j) => j.kind === "ideas" && activeJob(j))
  ) {
    await queueOpportunities(current)
  }
  return snapshot
}

export async function queueOpportunities(ctx: Context) {
  const m = ctx.row.manifest
  const key = m.marketResearch?.key
  if (!key || m.jobs.some((j) => j.opportunities && j.searchKey === key)) {
    return
  }
  const idea = enqueue(m, "ideas", uid(), "", "system")
  idea.storeSources = storeSources(ctx)
  freezeStrategy(
    idea,
    m.settings,
    m.settings.strategy ? undefined : { ideas: { preset: "search" }, writing: { approach: "search" } }
  )
  idea.opportunities = await discoveryInput(ctx, idea)
  idea.searchKey ??= key
  await commit(ctx)
}

export async function discoveryInput(ctx: Context, job: Work, report?: BlogReport) {
  const history = await discoveryHistory(ctx, job)
  const measured = ideaWeights(job).searchOpportunity ? await marketSearches(ctx, job, history, report) : []
  const signals = await planningSignals(ctx, job, measured.length ? measured : undefined, history)
  const focused = leads(ideaWeights(job), "searchOpportunity")
  const count = focused ? 3 : 5
  job.input = (await put(ctx, { count, instruction: "", passage: "", signals, history })).key
  return signals?.searches ?? []
}

export async function dispatchMarkets(env: Env, now: number) {
  const bucket = env.BLOG_CONTENT
  if (!bucket || !env.BLOG_SHOPS || !env.DATAFORSEO_API_KEY || !env.BLOG_SEARCH_MARKETS) {
    return
  }
  const configured = markets(env)
  for (const shop of env.BLOG_SHOPS.split(",").slice(0, 90)) {
    const row = await workspace(env, shop)
    if (!row || row.paused || !configured[row.installation] || row.manifest.jobs.some((j) => j.state === "working")) {
      continue
    }
    if (await refreshMarket({ env, row, bucket }, now)) {
      return
    }
  }
}

// Discovery reads one frozen snapshot. It never contacts the search provider.
export async function marketSearches(ctx: Context, job: Work, history?: DiscoveryHistory, report?: BlogReport) {
  const m = ctx.row.manifest
  if (!job.searchKey) {
    job.searchKey = await currentMarket(ctx)
    if (!job.searchKey) {
      return []
    }
  }
  const saved = await read<Research>(ctx, job.searchKey)
  const tracked = tracking(ctx)
  const { covered, boosts } = searchFeedback(report)
  const known = new Set(history?.terms ?? m.ideas.flatMap((i) => i.keywords ?? []).map(topicKey))
  const recent = rotation(history, "searches")
  if (!job.searchReview) {
    if (saved.checked > Date.now() || Date.now() - saved.checked > 32 * day) {
      return []
    }
    job.searchReview = {
      charged: 0,
      reused: true,
      partial: saved.partial,
      terms: saved.decisions.map(({ term, action }) => ({ term, action }))
    }
  }
  const related = new Map<string, string[]>()
  for (const item of saved.decisions) {
    if (item.action === "combine") {
      related.set(item.reason, [...(related.get(item.reason) ?? []), item.term])
    }
  }
  const opportunities = saved.decisions
    .filter(
      (row) =>
        row.action === "consider" &&
        ![row.term, ...(related.get(row.term) ?? [])].some((t) => known.has(topicKey(t)) || covered.has(topicKey(t))) &&
        row.competitors.some((host) => tracked.some((peer) => host === peer || host.endsWith("." + peer)))
    )
    .filter((row) => row.volume > 0)
    .map((row) => {
      const serp = saved.results.find((x) => x.term.toLowerCase() === row.term.toLowerCase())
      const referenceUrls = row.referenceUrls?.filter((url) =>
        tracked.some((peer) => new URL(url).hostname.replace(/^www\./u, "") === peer)
      )
      const cluster = related.get(row.term) ?? []
      const opportunity = opportunityScore(row)
      return {
        term: row.term,
        referenceUrls,
        related: cluster.slice(0, 4),
        opportunity,
        priority: opportunity + Math.max(...[row.term, ...cluster].map((t) => (boosts.get(topicKey(t)) ?? 0) / 3)),
        question: serp && relatedQuestion(row.term, serp.questions, serp.pages)
      }
    })
  const selected = opportunities
    .sort(
      (a, b) =>
        recent(a.term) - recent(b.term) ||
        Number(!!b.referenceUrls?.length) - Number(!!a.referenceUrls?.length) ||
        b.priority - a.priority
    )
    .slice(0, leads(ideaWeights(job), "searchOpportunity") ? 1 : 5)
    .map(({ term, question, related }) => ({ term, gap: question ?? "", related }))
  job.searchDemand = selected.flatMap(({ term }) => {
    const row = saved.terms.find((t) => t.term.toLowerCase() === term.toLowerCase())
    const match = opportunities.find((o) => o.term === term)
    return row && row.volume > 0 && match
      ? [
          {
            term,
            volume: row.volume,
            referenceUrls: match.referenceUrls,
            opportunity: match.opportunity,
            related: match.related
          }
        ]
      : []
  })
  return selected
}
