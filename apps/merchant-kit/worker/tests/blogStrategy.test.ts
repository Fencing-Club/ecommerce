import { expect, it } from "vitest"
import { editorialGuidance, editorialPrompt } from "../../scripts/blogWriterEditorial"
import { ideaPrompts } from "../../scripts/blogWriterPrompts"
import type { Evidence, Idea } from "../../shared/blogWriter"
import { finalists } from "../src/blogWriter/discovery"
import { draftWorkflow } from "../src/blogWriter/editorial"
import { compile } from "../src/blogWriter/generation"
import { assessIdeas, rankIdeas } from "../src/blogWriter/ideaRanking"
import { reviewLinks } from "../src/blogWriter/links"
import { enqueue, initialSpace, type Context } from "../src/blogWriter/storage"
import { resolveStrategy, freezeStrategy } from "../src/blogWriter/strategy"
import { testEnv } from "./fakes"

const source: Evidence = {
  id: "guide",
  title: "A potter's journal",
  kind: "feed",
  source: "library",
  url: "https://example.org/journal",
  version: "v",
  excerpt: "Glazes"
}
const product: Evidence = {
  ...source,
  id: "cup",
  source: "catalog",
  title: "Travel cup",
  kind: "products",
  url: "https://shop.test/cup",
  excerpt: "Has a replaceable seal"
}
const reading: Evidence = {
  ...source,
  id: "care",
  source: "journal",
  title: "Care",
  kind: "articles",
  url: "https://shop.test/care",
  excerpt: "Cleaning the seal"
}
function batch() {
  const { manifest } = initialSpace("shop.test", "UTC")
  const job = enqueue(manifest, "ideas", "sample", "", "author")
  freezeStrategy(job, manifest.settings)
  job.searchDemand = [{ term: "travel cups", volume: 400 }]
  const ideas: Idea[] = ["The life of a potter", "Which travel cup?"].map((title, i) => ({
    id: "post" + i,
    title,
    question: title,
    pins: [source],
    keywords: i ? ["travel cups"] : [],
    status: "proposed",
    brief: "",
    outline: ""
  }))
  const evidence = {
    choices: finalists(ideas, [source]).map((c) => ({ ...c, destinations: [] })),
    groups: [[], [product, reading]],
    products: true,
    reading: true
  }
  const row = {
    id: "P1",
    verdict: "accept",
    sourceId: "R1",
    reason: "A specific story",
    readerValue: "9",
    sourceDepth: "9",
    originality: "10",
    intent: "0",
    productRelevance: "0",
    productId: "",
    productQuote: "",
    productBenefit: "",
    relatedReading: "0",
    readingId: "",
    readingQuote: "",
    readingBenefit: ""
  }
  const comparison = {
    ...row,
    id: "P2",
    readerValue: "8",
    originality: "7",
    reason: "Readers can compare maintenance needs",
    intent: "9",
    productRelevance: "9",
    productId: "S1",
    productQuote: "replaceable seal",
    productBenefit: "See which parts can be replaced",
    relatedReading: "8",
    readingId: "S2",
    readingQuote: "Cleaning the seal",
    readingBenefit: "Learn to remove residue"
  }
  const output = { assessments: [comparison, row] }
  return { job, ideas, evidence, output, comparison, row }
}

it("keeps the additional Langfuse instructions inside the existing message contracts", () => {
  for (const [name, instructions] of Object.entries(editorialGuidance)) {
    const content = editorialPrompt("{{brief}}", instructions)
    expect(
      compile(
        {
          name: "blog-writer/" + name,
          version: 1,
          messages: [{ role: "system", content }],
          schema: {},
          maxTokens: 1000,
          temperature: 0.1
        },
        { brief: "Test" }
      )
    ).toEqual([{ role: "system", content: '"Test"\n\n' + instructions }])
  }
})

it("retains the verified opportunity and keeps only the winning pitch for each primary term", () => {
  const { job, ideas, evidence, output, row } = batch()
  job.searchDemand = [{ term: "travel cups", volume: 400, opportunity: 60 }]
  ideas[0].keywords = ["travel cups"]
  row.intent = "8"
  const { accepted, report } = assessIdeas(job, ideas, evidence, output)
  expect(report.cards.map((c) => c.scores.searchOpportunity)).toEqual([5, 5])
  expect(accepted.map((i) => i.id)).toEqual([report.ranking.winner])
})

it("preserves a zero override and resets named profiles without leaking store preferences", () => {
  const shop = resolveStrategy({
    ideas: { weights: { readerValue: 100, sourceDepth: 0 } },
    writing: { depth: "inDepth" }
  })
  const strategy = resolveStrategy({ ideas: { preset: "editorial" } }, shop)
  expect(strategy.ideas.weights).toMatchObject({
    readerValue: 50,
    sourceDepth: 25,
    searchOpportunity: 0,
    productRelevance: 0,
    relatedReading: 0
  })
  expect(strategy.writing.depth).toBe("inDepth")
  expect(shop.ideas.weights.sourceDepth).toBe(0)
  expect(resolveStrategy().ideas.weights.readerValue).toBe(25)
})

it.each([
  null,
  [],
  { schemaVersion: 2 },
  { dailyLimit: 500 },
  { ideas: { preset: "unknown" } },
  { ideas: { weights: { readerValue: Infinity } } },
  { ideas: { weights: { readerValue: -1 } } },
  { ideas: { weights: { readerValue: 101 } } },
  { ideas: { weights: { sourceDepth: "5" } } },
  { ideas: { weights: { sourceDepth: 0.1 } } },
  { ideas: { weights: { unlisted: 3 } } },
  { ideas: { preset: "editorial", weights: { readerValue: 0, sourceDepth: 0, originality: 0 } } },
  { writing: { productLinks: "always" } },
  { writing: { review: false } }
])("rejects invalid overrides %j", (input) => {
  expect(() => resolveStrategy(input)).toThrow("invalid")
})

