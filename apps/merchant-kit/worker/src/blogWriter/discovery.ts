import { and, eq, inArray, isNotNull, sql } from "drizzle-orm"
import type { Evidence, Idea } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { database } from "../db"
import { blogDocuments as docs } from "../db/schema"
import { str } from "./content"
import { topicKey } from "./coverage"
import { rotation, unusedMaterial, type DiscoveryHistory } from "./discoveryHistory"
import { inspiration, passage, tokens } from "./inspiration"
import { storeEntries } from "./opportunities"
import { approvedSeed, permittedPath } from "./publication"
import { investigate, researchCandidates } from "./research"
import { type Context, ensure, put, read, type Work } from "./storage"
import { ideaWeights, leads } from "./strategy"

// Give each enabled discovery path a chance before the model sees a fixed-size evidence set.
export async function prepareOpportunities(
  ctx: Context,
  job: Work,
  searches: { term: string; gap: string }[],
  checkpoint: () => Promise<void>,
  history?: DiscoveryHistory
) {
  ensure(job.libraryKey)
  const archive = await read<Evidence[]>(ctx, job.libraryKey)
  const weights = ideaWeights(job)
  const unused = unusedMaterial(history)
  const productRank = rotation(history, "products")
  const topics = weights.searchOpportunity ? searches.slice(0, 5) : []
  if (!topics.length && !weights.productRelevance && !weights.relatedReading) {
    return
  }
  const volume = (term: string) => job.searchDemand?.find((t) => t.term === term)?.volume ?? 0
  const topicsByDemand = topics.toSorted((a, b) => volume(b.term) - volume(a.term))
  const queries = topicsByDemand.map((s) => s.gap || s.term).filter((q) => !history?.queries.includes(topicKey(q)))
  if (
    job.opportunities &&
    queries.length &&
    !job.research &&
    job.settings?.autoResearch &&
    ctx.row.manifest.settings.autoResearch
  ) {
    await investigate(ctx, job, queries.slice(0, 2), [], checkpoint)
  }
  const searchTerms = topicsByDemand.map((s) => tokens(s.term))
  const terms = tokens([...topicsByDemand.map((s) => s.term), ...archive.slice(0, 2).map((p) => p.title)].join(" "))
  const store = async (kind: "products" | "articles" | "pages") => {
    const rows = (await storeEntries(ctx, job, kind, [...terms])).filter(unused)
    const ranked = rows
      .map(({ text, ...pin }) => {
        const excerpt = passage(text, terms)
        const matches = (value: string) => [...tokens(value)].filter((term) => terms.has(term)).length
        // Matching a single query closely beats matching common words across unrelated queries.
        const title = tokens(pin.title)
        const textTerms = tokens(excerpt)
        const fit = searchTerms.map((query, i) => {
          if (!query.size) {
            return 0
          }
          const points = [...query].reduce(
            (sum, word) => sum + Number(title.has(word)) * 3 + Number(textTerms.has(word)),
            0
          )
          return points / query.size + (points ? 0.1 / (i + 1) : 0)
        })
        const best = Math.max(0, ...fit)
        return {
          pin: { ...pin, excerpt },
          score: best * 10 + 2 * matches(pin.title) + matches(excerpt),
          match: best ? fit.indexOf(best) : -1
        }
      })
      .filter(({ pin, score }) => pin.excerpt && score > 0)
      .sort(
        (a, b) =>
          b.score - a.score ||
          (kind === "products" ? productRank(a.pin.title.slice(0, 90)) - productRank(b.pin.title.slice(0, 90)) : 0)
      )
    // Keep a comparison pair and make the next slot available to another search intent.
    const pair = ranked.slice(0, 2)
    const next = ranked.find((row) => row.match >= 0 && !pair.some((p) => p.match === row.match))
    return [...pair, ...(next ? [next] : [])].map((row) => row.pin)
  }
  const focused = leads(weights, "searchOpportunity")
  const [matches, products, articles, pages, web] = await Promise.all([
    Promise.all(
      topicsByDemand
        .slice(0, 3)
        .map(({ term, gap }) => inspiration(ctx, { ...job, title: term, question: gap }, [], focused))
    ),
    weights.productRelevance ? store("products") : [],
    weights.relatedReading ? store("articles") : [],
    weights.relatedReading ? store("pages") : [],
    researchCandidates(ctx, job)
  ])
  const searchPins = matches.flatMap((group, i) => {
    const query = searchTerms[i]
    const hosts = new Set<string>()
    const relevant = (title: string) => [...tokens(title)].filter((t) => query.has(t)).length
    const refs = job.searchDemand?.find((d) => d.term === topicsByDemand[i].term)?.referenceUrls ?? []
    const rank = (item: (typeof group)[number]) =>
      Number(refs.includes(item.url.replace(/\/$/u, ""))) * 10 + relevant(item.title)
    return group
      .toSorted((a, b) => rank(b) - rank(a))
      .filter((p) => {
        const host = new URL(p.url).hostname
        if (hosts.has(host) || !unused({ ...p, kind: "feed", version: p.material.version })) {
          return false
        }
        const words = tokens(p.title + " " + p.excerpts[0])
        if (!relevant(p.title) && [...query].filter((t) => words.has(t)).length < Math.min(2, query.size)) {
          return false
        }
        hosts.add(host)
        return true
      })
      .slice(0, focused ? 3 : 1)
      .map(({ title, url, id, source, material, excerpts }) => ({
        title,
        url,
        id,
        source,
        kind: "feed" as const,
        version: material.version,
        excerpt: excerpts[0]
      }))
  })
  const independent = web
    .map((pin) => {
      const words = tokens(pin.title + " " + pin.excerpt)
      const relevance = Math.max(
        0,
        ...searchTerms.map((query) => [...query].filter((t) => words.has(t)).length / Math.max(1, query.size))
      )
      return { pin, relevance }
    })
    .filter((r) => r.relevance > 0)
    .sort((a, b) => b.relevance - a.relevance || b.pin.excerpt.length - a.pin.excerpt.length)
    .map((r) => r.pin)
  const pins: Evidence[] = []
  const reading = [...articles, ...pages]
  const groups = [
    searchPins.slice(0, focused ? 3 : 2),
    archive.slice(0, 2),
    products.slice(0, 2),
    independent.slice(0, 2),
    reading.slice(0, 1),
    products.slice(2),
    archive,
    searchPins,
    independent,
    products,
    reading
  ]
  for (const pin of groups.flat()) {
    if (pins.length < 8 && unused(pin) && !pins.some((p) => p.url === pin.url)) {
      pins.push(pin)
    }
  }
  job.sources = [...new Set([...(job.sources ?? []), ...pins.map((p) => p.source)])]
  job.inspiration = pins.map(({ title, url }) => ({ title, url }))
  job.libraryKey = (await put(ctx, pins)).key
}

