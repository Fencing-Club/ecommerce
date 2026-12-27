import { and, asc, eq, gt, inArray, or, sql } from "drizzle-orm"
import type { ArchivePage, ArchiveStats, Evidence } from "../../../shared/blogWriter"
import { chunks, database } from "../db"
import { blogDocuments as docs } from "../db/schema"
import { type Document, scope, semantic } from "./embeddings"
import type { Location } from "./publication"
import { approvedSeed, permittedPath } from "./publication"
import { type Context, digest, ensure, read, type Source } from "./storage"

export async function discover(ctx: Context, s: Source, locations: Location[]) {
  const { owner, cycle } = s
  ensure(owner && cycle)
  const installation = ctx.row.installation
  const reindex = ctx.env.BLOG_VECTORS ? 1 : 0
  // Headline indexes have no modification dates. Treat them as a rolling list of new links.
  const unchanged = s.publication?.headlines
    ? sql`1`
    : sql`excluded.last_modified is not null and excluded.last_modified=${docs.lastModified}`
  for (const group of chunks(locations, 5)) {
    const values = await Promise.all(
      group.map(async (item) => ({
        id: await digest(JSON.stringify([installation, s.id, item.url])),
        installation,
        source: s.id,
        owner,
        cycle,
        url: item.url,
        kind: item.kind,
        state: "fetch" as const,
        lastModified: item.modified ?? null
      }))
    )
    // Revisiting the same nested sitemap or URL in one crawl must never restart it.
    await database(ctx.env)
      .insert(docs)
      .values(values)
      .onConflictDoUpdate({
        target: docs.id,
        set: {
          cycle: sql`excluded.cycle`,
          ticket: null,
          due: 0,
          attempts: 0,
          cursor: 0,
          reason: null,
          state: sql`case when excluded.kind='page' and ${unchanged} and ${docs.state}='ready'
            then case when ${reindex}=1 and ${docs.indexed}=0 then 'embed' else 'ready' end
            else 'fetch' end`,
          lastModified: sql`excluded.last_modified`
        },
        setWhere: sql`${docs.cycle} < excluded.cycle`
      })
  }
}
// Keep older posts from rolling feeds visible, excluding any unfinished tasks from a canceled run.
function visible(ctx: Context, s: Source) {
  const cycle = eq(docs.cycle, s.cycle ?? 0)
  return and(
    scope(ctx, s),
    s.kind === "feed" || s.progress?.delta || (s.catalog && !s.transfer) ? or(cycle, eq(docs.state, "ready")) : cycle
  )
}
export async function archiveStats(ctx: Context, s: Source) {
  const rows = await database(ctx.env)
    .select({
      kind: docs.kind,
      state: docs.state,
      count: sql<number>`count(*)`,
      bytes: sql<number>`sum(bytes)`,
      cost: sql<number>`sum(cost)`,
      indexed: sql<number>`sum(indexed)`
    })
    .from(docs)
    .where(visible(ctx, s))
    .groupBy(docs.kind, docs.state)
  const stats: ArchiveStats = {
    discovered: 0,
    queued: 0,
    ready: 0,
    indexed: 0,
    cached: 0,
    failed: 0,
    review: 0,
    skipped: 0,
    maps: 0,
    bytes: 0,
    cost: 0
  }
  for (const r of rows) {
    if (r.kind === "map") {
      stats.maps += r.count
    } else {
      stats.discovered += r.count
    }
    if (["clean", "fetch", "embed"].includes(r.state)) {
      stats.queued += r.count
    }
    if (r.state === "failed" || r.state === "review" || r.state === "skipped" || r.state === "ready") {
      stats[r.state] += r.count
    }
    if (r.state === "ready") {
      stats.indexed += r.indexed
      stats.cached += r.count - r.indexed
      stats.bytes += r.bytes
    }
    stats.cost += r.cost
  }
  return stats
}
export async function inspectArchive(
  ctx: Context,
  s: Source,
  after: string,
  filter: string,
  sample: string
): Promise<ArchivePage> {
  const stats = await archiveStats(ctx, s)
  const rows = await database(ctx.env)
    .select()
    .from(docs)
    .where(and(visible(ctx, s), gt(docs.id, after), filter ? sql`state = ${filter}` : sql`state != 'mapped'`))
    .orderBy(asc(docs.id))
    .limit(13)
  const items = rows.slice(0, 12).map((r) => ({
    id: r.id,
    url: r.url,
    title: r.title || r.url,
    reason: r.reason ?? undefined,
    model: r.model ?? undefined,
    bytes: r.bytes,
    indexed: r.indexed,
    state: r.state,
    updated: r.updated ?? undefined
  }))
  const result: ArchivePage = { stats, items, next: rows.length > 12 ? items.at(-1)?.id : undefined }
  if (sample) {
    const r = rows.find((d) => d.id === sample)
    ensure(r, "changed")
    const raw = r.raw ? await read<{ sample: string }>(ctx, r.raw) : undefined
    const body = r.body && r.state === "ready" ? await read<{ text: string }>(ctx, r.body) : undefined
    result.sample = { raw: raw?.sample?.slice(0, 3500) ?? "", clean: body?.text.slice(0, 3500) ?? "" }
  }
  return result
}

