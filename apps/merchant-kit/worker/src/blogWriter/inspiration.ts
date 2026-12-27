import { and, eq, inArray } from "drizzle-orm"
import type { Evidence } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { chunks, database } from "../db"
import { blogDocuments as docs } from "../db/schema"
import { str } from "./content"
import { semantic } from "./embeddings"
import { permittedPath } from "./publication"
import { type Context, read, type Work, ensure, put } from "./storage"

const common =
  /^(?:the|and|for|from|with|into|off|your|our|their|this|that|how|what|why|who|where|will|can|may|could|should|would|when|are|was|has|have|its|about|before|after|over|under|more|than|using|use|you|they|them|but|all|any|one|first|out|not|only|then|also|which|each|day)$/u
export function tokens(text: string) {
  return new Set(
    (
      text
        .normalize("NFKC")
        .toLowerCase()
        .match(/[\p{L}\p{N}]{3,}/gu) ?? []
    ).filter((t) => !common.test(t))
  )
}
function relevance(text: string, terms: Set<string>) {
  return [...tokens(text)].reduce((sum, t) => sum + Number(terms.has(t)), 0)
}
export function passage(text: string, terms: Set<string>) {
  let highest = -1,
    offset = 0
  for (const m of text.matchAll(/[^\n]{1,850}/gu)) {
    const score = relevance(m[0], terms)
    if (score > highest) {
      highest = score
      offset = m.index
    }
  }
  return text.slice(offset, offset + 950).trim()
}
/** Retrieve at execution time so scheduled posts benefit from recently ingested articles. */
export async function inspiration(ctx: Context, job: Work, pins: Evidence[], compare = false) {
  const seeds = new Set(ctx.env.BLOG_FEEDS?.split(","))
  const sources = ctx.row.manifest.sources.filter(
    (s) => s.kind === "feed" && s.archive && s.owner && !s.unavailable && seeds.has(s.url)
  )
  const query = [
    job.editorial?.focus,
    job.editorial?.promise,
    job.title,
    job.idea?.question,
    job.idea?.brief,
    job.idea?.outline,
    job.question,
    job.purpose,
    ...pins.filter((p) => p.kind !== "feed").map((p) => p.title)
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 2200)
  if (!query.trim() || !sources.length) {
    return []
  }
  // A long brief can drown out the subject. Retrieve by intent and title independently.
  const queries = new Set([query])
  if (compare) {
    queries.add(job.title)
    if (job.idea?.question) {
      queries.add(job.title + "\n" + job.idea.question)
    }
  }
  const ranks = new Map<string, number>()
  for (const matches of await Promise.all([...queries].map((q) => semantic(ctx, q, sources)))) {
    for (const [id, score] of matches) {
      ranks.set(id, Math.max(score, ranks.get(id) ?? 0))
    }
  }
  // Verified search results are lookup keys only. Never fetch a competitor URL from a prompt.
  const references = job.searchDemand?.find((d) => d.term === job.title)?.referenceUrls ?? []
  if (references.length) {
    const hits = await database(ctx.env)
      .select({ id: docs.id })
      .from(docs)
      .where(
        and(
          eq(docs.installation, ctx.row.installation),
          eq(docs.state, "ready"),
          eq(docs.kind, "page"),
          inArray(
            docs.source,
            sources.map((s) => s.id)
          ),
          inArray(
            docs.url,
            references.flatMap((url) => [url, url + "/"])
          )
        )
      )
    for (const hit of hits) {
      ranks.set(hit.id, 1)
    }
  }
  if (!ranks.size) {
    return []
  }
  const terms = tokens(query)
  const rows = (
    await Promise.all(
      chunks([...ranks.keys()], 80).map((ids) =>
        database(ctx.env)
          .select({
            id: docs.id,
            title: docs.title,
            url: docs.url,
            source: docs.source,
            owner: docs.owner,
            version: docs.version,
            excerpt: docs.excerpt,
            body: docs.body
          })
          .from(docs)
          .where(and(eq(docs.installation, ctx.row.installation), eq(docs.state, "ready"), inArray(docs.id, ids)))
      )
    )
  ).flat()
  const candidates = rows
    .flatMap((row) => {
      const source = sources.find((s) => s.id === row.source && s.owner === row.owner)
      if (
        !source ||
        !row.body ||
        !row.title ||
        !row.version ||
        pins.some((pin) => pin.url === row.url) ||
        !permittedPath(new URL(row.url), source.robots ?? [])
      ) {
        return []
      }
      const similarity = ranks.get(row.id) ?? 0
      const hits = relevance(row.title, terms)
      const overlap = relevance(row.excerpt ?? "", terms)
      if (similarity < 0.48 || (similarity < 0.56 && !hits && overlap < Math.min(2, terms.size))) {
        return []
      }
      return [
        {
          ...row,
          title: row.title,
          version: row.version,
          body: row.body,
          similarity,
          rank: similarity + Math.min(0.14, hits * 0.045) + Math.min(0.1, overlap * 0.018)
        }
      ]
    })
    .sort((a, b) => b.rank - a.rank || a.id.localeCompare(b.id))
  const chosen: typeof candidates = []
  const publishers = new Set<string>()
  const titles = new Set<string>()
  const limit = compare ? 10 : 3
  for (const distinct of [true, false]) {
    for (const c of candidates) {
      const publisher = new URL(c.url).hostname
      const title = c.title.toLowerCase()
      if (chosen.length >= limit || titles.has(title) || (distinct && publishers.has(publisher))) {
        continue
      }
      publishers.add(publisher)
      titles.add(title)
      chosen.push(c)
    }
  }
  return Promise.all(
    chosen.map(async (c, i) => {
      const { text } = await read<{ text: string }>(ctx, c.body)
      const excerpt = passage(text, terms)
      const excerpts = [excerpt]
      if (compare) {
        const sections = (text.match(/[\s\S]{1,1100}/gu) ?? [])
          .map((block) => block.trim())
          .filter((block) => block.length >= 90)
        for (const block of sections.sort((a, b) => relevance(b, terms) - relevance(a, terms))) {
          if (excerpts.length === 3) {
            break
          }
          if (!excerpts.some((e) => e.includes(block.slice(0, 80)) || block.includes(e.slice(0, 80)))) {
            excerpts.push(block)
          }
        }
      }
      return {
        id: c.id,
        excerpts,
        source: c.source,
        url: c.url,
        title: c.title,
        material: {
          id: "B" + (i + 1),
          kind: "background" as const,
          text: c.title + "\n" + excerpt,
          similarity: Number(c.similarity.toFixed(4)),
          version: c.version
        }
      }
    })
  )
}
type Match = Awaited<ReturnType<typeof inspiration>>[number]
export async function selectLibrary(ctx: Context, job: Work, items: Match[], selections: unknown, free: number) {
  ensure(Array.isArray(selections))
  const pins: Evidence[] = []
  const library = []
  for (const selection of selections) {
    if (!isRecord(selection) || pins.length >= Math.min(3, free)) {
      continue
    }
    const { quote } = selection
    const match = items.find((item) => item.material.id === selection.id)
    if (
      !match ||
      typeof quote !== "string" ||
      quote.trim().length < 10 ||
      quote.length > 160 ||
      pins.some((pin) => pin.url === match.url)
    ) {
      continue
    }
    const excerpt = match.excerpts.find((text) => text.includes(quote.trim()))
    if (!excerpt) {
      continue
    }
    const { url, title, source, id } = match
    pins.push({ url, title, source, id, excerpt, kind: "feed", version: match.material.version })
    library.push({
      url,
      title,
      strength: str(selection.strength, 600, true),
      addition: str(selection.addition, 600, true)
    })
  }
  job.library = library
  if (pins.length) {
    job.libraryKey = (await put(ctx, pins)).key
  }
}

