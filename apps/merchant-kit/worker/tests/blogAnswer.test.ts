import { expect, it } from "vitest"
import { articleChecks } from "../../shared/blogWriter"
import { assessed, assessment, assignment, checkAnswer, gradingContext } from "../src/blogWriter/answer"

const input = { article: "The entire workshop costs $48.", sources: [{ id: "R1", kind: "evidence" }] }
const result = {
  score: "9",
  verdict: "complete",
  quote: input.article,
  reason: "The total is clear.",
  repair: "",
  sourceIds: ["R1"],
  evidence: "supported"
}
const grades = ["bw-reader-value", "bw-promise", "bw-writing"].map((name) => ({
  name,
  value: 9,
  scale: "1-10" as const,
  comment: "Clear."
}))

it("gives article graders the original task, style and evidence without editorial hints", () => {
  const brief = { topic: "Workshop fees", voice: "Direct", formatting: "Short paragraphs", reader: "Parents" }
  expect(
    gradingContext({
      brief: { ...brief, commission: { focus: "A different question" }, evidence: "inferred", planReview: "Great" },
      sources: input.sources,
      critiques: { readerValue: 10 },
      outline: "proposed answer"
    })
  ).toEqual({ brief, sources: input.sources })
})

it("separates the original intent and visible body from the generated headline, narrowing and background", () => {
  const focus = "What will it cost?"
  const data = assignment(
    {
      brief: {
        focus,
        commission: { focus: "Who teaches?" },
        keywords: ["workshop fees"],
        reader: "Beginners",
        asOf: "2026-12-18"
      },
      sources: [...input.sources, { kind: "background", id: "R2" }]
    },
    { title: "$48", bodyHtml: "<p>The <strong>entire</strong> workshop costs $48.</p><script>fake</script>" }
  )
  expect(data?.brief.focus).toBe(focus)
  expect(data?.brief).toMatchObject({ reader: "Beginners", asOf: "2026-12-18" })
  expect(data?.brief).not.toHaveProperty("commission")
  expect(data?.article).toBe(input.article)
  expect(data?.sources).toEqual(input.sources)
})
it.each([
  [{ verdict: "partial" }, 6],
  [{ verdict: "missing", quote: "" }, 3],
  [{ evidence: "unsupported" }, 3],
  [{ sourceIds: ["R7"] }, 3],
  [{ sourceIds: [] }, 3],
  [{ quote: "The entire workshop costs $14." }, 3],
  [{ score: "7" }, 7],
  [{ score: "10" }, 9]
] as const)("reduces only the applicable grades for %j", (change, limit) => {
  const checked = checkAnswer(input, { ...result, ...change })
  expect(assessed(grades, checked).map((g) => g.value)).toEqual([limit, limit, 9])
  expect(grades[0].value).toBe(9)
  const old = [{ ...grades[0], scale: "0-4" as const, value: 4 }]
  expect(assessed(old, checked)).toEqual(old)
})
it("accepts a self-contained narrative without external citations and rejects malformed scores", () => {
  expect(checkAnswer(input, { ...result, evidence: "independent", sourceIds: [] }).value).toBe(9)
  expect(() => checkAnswer(input, { ...result, score: "9/10" })).toThrow("invalid")
})
it("flags a historical panel with no answer verdict without changing the saved scores", () => {
  const scores = articleChecks.map((name) => ({ ...grades[0], name }))
  const job = {
    id: "score",
    target: "story",
    title: "Fees",
    kind: "scores",
    actor: "test",
    state: "done",
    created: 1,
    due: 1,
    attempts: 2,
    scope: "article",
    draftStage: "final",
    scores
  } as const
  expect(assessment(job)).toMatchObject({ complete: false, answerPending: true, missing: [] })
  expect(assessment({ ...job, answer: checkAnswer(input, result) }).complete).toBe(true)
  expect(assessment({ ...job, draftStage: undefined }).complete).toBe(true)
  expect(scores.map((g) => g.value)).toEqual([9, 9, 9, 9, 9, 9])
})
