import { referenceAttributes } from "../../../shared/blogLinks"
import { activeJob, type DocBody, type Finding, type Grade } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { clean, escaped, plain } from "./content"
import { placementIndex } from "./linkPlacement"
import { coverageScore, editedBody, type ProductEdit } from "./productContext"
import { background, search } from "./sources"
import { type Context, type Work, read, revise, enqueue, uid, inheritBrief } from "./storage"

export const minimumFit = 7
export function passesLinkReview(scores?: Grade[]) {
  return ["accuracy", "relevance", "naturalness", "restraint"].every((name) =>
    scores?.some((s) => s.name === "bw-links-" + name && s.scale === "1-10" && s.value >= minimumFit)
  )
}

export function improvesLinks(previous: Grade[] | undefined, next: Grade[]) {
  const before = coverageScore(previous)
  return (
    before !== undefined &&
    (coverageScore(next) ?? 0) > before &&
    passesLinkReview(next) &&
    previous?.every((prior) =>
      next.some((s) => s.name === prior.name && s.scale === prior.scale && s.value >= prior.value)
    )
  )
}

/** A group audit can veto a placement. Only a strict subset can be reviewed again. */
export function retainedLinks(reviewed: string[], placements: unknown, removals: unknown) {
  if (!Array.isArray(removals) || !removals.length) {
    return reviewed
  }
  if (!Array.isArray(placements) || placements.length !== reviewed.length) {
    return []
  }
  const ids = new Set<string>()
  for (const item of removals) {
    if (
      !isRecord(item) ||
      typeof item.candidateId !== "string" ||
      typeof item.reason !== "string" ||
      !item.reason.trim()
    ) {
      return []
    }
    ids.add(item.candidateId)
  }
  const kept = reviewed.filter((_, i) => {
    const placement: unknown = placements[i]
    return isRecord(placement) && typeof placement.candidateId === "string" && !ids.delete(placement.candidateId)
  })
  return ids.size ? [] : kept
}

/** The group audit and insertion must use the same shortlist. Pending is different from no matches. */
export function eligibleLinks(jobs: Work[], review: Work, findings: Finding[]) {
  const scores = jobs.filter(
    (j) =>
      j.kind === "scores" && j.parent === review.id && j.revision === review.revision && j.link?.mode === "suggested"
  )
  if (scores.some(activeJob)) {
    return
  }
  return findings.filter(
    (f) =>
      f.target &&
      !f.decision &&
      scores.some(
        (j) =>
          j.id === f.evaluation &&
          j.state === "done" &&
          j.link?.anchor === f.excerpt &&
          j.link.kind === f.target?.kind &&
          // Only an intentional skip can defer to the article-wide audit. A missing,
          // interrupted or low grade must never become a pass.
          ((j.evaluationSkipped && !j.unpriced && !j.scores?.length) ||
            j.scores?.some((s) => s.name === "bw-link-fit" && s.scale === "1-10" && s.value >= minimumFit))
      )
  )
}

/** Match decoded text in one paragraph, list item or data cell without rewriting the sentence. */
export function placeLinks(body: string, findings: Finding[]) {
  const inserted = new Set<Finding>()
  const used = new Set(clean(body).links)
  const locate = placementIndex(body)
  type Placement = { start: number; end: number; anchor: string }
  const edits = new Map<number, { end: number; text: string; placements: Placement[] }>()
  for (const finding of findings) {
    const { target, excerpt } = finding
    const context = finding.linkContext ?? excerpt
    if (!target || target.kind === "feed" || used.has(target.url)) {
      continue
    }
    const attrs = referenceAttributes(target.url, target.id)
    if (!attrs) {
      continue
    }
    const node = locate(excerpt, context, finding.linkHeading)
    if (!node) {
      continue
    }
    const at = node.at
    const attributes = Object.entries(attrs)
      .map(([key, value]) => " " + key + '="' + escaped(value) + '"')
      .join("")
    const anchor = '<a href="' + escaped(target.url) + '"' + attributes + ">" + escaped(excerpt) + "</a>"
    const edit = edits.get(node.start) ?? { end: node.end, text: node.text, placements: [] }
    const end = at + excerpt.length
    if (edit.placements.some((p) => at < p.end && end > p.start)) {
      continue
    }
    edit.placements.push({ start: at, end, anchor })
    edits.set(node.start, edit)
    inserted.add(finding)
    used.add(target.url)
  }
  // Resolve every context against the same revision. Inserting one link can split
  // the text run containing another approved anchor's context.
  let next = body
  for (const [start, edit] of [...edits].sort(([a], [b]) => b - a)) {
    let at = 0
    let block = ""
    for (const p of edit.placements.sort((a, b) => a.start - b.start)) {
      block += escaped(edit.text.slice(at, p.start)) + p.anchor
      at = p.end
    }
    next = next.slice(0, start) + block + escaped(edit.text.slice(at)) + next.slice(edit.end)
  }
  if (plain(next) !== plain(body)) {
    return { body, inserted: new Set<Finding>() }
  }
  return { body: inserted.size ? clean(next).body : body, inserted }
}

