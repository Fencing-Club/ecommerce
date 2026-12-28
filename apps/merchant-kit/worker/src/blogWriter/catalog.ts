import { and, desc, eq, gt, inArray, isNotNull, lt, notExists, notInArray, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"
import { chunks, database } from "../db"
import { blogCatalog as rows } from "../db/schema"
import type { Entry } from "./sources"
import { type Context, type Source, day, ensure, read } from "./storage"

const newer = alias(rows, "newer")
const scope = (ctx: Context, s: Source) => and(eq(rows.installation, ctx.row.installation), eq(rows.source, s.id))

/** Resolve a GID only within the committed generations, including withdrawals in later deltas. */
function visible(ctx: Context, s: Source, cycles: number[]) {
  ensure(cycles.length)
  return and(
    scope(ctx, s),
    inArray(rows.cycle, cycles),
    isNotNull(rows.version),
    cycles.length > 1
      ? notExists(
          database(ctx.env)
            .select({ id: newer.gid })
            .from(newer)
            .where(
              and(
                eq(newer.installation, rows.installation),
                eq(newer.source, rows.source),
                eq(newer.gid, rows.gid),
                gt(newer.cycle, rows.cycle),
                inArray(newer.cycle, cycles)
              )
            )
        )
      : undefined
  )
}

export async function stage(ctx: Context, s: Source, cycle: number, items: { id: string; doc?: Entry }[]) {
  const db = database(ctx.env)
  // The one-minute overlap can return the same GID on successive scans. Compare
  // against the committed version so a repeated read doesn't become a new change.
  const prior = new Map<string, string | null>()
  if (s.catalog && s.progress?.delta) {
    for (const group of chunks(items, 60)) {
      const existing = await db
        .select({ id: rows.gid, version: rows.version })
        .from(rows)
        .where(
          and(
            visible(ctx, s, s.catalog),
            inArray(
              rows.gid,
              group.map((item) => item.id)
            )
          )
        )
      for (const row of existing) {
        prior.set(row.id, row.version)
      }
    }
  }
  const changes = items.filter((item) => prior.get(item.id) !== item.doc?.version)
  const batch = chunks(changes, 10).map((part) =>
    db
      .insert(rows)
      .values(
        part.map(({ id, doc }) => ({
          installation: ctx.row.installation,
          source: s.id,
          cycle,
          gid: id,
          title: doc?.title ?? "",
          url: doc?.url ?? "",
          version: doc?.version ?? null,
          body: doc?.text ?? "",
          bytes: doc ? new TextEncoder().encode(JSON.stringify(doc)).length : 0
        }))
      )
      .onConflictDoNothing()
  )
  const [first, ...rest] = batch
  if (first) {
    await db.batch([first, ...rest])
  }
  return changes.length
}

export function generations(s: Source) {
  ensure(s.transfer && s.progress)
  return [...(s.progress.delta ? (s.catalog ?? []) : []), s.transfer.cycle]
}

export async function summarize(ctx: Context, s: Source) {
  const cycles = generations(s)
  const [result] = await database(ctx.env)
    .select({
      count: sql<number>`count(*)`,
      bytes: sql<number>`coalesce(sum(${rows.bytes}),0)`
    })
    .from(rows)
    .where(visible(ctx, s, cycles))
  return result
}

/** Keep the prior snapshot readable until all three sources have finished. */
export async function catalogEntries(ctx: Context, s: Source, words: string[] = [], ids?: string[], limit = 500) {
  if (!s.catalog?.length) {
    return s.index ? read<Entry[]>(ctx, s.index) : []
  }
  const rank = words.length
    ? sql.join(
        words.map((word) => sql`(3*(instr(lower(${rows.title}),${word})>0)+(instr(lower(${rows.body}),${word})>0))`),
        sql` + `
      )
    : sql`0 + 0`
  const found = await database(ctx.env)
    .select({ id: rows.gid, title: rows.title, url: rows.url, text: rows.body, version: rows.version })
    .from(rows)
    .where(and(visible(ctx, s, s.catalog), ids ? inArray(rows.gid, ids) : undefined))
    .orderBy(desc(rank), rows.gid)
    .limit(limit)
  return found.flatMap((item) => (item.version ? [{ ...item, version: item.version, kind: s.kind, source: s.id }] : []))
}

export async function discardExpired(ctx: Context) {
  const db = database(ctx.env)
  for (const s of ctx.row.manifest.sources) {
    if (s.kind === "feed") {
      continue
    }
    const keep = [...(s.catalog ?? []), ...(s.transfer ? [s.transfer.cycle] : [])]
    await db.delete(rows).where(and(scope(ctx, s), lt(rows.cycle, Date.now() - day), notInArray(rows.cycle, keep)))
  }
}

export async function* catalogTopics(ctx: Context, s: Source) {
  if (!s.catalog?.length) {
    if (s.index) {
      yield* await read<Entry[]>(ctx, s.index)
    }
    return
  }
  let after = ""
  for (;;) {
    const page = await database(ctx.env)
      .select({
        gid: rows.gid,
        title: rows.title,
        version: rows.version,
        text: sql<string>`substr(${rows.body},1,600)`
      })
      .from(rows)
      .where(and(visible(ctx, s, s.catalog), gt(rows.gid, after)))
      .orderBy(rows.gid)
      .limit(500)
    for (const row of page) {
      after = row.gid
      if (row.version) {
        yield { ...row, version: row.version }
      }
    }
    if (page.length < 500) {
      return
    }
  }
}