function evidence(doc: Document, excerpt: string): Evidence {
  ensure(doc.title && doc.version)
  return { kind: "feed", url: doc.url, title: doc.title, version: doc.version, excerpt, id: doc.id, source: doc.source }
}
export async function archiveMatches(ctx: Context, term: string, selected?: Record<string, unknown>[]) {
  const archives = ctx.row.manifest.sources.filter(
    (s) => s.archive && s.kind === "feed" && !s.unavailable && s.owner && ctx.env.BLOG_FEEDS?.split(",").includes(s.url)
  )
  if (!archives.length) {
    return []
  }
  const candidates = archives.filter((s) => !selected || selected.some((p) => p.source === s.id))
  for (const s of candidates) {
    approvedSeed(ctx.env, s.url)
  }
  if (!candidates.length) {
    return []
  }
  const pins = selected?.filter((p) => candidates.some((s) => s.id === p.source))
  const ids = pins?.flatMap((p) => (typeof p.id === "string" ? [p.id] : []))
  if (ids && !ids.length) {
    return []
  }
  const ranks = selected
    ? new Map<string, number>()
    : await semantic(ctx, term, candidates).catch(() => new Map<string, number>())
  // The same IDs occur in WHERE and ORDER BY. Keep both lists plus the source
  // filter within D1's 100 bound parameters even at the 64-source limit.
  const nearest = [...ranks]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([id]) => id)
  const word = term.trim().replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")
  const contains = word
    ? sql`(title like ${"%" + word + "%"} escape '\\' or excerpt like ${"%" + word + "%"} escape '\\')`
    : undefined
  const rows = await database(ctx.env)
    .select()
    .from(docs)
    .where(
      and(
        eq(docs.state, "ready"),
        eq(docs.installation, ctx.row.installation),
        inArray(
          docs.source,
          candidates.map((s) => s.id)
        ),
        ids ? inArray(docs.id, ids) : or(contains, nearest.length ? inArray(docs.id, nearest) : undefined)
      )
    )
    .orderBy(nearest.length ? sql`case when ${inArray(docs.id, nearest)} then 0 else 1 end` : asc(docs.id))
    .limit(30)
  const matches = await Promise.all(
    rows.map(async (doc) => {
      if (
        !candidates.some(
          (s) => s.id === doc.source && s.owner === doc.owner && permittedPath(new URL(doc.url), s.robots ?? [])
        )
      ) {
        return []
      }
      let text = doc.excerpt ?? ""
      const pin = pins?.find((p) => p.id === doc.id && p.source === doc.source && p.version === doc.version)
      if (pins && !pin) {
        return []
      }
      if (doc.body && typeof pin?.excerpt === "string" && pin.excerpt.length <= 1200 && !text.includes(pin.excerpt)) {
        text = (await read<{ text: string }>(ctx, doc.body)).text
        ensure(text.includes(pin.excerpt), "stale")
      }
      const start = Math.max(0, text.toLowerCase().indexOf(term.toLowerCase()) - 80)
      const excerpt =
        typeof pin?.excerpt === "string" && pin.excerpt.length <= 1200 && text.includes(pin.excerpt)
          ? pin.excerpt
          : text.slice(start, start + 1200)
      return [
        {
          rank: (ranks.get(doc.id) ?? 0) * 4 + (doc.title?.toLowerCase().includes(term.toLowerCase()) ? 3 : 1),
          match: evidence(doc, excerpt)
        }
      ]
    })
  )
  return matches.flat()
}