/** Either the audit or the last individual fit score can finish first. Only finalize the original generated head. */
export async function applyAutomaticLinks(ctx: Context, finished: Work) {
  const m = ctx.row.manifest
  if (!m.settings.automation || finished.state !== "done") {
    return
  }
  if (finished.kind !== "review" && finished.link?.mode !== "suggested") {
    return
  }
  const review = finished.kind === "review" ? finished : m.jobs.find((j) => j.id === finished.parent)
  if (!review?.parent || review.kind !== "review" || review.state !== "done" || !passesLinkReview(review.scores)) {
    return
  }
  const article = m.articles.find((a) => a.id === review.target)
  const head = article?.history[0]
  if (
    !article ||
    article.pending ||
    article.remote ||
    !head?.generated ||
    head.approved ||
    head.linkedFrom ||
    head.id !== review.revision ||
    !head.review ||
    m.jobs.some((j) => j.revision === head.id && (j.kind === "title" || j.kind === "passage" || j.kind === "polish")) ||
    m.jobs.find((j) => j.kind === "review" && j.revision === head.id) !== review ||
    !m.jobs.some((j) => j.kind === "draft" && j.id === review.parent && j.article === article.id && j.state === "done")
  ) {
    return
  }
  // A grader can recover after group review. Only insert a placement the group actually reviewed.
  const edits = review.productEditsKey ? await read<ProductEdit[]>(ctx, review.productEditsKey) : []
  const findings = [
    ...head.review.filter((f) => !edits.some((e) => e.finding.target?.url === f.target?.url)),
    ...edits.map((e) => e.finding)
  ]
  const candidates = eligibleLinks(m.jobs, review, findings)?.filter(
    (finding) => finding.evaluation && review.reviewedLinks?.includes(finding.evaluation)
  )
  if (!candidates?.length) {
    return
  }
  // A stale listing or lost access leaves a suggestion. Never retry a paid evaluation for a lookup failure.
  const query = await background(ctx).catch(() => undefined)
  if (!query) {
    return
  }
  const verified: Finding[] = []
  for (const finding of candidates) {
    const target = finding.target
    if (!target || target.kind === "feed") {
      continue
    }
    const [match] = await search(ctx, "", true, true, [target], query).catch(() => [])
    if (match?.url === target.url && match.kind === target.kind) {
      verified.push(finding)
    }
  }
  if (!verified.length) {
    return
  }
  const { doc } = await read<{ doc: DocBody }>(ctx, head.id)
  const revised = edits.length ? editedBody(doc.body, edits) : doc.body
  if (!revised) {
    return
  }
  const { body, inserted } = placeLinks(revised, verified)
  if (edits.length && (inserted.size !== review.reviewedLinks?.length || edits.some((e) => !inserted.has(e.finding)))) {
    return
  }
  if (!inserted.size) {
    return
  }
  await revise(ctx, { ...doc, body }, review.actor, article.id, head.id, true)
  const linked = article.history[0]
  linked.linkedFrom = head.id
  linked.review = findings.map((f) => (inserted.has(f) ? { ...f, decision: "inserted" } : { ...f }))
  if (!edits.length) {
    linked.evaluation = head.evaluation
    return
  }
  const score = enqueue(m, "scores", article.id, doc.title, review.actor)
  score.scope = "article"
  score.revision = linked.id
  score.parent = review.parent
  score.article = article.id
  const draft = m.jobs.find((j) => j.id === review.parent)
  score.articlePanel = draft?.articlePanel
  score.prompts = draft?.prompts && { "review/answer": draft.prompts["review/answer"] }
  score.settings = review.settings
  score.sources = review.sources
  score.trace = review.trace ?? uid()
  score.span = uid().slice(0, 16)
  inheritBrief(m, score, article.id)
  linked.evaluation = score.id
}
