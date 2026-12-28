import type { Grade } from "../../../shared/blogWriter"
import { isRecord, isStringList } from "../../../shared/valueGuards"
import { plain, str } from "./content"
import { checksFor } from "./generation"
import { ensure, type Work } from "./storage"

type Data = Record<string, unknown>
/** A standalone manual entry may have no original assignment to assess. */
export function needsAnswer(job: Work) {
  return (
    job.scope === "article" &&
    Boolean(job.draftStage || job.rejectedCopy || job.question || job.purpose || job.originalKeywords?.length)
  )
}

export function assessment(job: Work) {
  const expected = job.scope && !job.evaluationSkipped ? checksFor(job.scope, job.articlePanel) : []
  const skipped = job.scope ? checksFor(job.scope).filter((name) => !expected.includes(name)) : []
  const missing = expected.filter((name) => !job.scores?.some((g) => g.name === name))
  const answerPending = !job.evaluationSkipped && needsAnswer(job) && !job.answer
  return {
    complete: !!job.scope && !job.evaluationSkipped && job.state === "done" && !missing.length && !answerPending,
    articlePanel: job.scope === "article" ? (job.articlePanel ?? "full") : undefined,
    expected,
    skipped,
    missing,
    paused: job.pausedJudges,
    answerPending,
    answer: job.answer
  }
}
function intent(brief: Data) {
  const { topic, focus, purpose, keywords, reader, articleType, locale, asOf } = brief
  return { topic, focus, purpose, keywords, reader, articleType, locale, asOf }
}
/** Retain the full authoring run privately. Graders see the assignment, not the previous verdict. */
export function gradingContext(input: Data) {
  ensure(isRecord(input.brief))
  const { voice, formatting } = input.brief
  return {
    brief: { ...intent(input.brief), voice, formatting },
    sources: input.sources
  }
}
/** Only fields that could appear on the published page belong in an article assessment. */
export function visibleArticle(output: Data) {
  const { title, bodyHtml, excerpt } = output
  ensure(typeof title === "string" && typeof bodyHtml === "string" && typeof excerpt === "string")
  return { title, bodyHtml, excerpt }
}
export function assignment(input: Data, output: Data) {
  ensure(isRecord(input.brief) && typeof output.bodyHtml === "string")
  // Hide the commission, rewritten title and other judges' comments. They can
  // easily persuade the judge to assess a different question.
  const brief = intent(input.brief)
  const { topic, focus, purpose, keywords } = brief
  if (!focus && !purpose && !topic && !(isStringList(keywords) && keywords.some((key) => key.trim()))) {
    return
  }
  const sources = Array.isArray(input.sources)
    ? input.sources.filter((s: unknown) => isRecord(s) && s.kind !== "background")
    : []
  return {
    brief,
    article: plain(output.bodyHtml),
    sources
  }
}

export function checkAnswer(input: Data, result: Data) {
  const { verdict, score, evidence, sourceIds } = result
  ensure(typeof input.article === "string" && Array.isArray(input.sources))
  ensure(verdict === "complete" || verdict === "partial" || verdict === "missing" || verdict === "unsupported")
  ensure(evidence === "supported" || evidence === "unsupported" || evidence === "independent")
  ensure(typeof score === "string" && /^(?:[1-9]|10)$/u.test(score) && isStringList(sourceIds))
  const quote = str(result.quote, 600).replace(/\s+/gu, " ").trim()
  const reason = str(result.reason, 1200, true)
  const repair = str(result.repair, 1200)
  const ids = new Set(input.sources.flatMap((s: unknown) => (isRecord(s) && s.kind !== "background" ? [s.id] : [])))
  const valid =
    !!quote &&
    input.article.includes(quote) &&
    sourceIds.every((id) => ids.has(id)) &&
    (evidence !== "supported" || sourceIds.length > 0)
  const failed = !valid || verdict === "missing" || verdict === "unsupported" || evidence === "unsupported"
  const completeness = verdict === "partial" ? 6 : 10
  const limit = failed ? 3 : completeness
  return { verdict, quote, evidence, sourceIds, reason, repair, valid, value: Math.min(limit, Number(score)) }
}
export type Answer = ReturnType<typeof checkAnswer>

export function assessed(grades: Grade[], answer?: Answer) {
  if (!answer) {
    return grades
  }
  return grades.map((grade) => {
    if (grade.scale !== "1-10" || !["bw-reader-value", "bw-promise"].includes(grade.name)) {
      return grade
    }
    const value = Math.min(grade.value, answer.value)
    if (value === grade.value && (answer.value >= 8 || value < answer.value)) {
      return grade
    }
    const reason =
      !answer.valid && answer.verdict !== "missing"
        ? "The review could not verify the answer against the article and its sources."
        : answer.reason
    return { ...grade, value, comment: [reason, answer.repair].filter(Boolean).join(" ").slice(0, 1200) }
  })
}