// A different starting point per job, repeatable on retries. Interleave publishers so
// one large feed cannot fill the entire context before the scout sees smaller ones.
export async function discover(ctx: Context, job: Work, searches: { term: string }[] = [], history?: DiscoveryHistory) {
  const unused = unusedMaterial(history)
  const archiveRank = rotation(history, "archive")
  const allow = new Set(ctx.env.BLOG_FEEDS?.split(","))
  const feeds = ctx.row.manifest.sources.filter(
    (s) => s.kind === "feed" && s.archive && s.owner && !s.unavailable && allow.has(s.url)
  )
  ensure(feeds.length, "noSuggestions")
  const rows = await database(ctx.env)
    .select({
      id: docs.id,
      source: docs.source,
      owner: docs.owner,
      title: docs.title,
      url: docs.url,
      version: docs.version,
      body: docs.body
    })
    .from(docs)
    .where(
      and(
        eq(docs.installation, ctx.row.installation),
        eq(docs.state, "ready"),
        inArray(
          docs.source,
          feeds.map((f) => f.id)
        ),
        isNotNull(docs.body),
        isNotNull(docs.version),
        isNotNull(docs.title)
      )
    )
    .orderBy(
      sql`row_number() over (partition by ${docs.source} order by ${docs.id} < ${job.id}, ${docs.id})`,
      docs.source
    )
    .limit(400 + (history?.material.length ?? 0) + (history?.shown.length ?? 0) * 180)
  const seen = new Set(
    [...(history?.recent ?? []), ...ctx.row.manifest.ideas].map((i) => topicKey(i.title.slice(0, 180)))
  )
  const pool = rows.flatMap((row) => {
    const feed = feeds.find((f) => f.id === row.source && f.owner === row.owner)
    if (
      !feed ||
      !row.body ||
      !row.version ||
      !row.title ||
      !permittedPath(new URL(row.url), feed.robots ?? []) ||
      !unused({ source: row.source, id: row.id, version: row.version, title: row.title, kind: "feed" }) ||
      seen.has(topicKey(row.title.slice(0, 180)))
    ) {
      return []
    }
    approvedSeed(ctx.env, feed.url)
    seen.add(topicKey(row.title.slice(0, 180)))
    return [{ ...row, body: row.body, title: row.title, version: row.version }]
  })
  // Reserve a small part of the sample for supported searches. Never manufacture a
  // pitch from a keyword or let it crowd out independent editorial discovery.
  const relevant = new Set<(typeof pool)[number]>()
  for (const search of searches) {
    const query = tokens(search.term)
    const matches = pool
      .map((item) => {
        const title = tokens(item.title)
        const hits = [...query].filter((t) => title.has(t)).length
        return { item, hits }
      })
      .filter((match) => match.hits >= Math.max(1, Math.min(query.size, 2)))
      .sort((a, b) => b.hits - a.hits)
    for (const match of matches.slice(0, 4)) {
      relevant.add(match.item)
    }
  }
  const items = [...new Set([...relevant, ...pool])]
    .sort(
      (a, b) =>
        Number(relevant.has(b)) - Number(relevant.has(a)) ||
        archiveRank(a.title.slice(0, 180)) - archiveRank(b.title.slice(0, 180))
    )
    .slice(0, 180)
  ensure(items.length, "noSuggestions")
  job.sources = [...new Set([...(job.sources ?? []), ...items.map((item) => item.source)])]
  const articles = items.map((item, i) => ({ id: "D" + (i + 1), title: item.title.slice(0, 180) }))
  async function select(choices: unknown) {
    ensure(Array.isArray(choices))
    const selected = new Set<string>()
    const seeds: { pin: Evidence; query: string }[] = []
    for (const choice of choices) {
      if (!isRecord(choice) || seeds.length >= 8) {
        continue
      }
      const item = items[articles.findIndex((a) => a.id === choice.id)]
      if (!item || selected.has(item.url)) {
        continue
      }
      const { text } = await read<{ text: string }>(ctx, item.body)
      const excerpt = passage(text, tokens(item.title + " " + str(choice.terms, 500)))
      if (!excerpt) {
        continue
      }
      selected.add(item.url)
      const { title, url, version, id, source } = item
      seeds.push({
        pin: { title, url, version, id, source, excerpt, kind: "feed" },
        query: str(choice.terms, 500) || title
      })
    }
    ensure(seeds.length, "noSuggestions")
    const pins = seeds.slice(0, 3).map((s) => s.pin)
    if (items.length > 8) {
      // Retrieve by the model's reader questions, before choosing the articles to pitch.
      const neighbors = await Promise.all(
        seeds.slice(0, 3).map((s) => inspiration(ctx, { ...job, title: s.query }, pins))
      )
      const add = (pin: Evidence) => {
        if (pins.length < 8 && unused(pin) && !pins.some((p) => p.url === pin.url || p.title === pin.title)) {
          pins.push(pin)
        }
      }
      for (const i of [0, 1]) {
        for (const group of neighbors) {
          const hit = group[i]
          if (hit) {
            const { title, url, id, source, material, excerpts } = hit
            add({ title, url, id, source, kind: "feed", version: material.version, excerpt: excerpts[0] })
          }
        }
      }
      for (const { pin } of seeds.slice(3)) {
        add(pin)
      }
    } else {
      pins.push(...seeds.slice(3).map((s) => s.pin))
    }
    job.sources = [...new Set([...(job.sources ?? []), ...pins.map((pin) => pin.source)])]
    job.inspiration = pins.map(({ title, url }) => ({ title, url }))
    job.libraryKey = (await put(ctx, pins)).key
  }
  return { articles, select }
}

export function finalists(accepted: Idea[], pins: Evidence[]) {
  return accepted.map((idea, i) => ({
    id: "P" + (i + 1),
    title: idea.title,
    question: idea.question,
    reader: idea.reader,
    keywords: idea.keywords,
    angle: idea.brief,
    sourceIds: idea.pins.map((pin) => "R" + (pins.indexOf(pin) + 1))
  }))
}
