import type { Idea } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { catalogTopics } from "./catalog"
import type { DiscoveryHistory } from "./discoveryHistory"
import { embeddingModel } from "./embeddings"
import { tokens } from "./inspiration"
import type { Entry } from "./sources"
import { type Context, ensure, put, read, type Work } from "./storage"

type Topic = {
  kind: "idea" | "draft" | "published" | "batch"
  title: string
  question?: string
  status?: Idea["status"]
  detail?: string
}
type VectorCache = { model: string; vectors: [string, string][] }
type Vectors = Map<string, Float32Array>
type Decision = { title: string; match?: string; kind?: Topic["kind"]; similarity?: number; skipped: boolean }

export function topicKey(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()
}

// Keep this small private catalog independent of the publisher index. A new idea must
// participate in comparisons immediately, even within the same model response.
function feature(text: string) {
  return "text/" + text.trim()
}
function features(t: Topic) {
  return [feature(t.title), ...(t.question ? [feature(t.question)] : []), ...(t.detail ? [t.detail] : [])]
}
function pack(values: number[]) {
  ensure(values.length === 1024 && values.every(Number.isFinite), "embedding")
  const peak = Math.max(...values.map(Math.abs))
  ensure(peak > 0, "embedding")
  return btoa(String.fromCharCode(...values.map((x) => 128 + Math.round((127 * x) / peak))))
}
function unpack(value: string) {
  const vector = Float32Array.from(atob(value), (byte) => byte.charCodeAt(0) - 128)
  const norm = Math.hypot(...vector)
  ensure(vector.length === 1024 && norm > 0, "embedding")
  return vector.map((n) => n / norm)
}
async function encode(ctx: Context, keys: Set<string>, vectors: Vectors, details: Map<string, string>) {
  const ai = ctx.env.BLOG_AI
  if (!ai) {
    return []
  }
  const missing = [...keys].filter((key) => !vectors.has(key))
  const added: VectorCache["vectors"] = []
  for (let i = 0; i < missing.length; i += 16) {
    const batch = missing.slice(i, i + 16)
    const text = batch.map((key) => details.get(key) ?? key.slice("text/".length))
    const { data } = await ai.run(embeddingModel, { text })
    ensure(data?.length === batch.length, "embedding")
    for (const [j, values] of data.entries()) {
      const value = pack(values)
      vectors.set(batch[j], unpack(value))
      added.push([batch[j], value])
    }
  }
  return added
}
async function catalog(ctx: Context, job: Work) {
  const m = ctx.row.manifest
  const topics: Topic[] = []
  const vectors: Vectors = new Map()
  const details = new Map<string, string>()
  const cached = m.coverage && ctx.env.BLOG_AI ? await read<VectorCache>(ctx, m.coverage) : undefined
  if (cached?.model === embeddingModel) {
    for (const [key, value] of cached.vectors) {
      vectors.set(key, unpack(value))
    }
  }
  for (const s of m.sources) {
    if (s.kind !== "articles" || s.unavailable || (!s.catalog && !s.index)) {
      continue
    }
    job.sources = [...new Set([...(job.sources ?? []), s.id])]
    for await (const item of catalogTopics(ctx, s)) {
      const detail = "article/" + item.version
      details.set(detail, item.text.slice(0, 600) || item.title)
      topics.push({ kind: "published", title: item.title, detail })
    }
  }
  for (const article of m.articles) {
    const head = article.history[0]
    const published = article.remote?.published && article.remote.revision === head.id
    topics.push({ kind: published ? "published" : "draft", title: head.title })
  }
  for (const { id, title, question, status } of m.ideas) {
    if (id !== job.target) {
      topics.push({ kind: "idea", title, question, status })
    }
  }
  const keys = new Set(topics.filter((item) => item.kind !== "draft").flatMap(features))
  if (ctx.env.BLOG_AI) {
    const retained = cached?.model === embeddingModel ? cached.vectors.filter(([key]) => keys.has(key)) : []
    const added = await encode(ctx, keys, vectors, details)
    if (added.length || retained.length !== (cached?.vectors.length ?? 0)) {
      m.coverage = (await put(ctx, { model: embeddingModel, vectors: [...retained, ...added] })).key
    }
  }
  return { topics, vectors }
}

