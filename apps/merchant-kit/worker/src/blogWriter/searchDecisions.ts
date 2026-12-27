import type { Market, Ranking, Results, SearchPage } from "./dataForSeo"
import { tokens } from "./inspiration"

type Pool = {
  term: string
  volume: number
  difficulty?: number
  rivals: Ranking[]
  own?: Ranking
  relevance: number
  priority: number
}
const key = (term: string) =>
  term
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
function belongs(host: string, domain: string) {
  return host === domain || host.endsWith("." + domain)
}
// Related questions can come from a completely different sense of a query.
// Prefer specific questions with at least two matching concepts over the first result.
function concepts(value: string) {
  const normalized = value.normalize("NFKD").replace(/\p{M}/gu, "")
  return new Set([...tokens(normalized)].map((t) => (t.length > 4 ? t.replace(/s$/u, "") : t)))
}
export function relatedQuestion(term: string, questions: string[], pages: SearchPage[]) {
  const words = concepts(term)
  const context = concepts(pages.map((page) => page.title).join(" "))
  return questions
    .flatMap((question) => {
      if (question.length < 9 || question.length > 180 || /https?:|@|[<>]/iu.test(question)) {
        return []
      }
      const parts = concepts(question)
      const matches = [...words].filter((w) => parts.has(w)).length
      // Phrases can overlap completely and still refer to another industry.
      // Additional subject matter needs corroboration from the result titles.
      const qualifiers = [...parts].filter(
        (t) =>
          !words.has(t) &&
          !/^(?:best|good|full|much|many|cost|price|often|change|does|need|difference|between|buy|choose|worth|work)$/u.test(
            t
          )
      )
      if (qualifiers.length && !qualifiers.some((t) => context.has(t))) {
        return []
      }
      return matches >= Math.max(1, Math.min(2, words.size)) ? [{ question, matches }] : []
    })
    .sort((a, b) => b.matches - a.matches)[0]?.question
}
export function pageKind(page: SearchPage) {
  const path = page.url ? new URL(page.url).pathname : "/" + (page.trail ?? "")
  if (/\/(?:blogs?|guides?|articles?|learn|tutorials?|resources|journal|advice)(?:\/|$)/iu.test(path)) {
    return "article"
  }
  if (/\/(?:collections?|products?|stores?|shop|category|item|listing|dp|clp|buy)(?:\/|$)/iu.test(path)) {
    return "shop"
  }
  return "unknown"
}

/** Rank only for spending a bounded verification budget. These are priorities, not probabilities. */
export function contenderQueries(market: Market, rows: Ranking[], titles: string[]) {
  const catalogue = tokens(titles.join(" "))
  const pool = new Map<string, Pool>()
  for (const row of rows) {
    const term = key(row.term)
    if (!term || !(row.volume > 0) || row.intent === "navigational") {
      continue
    }
    let item = pool.get(term)
    if (!item) {
      const words = [...tokens(term)]
      const hits = words.filter((word) => catalogue.has(word)).length
      item = {
        term: row.term,
        volume: row.volume,
        difficulty: row.difficulty,
        rivals: [],
        priority: 0,
        relevance: hits / Math.max(words.length, 1)
      }
      pool.set(term, item)
    }
    if (row.domain === market.domain) {
      if (!item.own || row.position < item.own.position) {
        item.own = row
      }
    } else if (
      market.competitors.includes(row.domain) &&
      row.position <= 10 &&
      !item.rivals.some((r) => r.domain === row.domain)
    ) {
      item.rivals.push(row)
    }
  }
  const candidates = [...pool.values()].filter((c) => c.rivals.length && (c.relevance > 0 || c.own))
  for (const c of candidates) {
    const guides = c.rivals.filter((r) => pageKind(r) === "article").length
    const difficulty = c.difficulty ?? 50
    const reachable = !!c.own && c.own.position <= 20 && c.own.position > 3
    c.priority = Math.round(
      100 *
        (Math.log1p(c.volume) / Math.log(10001) +
          c.relevance +
          (1 - difficulty / 100) +
          Math.min(2, guides) * 0.65 +
          Number(reachable) * 0.35 -
          Number(!!c.own && c.own.position <= 3) * 1.25)
    )
  }
  return candidates.sort((a, b) => b.priority - a.priority || a.term.localeCompare(b.term))
}

function sameResults(left: Set<string>, right: Set<string>) {
  const matches = [...left].filter((v) => right.has(v)).length
  return matches >= 3 && matches >= Math.min(left.size, right.size) * 0.5
}

// Compare canonical result pages, never just a shared retailer or a word in the query.
function resultKey(page: SearchPage) {
  if (!page.url) {
    return page.title ? page.domain + "/" + key(page.title) : ""
  }
  const url = new URL(page.url)
  for (const name of new Set(url.searchParams.keys())) {
    if (/^(?:utm_.+|gclid|fbclid)$/iu.test(name)) {
      url.searchParams.delete(name)
    }
  }
  url.searchParams.sort()
  return url.hostname.replace(/^www\./u, "") + url.pathname.replace(/\/$/u, "") + url.search
}

