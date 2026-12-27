import { afterEach, expect, it, vi } from "vitest"
import { coreArticleChecks } from "../../shared/blogWriter"
import {
  loadPrompt,
  generate,
  compile,
  observe,
  evaluationScope,
  panelForRun,
  collectFeedback,
  archiveReplay
} from "../src/blogWriter/generation"
import { checkCandidate, writeRevision } from "../src/blogWriter/pipeline"

afterEach(() => vi.unstubAllGlobals())
const keys = { publicKey: "example", secretKey: "example" }
const sources = [
  { id: "recipe", kind: "store", text: "Use 20 g coffee." },
  { id: "blog", kind: "background", text: "Old example" }
] as const
const article = {
  title: "Coffee",
  excerpt: "How to measure",
  bodyHtml: "<p>Use <strong>20 g</strong> coffee.</p>",
  claims: [{ excerpt: "Use 20 g coffee.", sourceIds: ["recipe"] }],
  openQuestions: []
}
const plan = { brief: {}, idea: {}, outline: null, sources: [...sources], articles: [], products: [] }
const config = {
  contract: "merchant-kit.write.1",
  responseSchema: { type: "object", properties: { title: { type: "string" } } },
  temperature: 0.3,
  max_tokens: 200
}
const template = { name: "blog-writer/draft", version: 7, prompt: [{ role: "user", content: "{{brief}}" }], config }
it("pins prompt versions and never expands instructions inside input variables", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(template))
    .mockResolvedValueOnce(
      Response.json({ data: { endpoints: [{ supported_parameters: ["structured_outputs", "response_format"] }] } })
    )
    .mockResolvedValueOnce(
      Response.json({ model: "actual", choices: [{ finish_reason: "stop", message: { content: '{"title":"Test"}' } }] })
    )
    .mockResolvedValueOnce(Response.json({}))
  vi.stubGlobal("fetch", request)
  const prompt = await loadPrompt(keys, "draft", 7)
  expect(request.mock.calls[0][0]).toContain("version=7")
  expect(compile(prompt, { brief: "{{secret}}" })).toEqual([{ role: "user", content: '"{{secret}}"' }])
  expect(() => compile(prompt, {})).toThrow("Missing prompt input")
  expect(() => compile(prompt, { brief: {}, sources: [] })).toThrow("Unused prompt input sources")
  expect(() => compile({ ...prompt, messages: [{ role: "user", content: "{{brief.reader}}" }] }, {})).toThrow(
    "Invalid prompt placeholder"
  )
  const result = await generate("example", "provider/alternate", prompt, { brief: "Test" })
  expect(result.actualModel).toBe("actual")
  expect(result.settings.model).toBe("provider/alternate")
  expect(request.mock.calls[2][1]?.body).not.toContain('"temperature"')
  expect(request.mock.calls[2][1]?.body).toContain('"zdr":true')
  expect(request.mock.calls[2][1]?.body).toContain('"data_collection":"deny"')
  expect(request.mock.calls[2][1]?.body).toContain('"require_parameters":true')
  await observe(keys, "trace", "span", result)
  expect(request.mock.calls[3][1]?.body).toContain("merchant-kit.blog-writer.article")
  expect(request.mock.calls[3][1]?.body).not.toContain("example")
})
it("rejects incomplete output before review", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(template))
      .mockResolvedValueOnce(
        Response.json({
          model: "actual",
          choices: [{ finish_reason: "stop", message: { content: '{"body":"no title"}' } }]
        })
      )
  )
  const p = await loadPrompt(keys, "draft")
  await expect(generate("example", "google/gemini-4-carbon", p, { brief: "Test" })).rejects.toThrow("Malformed result")
})
it("keeps facts and style separate even when no link candidates exist", async () => {
  const run = vi.fn<(name: string, input: Record<string, unknown>) => Promise<Record<string, unknown>>>(
    async (name: string) => (name === "draft" ? article : { findings: [] })
  )
  const result = await writeRevision(plan, run)
  expect(result.checks.claims).toBe(1)
  expect(run.mock.calls.map(([name]) => name)).toEqual(["draft", "review/claims", "review/writing"])
  expect(result.commercial).toEqual([])
  expect(result.reading).toEqual([])
})
it("accepts an initial capital on a quoted clause while preserving the rest of the evidence", () => {
  const candidate = { ...article, bodyHtml: "<p>For this size, use <strong>20 g</strong> coffee.</p>" }
  expect(checkCandidate(candidate, plan.sources).claims).toBe(1)
  for (const text of ["reuse 20 g coffee.", "use 20 G coffee.", "use 25 g coffee.", "use 20 g Coffee."]) {
    expect(() => checkCandidate({ ...candidate, bodyHtml: "<p>Now " + text + "</p>" }, plan.sources)).toThrow(
      "Unresolved claim"
    )
  }
  expect(() => checkCandidate(candidate, [sources[1]])).toThrow("Unresolved claim")
})
it("rejects unsupported claims, injected markup and unknown links", async () => {
  expect(() => checkCandidate(article, [sources[1]])).toThrow("Unresolved claim")
  expect(() => checkCandidate({ ...article, bodyHtml: "<p onclick='bad()'>bad</p>" }, plan.sources)).toThrow(
    "Unexpected markup"
  )
  await expect(
    writeRevision({ ...plan, products: [{ id: "p", title: "Mug", description: "Cup" }] }, async (name) => {
      if (name === "draft") {
        return article
      }
      if (name.startsWith("review/")) {
        return { findings: [] }
      }
      return { recommendations: [{ candidateId: "unknown", anchor: "coffee" }] }
    })
  ).rejects.toThrow("Unresolved link")
})
const score = (name: string) => ({
  source: "EVAL",
  name,
  subject: { traceId: "t", id: "s" },
  value: 3,
  comment: "A concrete reason"
})
it("does not treat a duplicate, absent or unexplained score as complete", async () => {
  const api = vi.fn<typeof fetch>().mockResolvedValueOnce(
    Response.json({
      data: [score("bw-writing"), score("bw-writing"), { ...score("bw-grounding"), comment: "" }],
      meta: {}
    })
  )
  vi.stubGlobal("fetch", api)
  const pending = await archiveReplay(keys, "t", "s", {}, {}, "writing")
  expect(pending.status).toBe("pending")
  expect(pending.missing).toEqual(["bw-reader-value", "bw-grounding"])
  expect(api).toHaveBeenCalledTimes(1)
})
it("keeps all score pages and archives the revision under a stable replay id", async () => {
  const api = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ data: [score("bw-grounding")], meta: { cursor: "next" } }))
    .mockResolvedValueOnce(
      Response.json({
        data: [score("bw-reader-value"), score("bw-writing"), { ...score("human"), source: "ANNOTATION" }],
        meta: {}
      })
    )
    .mockResolvedValueOnce(Response.json({ id: "bw-t-s" }))
  vi.stubGlobal("fetch", api)
  const result = await archiveReplay(keys, "t", "s", { brief: "fictional" }, { revision: 1 }, "writing")
  expect(result.status).toBe("saved")
  expect(result.scores).toHaveLength(4)
  expect(api.mock.calls[1][0]).toContain("cursor=next")
  expect(api.mock.calls[2][1]?.body).toContain("bw-t-s")
})
it("refuses scores from another revision", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ data: [score("bw-writing")], meta: {} }))
  )
  await expect(collectFeedback(keys, "t", "another", "article")).rejects.toThrow("different observation")
})
it("assigns the two extra checks together to a quarter of the random ID space", () => {
  const ids = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0") + "0".repeat(30))
  expect(ids.filter((id) => panelForRun(id) === "full")).toHaveLength(64)
})
it("archives four required grades for core drafts and refuses retries of skipped judges", async () => {
  const api = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ data: [...coreArticleChecks, "bw-structure"].map(score), meta: {} }))
    .mockResolvedValueOnce(Response.json({ id: "bw-t-s" }))
  vi.stubGlobal("fetch", api)
  const archived = await archiveReplay(keys, "t", "s", {}, {}, "article", "core")
  expect(archived.status).toBe("saved")
  expect(archived.grades.map((g) => g.name)).toEqual(coreArticleChecks)
  expect(archived.scores).toHaveLength(5)
  expect(JSON.parse(String(api.mock.calls[1][1]?.body)).metadata).toMatchObject({
    articlePanel: "core",
    expected: coreArticleChecks
  })
  await expect(
    observe(
      keys,
      "t",
      "s",
      {
        name: "blog-writer/manual-revision",
        version: 1,
        start: 1,
        end: 2,
        input: {},
        output: {},
        settings: {}
      },
      { articlePanel: "core", recheck: ["bw-structure"] }
    )
  ).rejects.toThrow("Invalid evaluation request")
  expect(api).toHaveBeenCalledTimes(2)
})
it("requires six checks for the full panel, three for excerpts and none for internal reviews", async () => {
  expect(evaluationScope("blog-writer/draft")).toBe("article")
  expect(evaluationScope("blog-writer/manual-revision")).toBe("article")
  expect(evaluationScope("blog-writer/editing/rewrite-title")).toBe("writing")
  expect(evaluationScope("blog-writer/editing/rewrite-passage")).toBe("writing")
  expect(evaluationScope("blog-writer/review/writing")).toBeUndefined()
  const scores = [
    score("bw-writing"),
    score("bw-reader-value"),
    score("bw-grounding"),
    { ...score("bw-structure"), value: 10 },
    score("bw-writing"),
    { ...score("bw-promise"), source: "ANNOTATION" },
    { ...score("bw-contribution"), value: 4.5 }
  ]
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ data: scores, meta: {} })))
  const result = await collectFeedback(keys, "t", "s", "article")
  expect(result.missing).toEqual(["bw-promise", "bw-contribution"])
  expect(result.grades).toHaveLength(4)
  expect(result.grades.at(-1)).toMatchObject({ value: 10, scale: "1-10" })
  expect(result.scores).toEqual(scores)
})
it("distinguishes historical evaluator versions and rejects invalid ten-point link reviews", async () => {
  expect(evaluationScope("blog-writer/internal-link")).toBe("link")
  const raw = score("bw-link-fit")
  const invalid = [0, 11, 3.5].map((value) => ({ ...raw, value }))
  const api = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({ data: [...invalid, { ...raw, comment: "Wait, output JSON" }, { ...raw, value: 1 }], meta: {} })
    )
    .mockResolvedValueOnce(
      Response.json({
        data: [{ ...score("bw-writing"), value: 0, metadata: { evaluator_version_id: "cmxps85o80bmwad0ksvn1uo0i" } }],
        meta: {}
      })
    )
  vi.stubGlobal("fetch", api)
  const links = await collectFeedback(keys, "t", "s", "link")
  expect(links.grades).toMatchObject([{ name: "bw-link-fit", value: 1, scale: "1-10" }])
  expect(links.scores).toHaveLength(5)
  const previous = await collectFeedback(keys, "t", "s", "writing")
  expect(previous.grades).toMatchObject([{ value: 0, scale: "0-4" }])
})
