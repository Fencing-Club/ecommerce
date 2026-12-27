import { and, asc, eq, gt, inArray, isNotNull } from "drizzle-orm"
import { database } from "../db"
import { blogDocuments as docs } from "../db/schema"
import { CrawlFailure } from "./publication"
import { type Context, ensure, read, type Source } from "./storage"

export const embeddingModel = "@cf/baai/bge-m3"
export interface EmbeddingService {
  run(model: string, params: { text: string[] }): Promise<{ data: number[][] }>
}
type Vector = { id: string; namespace: string; values: number[]; metadata: Record<string, string> }
export interface VectorStore {
  upsert(rows: Vector[]): Promise<unknown>
  deleteByIds(ids: string[]): Promise<unknown>
  query(
    values: number[],
    options: { namespace: string; topK: number; returnMetadata: "all" }
  ): Promise<{ matches: { id: string; score: number; metadata?: Record<string, string> }[] }>
}
export type Document = typeof docs.$inferSelect
type SavedVector = Vector & { model: string }
export function scope(ctx: Context, source: Source) {
  return and(
    eq(docs.installation, ctx.row.installation),
    eq(docs.source, source.id),
    eq(docs.owner, source.owner ?? "")
  )
}
export function articleSegments(text: string) {
  const segments: string[] = []
  let chunk = ""
  for (const character of text) {
    chunk += character
    if (chunk.length >= 3200) {
      segments.push(chunk)
      chunk = ""
    }
  }
  if (chunk) {
    segments.push(chunk)
  }
  return segments
}
/** Pool the whole article, including the tail of long posts. Use the same encoder for search. */
async function encode(ai: EmbeddingService, text: string) {
  const total = Array<number>(1024).fill(0)
  const chunks = articleSegments(text)
  if (chunks.length > 64) {
    throw new CrawlFailure("size")
  }
  for (let i = 0; i < chunks.length; i += 8) {
    const group = chunks.slice(i, i + 8)
    const { data } = await ai.run(embeddingModel, { text: group })
    ensure(data?.length === group.length, "embedding")
    for (const [index, values] of data.entries()) {
      ensure(values.length === total.length && values.every(Number.isFinite), "embedding")
      for (const [j, value] of values.entries()) {
        total[j] += value * group[index].length
      }
    }
  }
  const norm = Math.hypot(...total)
  ensure(norm > 0 && Number.isFinite(norm), "embedding")
  return total.map((n) => n / norm)
}
export async function embed(ctx: Context, doc: Document) {
  const { env, row, bucket } = ctx
  ensure(env.BLOG_AI && doc.body && doc.version && doc.owner && doc.installation === row.installation, "embedding")
  const path = doc.source + "/archive/" + doc.id + "/" + doc.version + ".vector"
  const key = row.installation + "/" + path
  const saved = await bucket.get(key)
  if (saved) {
    const data = await saved.json<SavedVector>()
    if (
      data.metadata.owner === doc.owner &&
      data.model === embeddingModel &&
      data.metadata.version === doc.version &&
      data.namespace === row.installation
    ) {
      return path
    }
  }
  const body = await read<{ text: string }>(ctx, doc.body)
  const values = await encode(env.BLOG_AI, (doc.title ?? "") + "\n" + body.text)
  const record: SavedVector = {
    id: doc.id,
    namespace: row.installation,
    model: embeddingModel,
    values,
    metadata: { owner: doc.owner, source: doc.source, version: doc.version, installation: row.installation }
  }
  ensure(await bucket.put(key, JSON.stringify(record)), "storage")
  return path
}
export async function publishVector(ctx: Context, doc: Document, path: string) {
  const store = ctx.env.BLOG_VECTORS
  if (!store) {
    return false
  }
  const { id, namespace, values, metadata } = await read<SavedVector>(ctx, path)
  ensure(
    id === doc.id &&
      namespace === ctx.row.installation &&
      metadata.version === doc.version &&
      metadata.owner === doc.owner &&
      metadata.source === doc.source,
    "embedding"
  )
  await store.upsert([{ id, namespace, values, metadata }])
  return true
}
// Sign bits give a compact, tenant-local candidate index while the full vectors remain in private R2.
export function signature(values: number[]) {
  let bytes = ""
  for (let i = 0; i < values.length; i += 8) {
    let byte = 0
    for (let bit = 0; bit < 8; bit++) {
      if (values[i + bit] >= 0) {
        byte += 2 ** bit
      }
    }
    bytes += String.fromCharCode(byte)
  }
  return btoa(bytes)
}
// Precompute byte-pair Hamming distances once per isolate.
const distances = new Uint8Array(65536)
for (let a = 0; a < 256; a++) {
  for (let b = 0; b < 256; b++) {
    distances[a * 256 + b] = distances[Math.floor(a / 2) * 256 + Math.floor(b / 2)] + Number(a % 2 !== b % 2)
  }
}
function similarity(query: string, value: string) {
  const vector = atob(value)
  let differing = 0
  for (let i = 0; i < query.length; i++) {
    differing += distances[query.charCodeAt(i) * 256 + vector.charCodeAt(i)]
  }
  return Math.cos((Math.PI * differing) / (query.length * 8))
}
async function shortlist(ctx: Context, sources: Source[], values: number[]) {
  const query = atob(signature(values))
  const top: { id: string; score: number }[] = []
  let cursor = ""
  for (let page = 0; page < 32; page++) {
    const rows = await database(ctx.env)
      .select({ id: docs.id, key: docs.signature, source: docs.source, owner: docs.owner })
      .from(docs)
      .where(
        and(
          eq(docs.installation, ctx.row.installation),
          inArray(
            docs.source,
            sources.map((s) => s.id)
          ),
          gt(docs.id, cursor),
          eq(docs.state, "ready"),
          isNotNull(docs.signature)
        )
      )
      .orderBy(asc(docs.id))
      .limit(2048)
    for (const r of rows) {
      if (!r.key || !sources.some((s) => s.id === r.source && s.owner === r.owner)) {
        continue
      }
      const score = similarity(query, r.key)
      if (score > 0.28) {
        top.push({ id: r.id, score })
      }
    }
    top.sort((a, b) => b.score - a.score)
    top.splice(24)
    if (rows.length < 2048) {
      break
    }
    cursor = rows[rows.length - 1].id
  }
  if (!top.length) {
    return new Map<string, number>()
  }
  const rows = await database(ctx.env)
    .select({ id: docs.id, source: docs.source, owner: docs.owner, version: docs.version, path: docs.vector })
    .from(docs)
    .where(
      and(
        eq(docs.installation, ctx.row.installation),
        eq(docs.state, "ready"),
        inArray(
          docs.id,
          top.map((t) => t.id)
        )
      )
    )
  const ranks = new Map<string, number>()
  await Promise.all(
    rows.map(async (row) => {
      if (!row.path || !sources.some((s) => s.id === row.source && s.owner === row.owner)) {
        return
      }
      const saved = await read<SavedVector>(ctx, row.path)
      if (
        saved.model !== embeddingModel ||
        saved.id !== row.id ||
        saved.namespace !== ctx.row.installation ||
        saved.metadata.installation !== ctx.row.installation ||
        saved.metadata.version !== row.version ||
        saved.metadata.owner !== row.owner ||
        saved.metadata.source !== row.source
      ) {
        return
      }
      const exact = values.reduce((sum, value, i) => sum + value * saved.values[i], 0)
      if (exact > 0.4) {
        ranks.set(row.id, exact)
      }
    })
  )
  return ranks
}
export async function semantic(ctx: Context, term: string, sources: Source[]) {
  const { BLOG_AI: ai, BLOG_VECTORS: store } = ctx.env
  if (!term.trim() || !ai || !sources.length) {
    return new Map<string, number>()
  }
  const vector = await encode(ai, term)
  if (!store) {
    return shortlist(ctx, sources, vector)
  }
  const namespace = ctx.row.installation
  // Vectorize accepts mutations before they are searchable. Keep fresh archives usable
  // during that window and on transient query failures.
  const { matches } = await store
    .query(vector, { namespace, topK: 48, returnMetadata: "all" })
    .catch(() => ({ matches: [] }))
  const eligible = matches.filter(
    (m) =>
      m.metadata?.installation === namespace &&
      sources.some((s) => s.id === m.metadata?.source && !!s.owner && s.owner === m.metadata.owner)
  )
  if (!eligible.length) {
    return shortlist(ctx, sources, vector)
  }
  const rows = await database(ctx.env)
    .select({ id: docs.id, source: docs.source, owner: docs.owner, version: docs.version })
    .from(docs)
    .where(
      and(
        eq(docs.installation, namespace),
        inArray(
          docs.id,
          eligible.map((m) => m.id)
        ),
        eq(docs.state, "ready"),
        eq(docs.indexed, true)
      )
    )
  const ranks = new Map<string, number>()
  for (const row of rows) {
    const hit = eligible.find(
      (m) =>
        m.id === row.id &&
        m.metadata?.version === row.version &&
        m.metadata?.owner === row.owner &&
        m.metadata?.source === row.source
    )
    if (hit && hit.score > 0.4) {
      ranks.set(hit.id, hit.score)
    }
  }
  return ranks.size ? ranks : shortlist(ctx, sources, vector)
}