// A bounded planning signal, not a forecast of clicks or ranking probability.
export function opportunityScore(row: {
  volume: number
  difficulty?: number
  livePosition?: number
  previousPosition?: number
  articleResults: number
  organicResults: number
  competitors: string[]
  catalogFit?: number
  shoppingResults: number
}) {
  const position = row.livePosition ?? row.previousPosition
  const reach = position && position <= 20 ? Number(position > 3) : 0.5
  const demand = Math.min(1, Math.log1p(row.volume) / Math.log(10001))
  const feasibility = 1 - Math.min(100, Math.max(0, row.difficulty ?? 50)) / 100
  const editorial = row.articleResults / Math.max(1, row.organicResults)
  const peers = Math.min(row.competitors.length / 2, 1)
  const commercial = row.shoppingResults > 0 && row.shoppingResults * 2 < row.organicResults
  return Math.round(
    20 * demand +
      20 * feasibility +
      20 * (row.catalogFit ?? 0.5) +
      15 * editorial +
      10 * peers +
      10 * reach +
      5 * Number(commercial)
  )
}

function coverageMatch(term: string, article: { title: string; text: string }) {
  const normalized = key(term)
  const heading = key(article.title)
  if (heading === normalized) {
    return true
  }
  // A subtopic can already have a good answer halfway through an existing page.
  // Require the distinctive words together, not dispersed across an entire article.
  const words = tokens(term)
  if (words.size >= 2 && [...words].every((w) => tokens(heading).has(w))) {
    return true
  }
  if (words.size < 3) {
    return false
  }
  const parts = key(article.title + " " + article.text).split(" ")
  const found = new Map<string, number>()
  for (const [index, word] of parts.entries()) {
    if (words.has(word)) {
      found.set(word, index)
      if (found.size === words.size && Math.min(...found.values()) >= index - 35) {
        return true
      }
    }
  }
  return false
}

export function decisions(
  market: Market,
  candidates: Pool[],
  results: Results[],
  published: { title: string; text: string }[]
) {
  const verified = new Map(results.map((s) => [key(s.term), s]))
  const clusters = new Map<string, Set<string>>()
  const rows = candidates.flatMap((item) => {
    const serp = verified.get(key(item.term))
    if (!serp) {
      return []
    }
    const distinct = new Map<string, SearchPage>()
    for (const page of serp.pages.toSorted((a, b) => a.position - b.position)) {
      if (page.position < 1 || page.position > 10) {
        continue
      }
      const id = resultKey(page)
      if (id && !distinct.has(id)) {
        distinct.set(id, page)
      }
    }
    const pages = [...distinct.values()]
    const shops = pages.filter((p) => pageKind(p) === "shop")
    const guides = pages.filter((p) => pageKind(p) === "article")
    const own = pages.find((p) => belongs(p.domain, market.domain))
    const peers = guides.filter((p) => market.competitors.some((domain) => belongs(p.domain, domain)))
    const past = item.own && pageKind(item.own) === "article" ? item.own : undefined
    const existing = own && pageKind(own) === "article" ? own : past
    const keys = new Set(distinct.keys())
    clusters.set(item.term, keys)
    const title = published
      .filter((article) => coverageMatch(item.term, article))
      .sort((a, b) => {
        const query = tokens(item.term)
        const overlap = (title: string) => [...tokens(title)].filter((t) => query.has(t)).length
        return overlap(b.title) - overlap(a.title)
      })[0]?.title
    const common = {
      term: item.term,
      volume: item.volume,
      difficulty: item.difficulty,
      priority: item.priority,
      catalogFit: item.relevance,
      livePosition: own?.position,
      previousPosition: item.own?.position,
      organicResults: pages.length,
      shoppingResults: shops.length,
      articleResults: guides.length,
      competitorPosition: peers[0]?.position,
      referenceUrls: peers.flatMap((p) => (p.url ? [p.url] : [])).slice(0, 3),
      existingUrl: existing?.url,
      competitors: [...new Set(peers.map((p) => p.domain))],
      overview: serp.overview
    }
    if (existing || title) {
      return [{ ...common, action: "refresh", reason: title || existing?.title || "Existing coverage" }]
    }
    if (keys.size < 4) {
      return [{ ...common, action: "hold", reason: "Too few identifiable results" }]
    }
    if (shops.length >= pages.length / 2 || (shops.length >= 2 && !guides.length)) {
      return [{ ...common, action: "shop", reason: "Shopping pages dominate" }]
    }
    if (!peers.length || !item.relevance || !guides.length) {
      return [{ ...common, action: "hold", reason: "No confirmed competitor article and catalog match" }]
    }
    const question = relatedQuestion(item.term, serp.questions, pages)
    return [
      {
        ...common,
        action: "consider",
        reason: question ?? "Check the reader need against independent sources",
        intent: shops.length ? "mixed" : "editorial"
      }
    ]
  })
  // Resolve existing articles first. A weaker alias cannot compete with a stronger primary.
  const winners = rows.filter((r) => r.action === "refresh")
  const ranked = rows.toSorted((a, b) => opportunityScore(b) - opportunityScore(a) || b.priority - a.priority)
  for (const row of ranked) {
    if (row.action !== "consider") {
      continue
    }
    const pages = clusters.get(row.term)
    const match = pages && winners.find((w) => sameResults(pages, clusters.get(w.term) ?? new Set()))
    if (match) {
      row.action = match.action === "refresh" ? "refresh" : "combine"
      row.reason = match.term
      row.existingUrl = match.existingUrl
    } else {
      winners.push(row)
    }
  }
  return rows
}