function similarity(a: string, b: string, vectors: Vectors) {
  const left = vectors.get(a)
  const right = vectors.get(b)
  if (!left || !right) {
    return 0
  }
  let dot = 0
  for (let i = 0; i < left.length; i++) {
    dot += left[i] * right[i]
  }
  return Math.min(1, dot)
}
function compare(topic: Topic, other: Topic, vectors: Vectors) {
  const title = topicKey(topic.title)
  const prior = topicKey(other.title)
  const question = topicKey(topic.question ?? "")
  const previous = topicKey(other.question ?? "")
  const exact = !!title && title === prior
  const titleScore = similarity(feature(topic.title), feature(other.title), vectors)
  const focusScore =
    topic.question && other.question ? similarity(feature(topic.question), feature(other.question), vectors) : 0
  const sameNumbers = (title.match(/\p{N}+/gu) ?? []).join() === (prior.match(/\p{N}+/gu) ?? []).join()
  const words = new Set(title.split(" "))
  const shared = new Set(prior.split(" ").filter((word) => words.has(word)))
  const lexical = shared.size / Math.max(1, new Set([...words, ...prior.split(" ")]).size)
  const relevance = Math.max(
    lexical,
    titleScore,
    focusScore,
    topic.question ? similarity(feature(topic.question), feature(other.title), vectors) : 0,
    other.question ? similarity(feature(topic.title), feature(other.question), vectors) : 0,
    other.detail ? similarity(feature(topic.title), other.detail, vectors) : 0,
    other.detail && topic.question ? similarity(feature(topic.question), other.detail, vectors) : 0
  )
  // Related installments, editions and audiences can legitimately share a subject.
  // An excerpt is useful for ranking but never sufficient to suppress an idea.
  const sameQuestion = question.length >= 16 && question === previous
  const sameAngle = titleScore >= 0.9 && (!previous || !question || focusScore >= 0.82)
  // A private draft can guard its exact title without ruling out a subject.
  const duplicate =
    exact ||
    (other.kind !== "draft" && sameNumbers && (sameQuestion || sameAngle || (focusScore >= 0.94 && titleScore >= 0.72)))
  return { other, duplicate, exact, score: exact || sameQuestion ? 1 : relevance }
}
function closest(topic: Topic, topics: Topic[], vectors: Vectors) {
  return topics
    .map((other) => compare(topic, other, vectors))
    .sort(
      (a, b) =>
        Number(b.duplicate) - Number(a.duplicate) ||
        b.score - a.score ||
        Number(b.other.kind === "published") - Number(a.other.kind === "published")
    )
}
// A blank discovery seed has no useful similarity score. Keep the last batch
// visible and use the selected sources to find relevant older work for the rest.
function discoveryContext(topics: Topic[], job: Work, history?: DiscoveryHistory) {
  const terms = tokens(
    [...(job.inspiration ?? []).map((p) => p.title), ...(job.searchDemand ?? []).map((p) => p.term)].join(" ")
  )
  const recent: Topic[] = (history?.recent ?? []).map((p) => ({ ...p, kind: "idea" }))
  const rank = (items: Topic[]) =>
    items
      .map((item) => {
        const score = [...tokens(item.title + " " + (item.question ?? ""))].filter((t) => terms.has(t)).length
        return { item, score }
      })
      .sort((a, b) => b.score - a.score)
      .map((r) => r.item)
  const unique = (items: Topic[]) => {
    const seen = new Set<string>()
    return items.filter((t) => {
      const key = topicKey(t.title)
      if (seen.has(key)) {
        return false
      }
      seen.add(key)
      return true
    })
  }
  const ideas = unique([
    ...recent.slice(0, 5),
    ...rank([...topics.filter((t) => t.kind === "idea"), ...recent.slice(5)])
  ])
  const published = unique(rank(topics.filter((t) => t.kind === "published")))
  return [...ideas.slice(0, 8), ...published.slice(0, 8), ...ideas.slice(8), ...published.slice(8)]
}

// Only use original generated angles. A merchant may have added private detail to a brief since.
async function generatedAngles(ctx: Context, topics: Topic[]) {
  const wanted = new Set(topics.filter((t) => t.kind === "idea").map((t) => topicKey(t.title)))
  const prior = ctx.row.manifest.jobs
    .filter((j) => j.kind === "ideas" && j.state === "done" && j.suggestions?.length && j.snapshots?.length)
    .slice(0, 8)
  const angles = new Map<string, string>()
  if (!wanted.size) {
    return angles
  }
  for (const task of prior) {
    const index = task.workflow?.findIndex((name) => name === "planning/candidates" || name === "topic-ideas") ?? -1
    const key = task.snapshots?.[index]
    if (!key) {
      continue
    }
    const result = await read<{ output: Record<string, unknown> }>(ctx, key)
    if (!Array.isArray(result.output.ideas)) {
      continue
    }
    for (const pitch of result.output.ideas) {
      if (!isRecord(pitch) || typeof pitch.title !== "string" || typeof pitch.angle !== "string") {
        continue
      }
      const name = topicKey(pitch.title)
      if (wanted.delete(name)) {
        angles.set(name, pitch.angle.slice(0, 350))
      }
    }
    if (!wanted.size) {
      break
    }
  }
  return angles
}