// Keep the saved pin compact. For model calls read more of the same validated
// version, dividing the context window among sources and retaining the pin.
export function contextPassages(text: string, anchor: string, query: string, limit: number) {
  const start = text.indexOf(anchor)
  ensure(start >= 0 && anchor.length, "stale")
  if (text.length <= limit) {
    return text
  }
  const terms = tokens(query)
  const covered = tokens(anchor)
  const selected = [{ offset: start, text: anchor }]
  const blocks = [
    { text: text.slice(0, start), offset: 0 },
    { text: text.slice(start + anchor.length), offset: start + anchor.length }
  ].flatMap((section) =>
    [...section.text.matchAll(/[\s\S]{1,1000}/gu)].map((m) => ({
      offset: section.offset + m.index,
      text: m[0],
      terms: tokens(m[0])
    }))
  )
  let left = limit - anchor.length
  while (left > 0 && blocks.length) {
    let best = -1,
      highest = -Infinity
    for (const [i, b] of blocks.entries()) {
      if (b.text.length + 5 > left) {
        continue
      }
      let novelty = 0,
        hits = 0
      for (const word of b.terms) {
        if (!covered.has(word)) {
          novelty++
        }
        if (terms.has(word)) {
          hits++
        }
      }
      const separation = Math.min(...selected.map((x) => Math.abs(x.offset - b.offset))) / text.length
      const score = hits + (2 * novelty) / Math.max(1, b.terms.size) + 2 * separation
      if (score > highest) {
        best = i
        highest = score
      }
    }
    if (best < 0) {
      break
    }
    const [chosen] = blocks.splice(best, 1)
    for (const term of chosen.terms) {
      covered.add(term)
    }
    selected.push(chosen)
    left -= chosen.text.length + 5
  }
  return selected
    .sort((a, b) => a.offset - b.offset)
    .map((x) => x.text)
    .join("\n[…]\n")
}

export async function expandEvidence(ctx: Context, job: Work, pins: Evidence[]) {
  const archived = pins.filter(
    (p) => p.kind === "feed" && ctx.row.manifest.sources.some((s) => s.id === p.source && s.archive)
  )
  if (!archived.length) {
    return pins
  }
  const rows = await database(ctx.env)
    .select({ id: docs.id, source: docs.source, owner: docs.owner, version: docs.version, body: docs.body })
    .from(docs)
    .where(
      and(
        eq(docs.installation, ctx.row.installation),
        eq(docs.state, "ready"),
        inArray(
          docs.id,
          archived.map((p) => p.id)
        )
      )
    )
  const budget = Math.min(12000, Math.floor((job.kind === "ideas" ? 32000 : 18000) / archived.length))
  // Reuse the approved assignment during automatic review. A new headline or
  // narrower editorial focus must not move evidence out of the review window.
  const draft =
    job.kind === "review" && job.parent
      ? ctx.row.manifest.jobs.find((j) => j.kind === "draft" && j.id === job.parent)
      : undefined
  const assignment = draft ?? job
  const query = [assignment.title, assignment.idea?.question, assignment.idea?.brief].filter(Boolean).join(" ")
  return Promise.all(
    pins.map(async (pin) => {
      if (!archived.includes(pin)) {
        return pin
      }
      const owner = ctx.row.manifest.sources.find((s) => s.id === pin.source)?.owner
      const row = rows.find(
        (r) => r.id === pin.id && r.source === pin.source && r.owner === owner && r.version === pin.version
      )
      ensure(row?.body && owner, "stale")
      const { text } = await read<{ text: string }>(ctx, row.body)
      return { ...pin, excerpt: contextPassages(text, pin.excerpt, query, budget) }
    })
  )
}