it("reranks one assessment across four goals, preserving its verified destinations and original scores", () => {
  const { job, ideas, evidence, output } = batch()
  const { accepted, report } = assessIdeas(job, ideas, evidence, output)
  expect(accepted[0].id).toBe("post1")
  expect(accepted[0].pins).toEqual([source, product, reading])
  expect(accepted[0].linkUses?.[0].benefit).toContain("parts")
  const frozen = structuredClone(report)
  for (const preset of ["editorial", "product", "search", "balanced"]) {
    const ranking = rankIdeas(report.cards, resolveStrategy({ ideas: { preset } }).ideas.weights)
    expect(ranking.winner).toBe(preset === "editorial" ? "post0" : "post1")
    expect(ranking.rows[0].contributions.reduce((sum, r) => sum + r.points, 0)).toBeCloseTo(ranking.rows[0].score)
  }
  expect(report).toEqual(frozen)
  expect(job.recommendation?.id).toBe("post1")
})

it("breaks ties consistently and detects a search-led run with no matching query", () => {
  const { job, ideas, evidence, output } = batch()
  const { report } = assessIdeas(job, ideas, evidence, output)
  const [a, b] = report.cards
  const tied = { ...b, scores: { ...a.scores } }
  expect(rankIdeas([tied, a], report.ranking.weights).winner).toBe(a.id)
  const search = resolveStrategy({ ideas: { preset: "search" } })
  expect(rankIdeas([a], search.ideas.weights)).toMatchObject({ searchGap: true, winner: undefined })
})

it("holds unsupported ideas and refuses to declare a sales winner without a product", () => {
  const { job, ideas, evidence, output, comparison } = batch()
  comparison.intent = "4"
  const { accepted, report } = assessIdeas(job, ideas, evidence, output)
  expect(accepted.map((i) => i.id)).toEqual(["post0"])
  const weights = resolveStrategy({ ideas: { preset: "product" } }).ideas.weights
  expect(rankIdeas(report.cards, weights)).toMatchObject({ productGap: true, winner: undefined })
  report.cards[0].scores.productRelevance = null
  expect(rankIdeas(report.cards, weights)).toMatchObject({ rows: [], missing: ["productRelevance"] })
})

it.each([{ productId: "S2" }, { productQuote: "dishwasher safe" }, { productRelevance: "4" }, { productQuote: "" }])(
  "rejects a bad link without losing a useful pitch %j",
  (invalid) => {
    const { job, ideas, evidence, output, comparison } = batch()
    Object.assign(comparison, invalid)
    const { report, accepted } = assessIdeas(job, ideas, evidence, output)
    expect(accepted).toHaveLength(2)
    expect(report.cards[1]).toMatchObject({
      scores: { productRelevance: 0, relatedReading: 8 },
      rejectedLinks: ["product"]
    })
    expect(accepted.find((i) => i.id === "post1")?.pins).toEqual([source, reading])
  }
)

it.each([{ readerValue: "11" }, { sourceId: "R9" }, { id: "P1" }])(
  "rejects invented claims or identifiers %j",
  (invalid) => {
    const { job, ideas, evidence, output, comparison } = batch()
    Object.assign(comparison, invalid)
    expect(() => assessIdeas(job, ideas, evidence, output)).toThrow(/stale|invalid/u)
  }
)

it("keeps the approved brief separate from optional research and automatic linking", async () => {
  const row = initialSpace("shop.test", "UTC")
  const ctx: Context = {
    row,
    env: { ...(await testEnv([])), FIRECRAWL_API_KEY: "enabled" },
    bucket: {
      async get() {
        throw new Error("Unexpected read")
      },
      async put() {
        throw new Error("Unexpected write")
      },
      async list() {
        throw new Error("Unexpected list")
      },
      async delete() {
        throw new Error("Unexpected delete")
      }
    }
  }
  const job = enqueue(row.manifest, "draft", "post", "A cup", "author")
  row.manifest.settings.autoResearch = true
  row.manifest.settings.dailyLimit = 100
  freezeStrategy(job, row.manifest.settings, { writing: { productLinks: "off", research: "existing" } })
  expect(draftWorkflow(ctx, job, [], false)).not.toContain("research/questions")
  const links = await reviewLinks(
    ctx,
    job,
    {
      title: job.title,
      body: "",
      excerpt: "",
      pins: [],
      tags: "",
      handle: "",
      note: "",
      references: [],
      author: "",
      blog: ""
    },
    [product, reading]
  )
  expect(links.map((l) => l.pin)).toEqual([reading])
})

it("compiles the discovery and assessment contracts without sending weights to the assessor", () => {
  const inputs = [
    { brief: { priorities: resolveStrategy().ideas.weights }, sources: [], coverage: [], count: 5 },
    { locale: "English", ideas: { choices: [], searches: [] }, sources: [] }
  ]
  const messages = ideaPrompts.map((p, i) =>
    compile(
      {
        name: p.name,
        version: 1,
        temperature: p.config.temperature,
        maxTokens: p.config.max_tokens,
        schema: p.config.responseSchema,
        messages: p.prompt.map(({ role, content }) => ({ role: role === "system" ? "system" : "user", content }))
      },
      inputs[i]
    )
  )
  expect(messages[0][1].content).toContain("priorities")
  expect(messages[1][1].content).not.toContain("priorities")
})