export async function coverageFor(ctx: Context, job: Work, history?: DiscoveryHistory) {
  const { topics, vectors } = await catalog(ctx, job)
  const seed: Topic = { kind: "idea", title: job.idea?.title ?? job.title, question: job.idea?.question }
  if (topics.length && seed.title) {
    await encode(ctx, new Set(features(seed)), vectors, new Map())
  }
  const discovery = job.kind === "ideas" && !job.title
  const ranked = discovery ? [] : closest(seed, topics, vectors)
  if (job.kind === "draft" || job.kind === "outline") {
    const alreadyWritten = ctx.row.manifest.jobs.some(
      (j) =>
        j.kind === "draft" &&
        j.article &&
        j.target === job.target &&
        j.idea?.title === seed.title &&
        j.idea.question === seed.question &&
        j.idea.brief === job.idea?.brief
    )
    ensure(!alreadyWritten && !ranked.some((hit) => hit.exact && hit.other.kind !== "idea"), "covered")
  }
  const seen = new Set<string>()
  const nearby = []
  const context = discovery ? discoveryContext(topics, job, history) : ranked.map((hit) => hit.other)
  const angles = job.kind === "ideas" ? await generatedAngles(ctx, context.slice(0, 16)) : undefined
  for (const other of context) {
    if (other.kind === "draft") {
      continue
    }
    const key = topicKey(other.title)
    if (!seen.has(key)) {
      nearby.push({
        kind: other.kind,
        title: other.title,
        priorAngle: angles?.get(key),
        question: other.question?.slice(0, 240),
        status: other.status
      })
      seen.add(key)
    }
    if (nearby.length === 16) {
      break
    }
  }
  async function screen(ideas: Idea[]) {
    const accepted: Idea[] = []
    const decisions: Decision[] = []
    if (topics.length || ideas.length > 1) {
      await encode(ctx, new Set(ideas.flatMap((idea) => features({ ...idea, kind: "batch" }))), vectors, new Map())
    }
    for (const idea of ideas) {
      const candidate: Topic = { kind: "batch", title: idea.title, question: idea.question }
      const hit = closest(candidate, topics, vectors).find(({ other, exact }) => other.kind !== "draft" || exact)
      const related = hit && (hit.duplicate || hit.score >= 0.76)
      decisions.push({
        title: idea.title,
        skipped: !!hit?.duplicate,
        match: related ? hit.other.title : undefined,
        kind: related ? hit.other.kind : undefined,
        similarity: hit ? Number(hit.score.toFixed(4)) : undefined
      })
      if (!hit?.duplicate) {
        if (related && !idea.overlap?.includes(hit.other.title)) {
          idea.overlap = ["“" + hit.other.title + "”", idea.overlap].filter(Boolean).join(" ")
        }
        accepted.push(idea)
        topics.push(candidate)
      }
    }
    return { accepted, decisions, compared: topics.length - accepted.length }
  }
  return { nearby, screen }
}

/** Reuse the coverage encoder, but cache only versioned store items. Never persist a private question. */
export async function storeSimilarities(ctx: Context, entries: Entry[], question: string) {
  const result = new Map<string, number>()
  if (!ctx.env.BLOG_AI || !entries.length || !question.trim()) {
    return result
  }
  const m = ctx.row.manifest
  const cached = m.storeVectors ? await read<VectorCache>(ctx, m.storeVectors) : undefined
  const vectors: Vectors = new Map()
  const descriptions = new Map(entries.map((row) => [row.version, row.title + "\n" + row.text.slice(0, 550)]))
  const retained = cached?.model === embeddingModel ? cached.vectors.filter(([key]) => descriptions.has(key)) : []
  for (const [key, value] of retained) {
    vectors.set(key, unpack(value))
  }
  // Backfill large catalogs gradually. All entries still compete on lexical relevance.
  const pending = [...descriptions.keys()].filter((key) => !vectors.has(key)).slice(0, 128)
  const added = await encode(ctx, new Set(pending), vectors, descriptions)
  if (added.length || retained.length !== (cached?.vectors.length ?? 0)) {
    m.storeVectors = (await put(ctx, { model: embeddingModel, vectors: [...retained, ...added] })).key
  }
  const query = feature(question.slice(0, 1100))
  await encode(ctx, new Set([query]), vectors, new Map())
  for (const version of descriptions.keys()) {
    result.set(version, similarity(version, query, vectors))
  }
  return result
}
