import { researchSource, type DocBody, type Evidence, type Finding, type Idea } from "../../../shared/blogWriter"
import { isRecord, isStringList } from "../../../shared/valueGuards"
import { assessed, assignment, checkAnswer, gradingContext, needsAnswer, visibleArticle } from "./answer"
import { eligibleLinks, retainedLinks, passesLinkReview, improvesLinks } from "./autoLinks"
import { plain, str } from "./content"
import { coverageFor } from "./coverage"
import { discover, prepareOpportunities } from "./discovery"
import type { DiscoveryHistory } from "./discoveryHistory"
import { advancePlan, comparePassage, draftWorkflow, editorialInput } from "./editorial"
import { editorialFormat } from "./formats"
import {
  checkInputs,
  checksFor,
  collectFeedback,
  evaluationScope,
  evaluatorStates,
  generate,
  gradingCharges,
  loadPrompt,
  observe,
  OutputLimit,
  RequestRejected
} from "./generation"
import { releaseGradingSlot, reserveGradingSlot } from "./gradingSlots"
import { assessmentEvidence, assessIdeas } from "./ideaRanking"
import { expandEvidence, inspiration, selectLibrary } from "./inspiration"
import {
  gradeSavedLinks,
  gradeSuggestions,
  type linkOptions,
  optionsFor,
  publicOptions,
  reviewLinks,
  suggestLinks
} from "./links"
import type { planningSignals } from "./opportunities"
import { articleTags, checkCandidate, CopiedPassage } from "./pipeline"
import {
  approvedEdits,
  auditCandidates,
  coverageScore,
  editedBody,
  productEdits,
  protectedLinks,
  proposeContext,
  unusedProducts,
  verifyContext,
  type ProductEdit
} from "./productContext"
import { researchCandidates, selectedReferences } from "./research"
import { background, search } from "./sources"
import { articleHead, type Context, enqueue, ensure, put, read, Rejected, revise, uid, type Work } from "./storage"
import { storePlan, storeExamples, findStoreExamples, linkAudit } from "./storeResearch"
import { ideaWeights, leads, linkPreference, writingDirection } from "./strategy"
import { updateInput, updateResult } from "./updateIdeas"

type Run = Parameters<typeof observe>[3]
type Input = Record<string, unknown>
export type Instruction = {
  history?: DiscoveryHistory
  signals?: Awaited<ReturnType<typeof planningSignals>>
  instruction: string
  passage: string
  count: number
}
const defaultModels = {
  writer: "openai/gpt-6.3-astra",
  editor: "openai/gpt-6.3-astra",
  reviewer: "google/gemini-4-carbon"
}
export function aiReady(ctx: Context) {
  const { LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, OPENROUTER_API_KEY } = ctx.env
  return Boolean(LANGFUSE_PUBLIC_KEY && LANGFUSE_SECRET_KEY && OPENROUTER_API_KEY)
}
function credentials(ctx: Context) {
  const { LANGFUSE_PUBLIC_KEY: publicKey, LANGFUSE_SECRET_KEY: secretKey, OPENROUTER_API_KEY: router } = ctx.env
  ensure(publicKey && secretKey && router && ctx.row.manifest.settings.automation, "paused")
  return { keys: { publicKey, secretKey }, router }
}
function formatEvidence(pins: Evidence[]) {
  return pins.map((pin, i) => ({
    id: "R" + (i + 1),
    title: pin.title,
    kind: pin.kind === "feed" ? ("evidence" as const) : ("store" as const),
    ...(pin.kind === "feed"
      ? { publishedOn: new URL(pin.url).hostname, archive: pin.source !== researchSource }
      : { storeType: pin.kind }),
    // The headline identifies the record. Only the excerpt is quotable evidence.
    text: pin.excerpt
  }))
}
function brief(job: Work, doc?: DocBody) {
  const s = job.settings
  const writing = s?.strategy?.writing
  return {
    ...(!writing || job.kind === "ideas" || job.kind === "scores" ? {} : { writing: writingDirection(writing) }),
    asOf: new Date(job.created).toISOString().slice(0, 10),
    voice: s?.voice,
    formatting: s?.style,
    articleType: editorialFormat(doc ?? job.idea),
    locale: s?.language,
    topic: job.idea?.title ?? job.title,
    focus: job.idea?.question || job.question || "",
    reader: job.idea?.reader?.trim() || job.originalReader || null,
    keywords: job.idea?.keywords ?? job.originalKeywords,
    purpose: job.idea?.brief ?? job.purpose ?? ""
  }
}
function articleInput(doc: DocBody) {
  return {
    title: doc.title,
    bodyHtml: doc.body
      .replace(/<img\b[^>]*>/giu, "")
      .replace(/<a\b[^>]*>/giu, "")
      .replaceAll("</a>", ""),
    excerpt: doc.excerpt
  }
}
async function documentFor(ctx: Context, job: Work) {
  ensure(job.revision)
  return (await read<{ doc: DocBody }>(ctx, job.revision)).doc
}
async function approved(ctx: Context, pins: Evidence[]) {
  const validated = await search(
    ctx,
    "",
    true,
    true,
    pins,
    pins.some((p) => p.kind !== "feed") ? await background(ctx) : undefined
  )
  // A result query may reorder rows. Keep R IDs stable across generation, edits and evaluations.
  return pins.map((pin) => {
    const item = validated.find((p) => p.source === pin.source && p.id === pin.id && p.version === pin.version)
    ensure(item, "stale")
    return item
  })
}
async function trackedGeneration(
  ctx: Context,
  job: Work,
  checkpoint: () => Promise<void>,
  router: string,
  model: string,
  prompt: Awaited<ReturnType<typeof loadPrompt>>,
  input: Input
) {
  checkInputs(prompt, input)
  const m = ctx.row.manifest
  const today = new Date().toISOString().slice(0, 10)
  if (m.budget.day !== today) {
    m.budget = { day: today, calls: 0 }
  }
  ensure(m.budget.calls < m.settings.dailyLimit, "budget")
  m.budget.calls++
  job.stage = prompt.name.slice("blog-writer/".length)
  job.charged = Date.now()
  await checkpoint()
  const run = await generate(router, model, prompt, input).catch((error: unknown) => {
    if (error instanceof OutputLimit) {
      job.charged = undefined
      job.cost = (job.cost ?? 0) + error.cost
      throw new Rejected("outputLimit")
    }
    if (error instanceof RequestRejected) {
      job.charged = undefined
    }
    throw error
  })
  const saved = await put(ctx, run)
  job.charged = undefined

  if (isRecord(run.usage) && typeof run.usage.cost === "number" && run.usage.cost >= 0) {
    job.cost = (job.cost ?? 0) + run.usage.cost
  } else {
    job.unpriced = true
  }
  return saved
}
function recordCharges(job: Work, span: string, billing: Awaited<ReturnType<typeof gradingCharges>>, expected: number) {
  const current = job.grading?.[span]
  const usd = billing?.charges.reduce((sum, c) => sum + c.usd, 0) ?? 0
  const complete = !!billing?.complete && billing.charges.length >= expected
  if (current && (current.complete || (!complete && usd <= current.usd))) {
    return false
  }
  const retry = current?.retry ?? !!job.snapshots?.length
  job.grading = { ...job.grading, [span]: { usd, complete, retry } }
  job.cost = Object.values(job.grading).reduce((sum, value) => sum + value.usd, job.answerCost ?? 0)
  job.unpriced =
    !!job.charged ||
    (!!job.answerKey && job.answerCost === undefined) ||
    Object.values(job.grading).some((value) => !value.complete)
  return true
}

/** Reconcile the original and any retry independently. Never submit another generation or score. */
export async function reconcileCharges(ctx: Context, job: Work) {
  job.billingChecks = (job.billingChecks ?? 0) + 1
  if (!job.trace || !aiReady(ctx)) {
    return
  }
  const { keys } = credentials(ctx)
  const snapshots = job.snapshots ?? []
  for (const [index, key] of [...snapshots, job.result].entries()) {
    if (!key) {
      continue
    }
    const result = await read<{ span: string; expected: string[] }>(ctx, key)
    const entry = job.grading?.[result.span]
    if (!entry || entry.complete) {
      continue
    }
    const billing = await gradingCharges(keys, job.trace, result.span).catch(() => undefined)
    if (billing && recordCharges(job, result.span, billing, result.expected.length)) {
      const saved = await put(ctx, { ...result, billing })
      if (index < snapshots.length) {
        snapshots[index] = saved.key
      } else {
        job.result = saved.key
      }
    }
  }
}

function insertedProducts(ctx: Context, job: Work) {
  const revision = ctx.row.manifest.articles
    .find((a) => a.id === job.target)
    ?.history.find((h) => h.id === job.revision)
  return (
    revision?.review?.flatMap((f) => (f.target?.kind === "products" && f.decision === "inserted" ? [f.target] : [])) ??
    []
  )
}

export async function feedback(ctx: Context, job: Work, checkpoint: () => Promise<void>) {
  ensure(job.trace && job.span)
  const off = ctx.env.BLOG_EVALUATIONS !== "on"
  if (off && (job.observed || job.deliveredSpan || job.snapshots?.length || job.charged || job.gradingSlot)) {
    // Do not resubmit, forget an earlier charge, or treat an interrupted link check as approval.
    await releaseGradingSlot(ctx.bucket, job)
    job.evaluationSkipped = true
    job.unpriced = true
    return true
  }
  if (off) {
    job.evaluationSkipped = true
    job.cost = 0
    return true
  }
  const { keys, router } = credentials(ctx)
  if (!job.observed) {
    let run: Run
    if (job.input) {
      run = await read<Run>(ctx, job.input)
    } else {
      const doc = await documentFor(ctx, job)
      const pins = await approved(ctx, doc.pins)
      const linked = job.parent ? insertedProducts(ctx, job).filter((p) => !pins.some((pin) => pin.id === p.id)) : []
      if (!job.parent) {
        await gradeSavedLinks(ctx, job, { brief: brief(job, doc), article: articleInput(doc) }, doc, pins)
      }
      run = {
        name: "blog-writer/manual-revision",
        version: 1,
        start: job.created,
        end: job.created + 1,
        settings: {},
        input: {
          brief: brief(job, doc),
          sources: formatEvidence([...(await expandEvidence(ctx, job, pins)), ...linked])
        },
        output: articleInput(doc)
      }
      job.input = (await put(ctx, run)).key
    }
    if (job.snapshots?.length) {
      const start = Date.now()
      ensure(job.scope)
      const names = {
        article: "blog-writer/manual-revision",
        link: "blog-writer/internal-link",
        writing: "blog-writer/editing/regrade"
      } as const
      run = {
        name: names[job.scope],
        version: 1,
        start,
        end: start + 1,
        settings: { regrade: true },
        input: run.input,
        output: run.output
      }
    }
    job.scope = evaluationScope(run.name)
    ensure(job.scope)
    if (job.deliveredSpan !== job.span) {
      if (!(await reserveGradingSlot(ctx.bucket, job))) {
        return false
      }
      const submission =
        job.scope === "article" ? { ...run, input: gradingContext(run.input), output: visibleArticle(run.output) } : run
      await observe(keys, job.trace, job.span, submission, {
        articlePanel: job.articlePanel,
        recheck: job.recheck,
        strategy: job.settings?.strategy
      })
      job.deliveredSpan = job.span
    }
    if (needsAnswer(job) && !job.snapshots?.length) {
      const input = assignment(run.input, run.output)
      ensure(input)
      const step = "review/answer"
      if (!job.answerKey) {
        const prompt = await loadPrompt(keys, step, job.prompts?.[step])
        job.prompts = { [step]: prompt.version }
        const model = job.settings?.reviewer ?? ctx.env.BLOG_MODELS?.reviewer ?? defaultModels.reviewer
        const result = await trackedGeneration(ctx, job, checkpoint, router, model, prompt, input)
        job.answerKey = result.key
        job.answerSpan = uid().slice(0, 16)
      }
      ensure(job.answerSpan)
      const review = await read<Run>(ctx, job.answerKey)
      if (isRecord(review.usage) && typeof review.usage.cost === "number" && review.usage.cost >= 0) {
        job.answerCost = review.usage.cost
      }
      job.answer = checkAnswer(review.input, review.output)
      await observe(keys, job.trace, job.answerSpan, review)
    }
    job.observed = true
    job.stage = "scoring"
    job.due = Date.now() + 20000
    return false
  }
  ensure(job.scope)
  const expected = checksFor(job.scope, job.articlePanel)
  const [response, billing] = await Promise.all([
    collectFeedback(keys, job.trace, job.span, job.scope, job.recheck ?? expected),
    gradingCharges(keys, job.trace, job.span).catch(() => undefined)
  ])
  // A retry can fix one judge while another returns a malformed duplicate.
  // Keep each first valid score, and preserve both raw observations for replay.
  const grades = expected.flatMap(
    (name) => job.scores?.find((g) => g.name === name) ?? response.grades.find((g) => g.name === name) ?? []
  )
  const missing = expected.filter((name) => !grades.some((g) => g.name === name))
  // A paused judge may produce neither an observation nor a score. Let the other
  // judges finish, then wait for an owner retry and positive confirmation of recovery.
  const states =
    missing.length && (job.pausedJudges?.length || job.attempts % 3 === 0)
      ? await evaluatorStates(keys).catch(() => undefined)
      : undefined
  const interrupted = missing.filter((name) => job.pausedJudges?.includes(name) || states?.get(name) === "paused")
  const paused = interrupted.filter((name) => states?.get(name) !== "active")
  job.pausedJudges = interrupted.length ? interrupted : undefined
  const terminal =
    missing.length > 0 &&
    missing.every(
      (name) =>
        interrupted.includes(name) ||
        billing?.timedOut.includes(name) ||
        response.scores.some((s) => s.name === name && s.source === "EVAL")
    )
  if (billing || !missing.length || job.attempts >= 15 || terminal) {
    recordCharges(job, job.span, billing, response.expected.length)
  }
  if (!missing.length || terminal) {
    await releaseGradingSlot(ctx.bucket, job)
  }
  job.result = (await put(ctx, { ...response, span: job.span, billing, unresolved: missing, paused })).key
  // A lost answer request can still have been billed. Collect the panel for replay
  // but never publish uncapped grades or send another paid request in this state.
  if (needsAnswer(job) && !job.answer) {
    ensure(job.charged && !terminal && missing.length && job.attempts < 15, job.charged ? "uncertain" : "incomplete")
    job.due = Date.now() + 30000
    return false
  }
  // Keep raw annotations and duplicates for replay. Display one explained, valid grade per check.
  job.scores = assessed(grades, job.answer)
  if (!missing.length) {
    return true
  }
  ensure(!terminal || !paused.length, "incomplete")
  // Terminal timeouts and malformed replies cannot improve by polling. Regrade the frozen
  // text once, retaining the original observation and every raw score for replay.
  if (terminal && !job.snapshots?.length) {
    job.snapshots = [job.result]
    job.recheck = missing
    job.pausedJudges = undefined
    job.result = undefined
    job.span = uid().slice(0, 16)
    job.observed = false
    // The replacement span has its own polling window. Snapshots bound paid retries to one.
    job.attempts = 0
    job.due = Date.now()
    return false
  }
  ensure(!terminal && job.attempts < 15, "incomplete")
  // Graders finish independently. A partial result usually means the last judge
  // is still running. Poll the same span without resubmitting the writing.
  job.due = Date.now() + (job.attempts <= 6 ? 12000 : Math.min(300000, 12000 * 2 ** (job.attempts - 6)))
  return false
}
function steps(job: Work, pins: ReturnType<typeof linkOptions>, compare: boolean) {
  switch (job.kind) {
    case "ideas":
      return job.title ? ["topic-ideas"] : ["planning/discover", "planning/candidates", "planning/assess"]
    case "outline":
      return ["outline"]
    case "title":
      return ["editing/rewrite-title"]
    case "passage":
      return ["editing/rewrite-passage"]
    case "review":
      // Start independent link graders while the claims and prose reviews are running.
      return [
        ...(pins.some((p) => p.kind === "products") ? ["recommendations/commercial-crosslinks"] : []),
        ...(pins.some((p) => p.kind === "articles" || p.kind === "pages") ? ["recommendations/further-reading"] : []),
        "review/claims",
        "review/writing",
        ...(compare ? ["review/comparison"] : []),
        ...(pins.length ? ["review/links"] : [])
      ]
    default:
      return ["draft"]
  }
}
function inputFor(
  step: string,
  job: Work,
  pins: Evidence[],
  instruction: Instruction,
  coverage: Awaited<ReturnType<typeof coverageFor>>["nearby"],
  options: ReturnType<typeof linkOptions>,
  doc?: DocBody
): Input {
  const sources = formatEvidence(pins)
  const common = {
    brief: {
      ...brief(job, doc),
      ...(job.library?.length
        ? {
            library: job.library.map((ref) => ({
              sourceId: "R" + (pins.findIndex((p) => p.url === ref.url) + 1),
              strength: ref.strength,
              addition: ref.addition
            }))
          }
        : {}),
      ...(coverage.length && step !== "topic-ideas" ? { coverage } : {})
    },
    sources
  }
  const idea = { title: job.title, question: job.idea?.question, angle: job.idea?.brief }
  if (step === "topic-ideas") {
    return { ...common, coverage, count: instruction.count }
  }
  if (step === "draft" || step === "outline") {
    const research = job.research?.references.map((ref) => {
      const index = pins.findIndex((pin) => pin.url === ref.url)
      ensure(index >= 0, "stale")
      return { sourceId: "R" + (index + 1), publisher: new URL(ref.url).hostname, use: ref.use }
    })
    const plan = {
      ...common,
      brief: { ...common.brief, allowedBodyTags: articleTags, research: research?.length ? research : undefined },
      idea
    }
    if (step === "outline") {
      return plan
    }
    return {
      ...plan,
      outline: doc ? { instruction: instruction.instruction, original: articleInput(doc) } : job.idea?.outline || null
    }
  }
  ensure(doc)
  const article = articleInput(doc)
  if (step.endsWith("rewrite-title")) {
    return { brief: brief(job, doc), current_title: doc.title, instruction: instruction.instruction }
  }
  if (step.endsWith("rewrite-passage")) {
    return {
      ...common,
      passage: instruction.passage,
      context: plain(doc.body).slice(0, 6000),
      instruction: instruction.instruction
    }
  }
  if (step.startsWith("recommendations/")) {
    return {
      brief: common.brief,
      article,
      candidates: publicOptions(options),
      limit: step.endsWith("commercial-crosslinks") ? options.length : 2
    }
  }
  if (step === "review/comparison") {
    return { ...gradingContext(common), article }
  }
  return { ...common, article }
}
function findings(step: string, output: Input, pins: Evidence[], doc: DocBody): Finding[] {
  const text = plain(doc.body)
  const visible = [doc.title, text, doc.excerpt].join(" ")
  const sources = formatEvidence(pins)
  ensure(Array.isArray(output.findings) && output.findings.length <= 30)
  return output.findings.map((item: unknown) => {
    ensure(isRecord(item) && isStringList(item.sourceIds))
    const excerpt = str(item.excerpt, 1000)
    ensure(
      visible.includes(excerpt.replace(/\s+/gu, " ").trim()) &&
        item.sourceIds.every((id) => sources.some((s) => id === s.id)),
      "anchor"
    )
    return {
      type: step.endsWith("claims") ? "claim" : "style",
      excerpt,
      issue: str(item.issue, 1500),
      action: str(item.action, 1500),
      sources: item.sourceIds.map((id) => pins[sources.findIndex((s) => s.id === id)].title)
    }
  })
}
function proposals(
  output: Input,
  pins: Evidence[],
  count: number,
  searches: { term: string; related?: string[] }[] = []
) {
  ensure(Array.isArray(output.ideas) && output.ideas.length <= count)
  return output.ideas.map((item: unknown): Idea => {
    ensure(isRecord(item) && isStringList(item.sourceIds))
    const ids = new Set(item.sourceIds)
    const selected = pins.filter((_, i) => ids.delete("R" + (i + 1)))
    ensure(!ids.size)
    const match = searches.find((s) => s.term === item.searchTerm)
    return {
      keywords: match ? [match.term, ...(match.related ?? [])] : [],
      title: str(item.title, 250, true),
      question: str(item.question, 500, true),
      reader: str(item.reader ?? "", 250).trim(),
      brief: str(item.angle, 1200) + "\n" + str(item.readerBenefit, 600),
      overlap: str(item.overlap, 500),
      status: "proposed",
      id: uid(),
      outline: "",
      pins: selected
    }
  })
}
function validateWriting(output: Input, pins: Evidence[], matches: Awaited<ReturnType<typeof inspiration>>) {
  if (typeof output.bodyHtml === "string" && !output.bodyHtml.trim()) {
    throw new Rejected("researchGap")
  }
  return checkCandidate(output, [...formatEvidence(pins), ...matches.map((m) => m.material)]).words
}
export async function processModel(ctx: Context, job: Work, checkpoint: () => Promise<void>) {
  const { router, keys } = credentials(ctx)
  const m = ctx.row.manifest
  const doc = job.revision ? await documentFor(ctx, job) : undefined
  if (doc) {
    articleHead(m, job.target, job.revision)
  }
  if (job.idea && (job.kind === "draft" || job.kind === "outline")) {
    const current = m.ideas.find((i) => i.id === job.target)
    ensure(current && JSON.stringify(current) === JSON.stringify(job.idea), "changed")
  }
  let audit: Finding[] = []
  let changes: ProductEdit[] = []
  let revisedBody: string | undefined
  if (job.kind === "review" && job.workflow?.[job.snapshots?.length ?? 0] === "review/links") {
    const prior = articleHead(m, job.target, job.revision).history[0].review ?? []
    const placements = job.parent ? eligibleLinks(m.jobs, job, prior) : prior
    if (!placements) {
      job.due = Date.now() + 15000
      return false
    }
    audit = placements
    if (job.productEditsKey && doc) {
      const proposed = await read<ProductEdit[]>(ctx, job.productEditsKey)
      const passed = eligibleLinks(
        m.jobs,
        job,
        proposed.map((e) => e.finding)
      )
      changes = proposed.filter((e) => passed?.includes(e.finding))
      revisedBody = changes.length ? editedBody(doc.body, changes) : undefined
      if (!revisedBody) {
        job.productEditsKey = undefined
        return true
      }
      audit = [...protectedLinks(job, placements), ...changes.map((e) => e.finding)]
    }
  }
  const selected = job.kind === "draft" ? await selectedReferences(ctx, job) : []
  const library = job.libraryKey ? await read<Evidence[]>(ctx, job.libraryKey) : []
  const examples = job.kind === "draft" ? await storePlan(ctx, job) : []
  const pins = await approved(ctx, [
    ...(doc?.pins ?? job.idea?.pins ?? []),
    ...library,
    ...selected,
    ...examples.map((v) => v.pin)
  ])
  const index = job.snapshots?.length ?? 0
  // Give the first assessment time to inform revision without stalling on a missing evaluator.
  if (
    ctx.env.BLOG_EVALUATIONS === "on" &&
    ctx.env.BLOG_JOBS?.sendBatch &&
    job.kind === "draft" &&
    job.workflow?.[index] === "planning/reader" &&
    !job.intermediate
  ) {
    const first = m.jobs.find((j) => j.parent === job.id && j.draftStage === "first")
    if (
      first &&
      ["waiting", "working", "queued"].includes(first.state) &&
      !first.scores?.some((s) => s.name === "bw-reader-value") &&
      Date.now() - first.created < 32000
    ) {
      job.due = Math.min(first.created + 32000, Math.max(first.due, Date.now() + 2000))
      return false
    }
  }
  const links =
    doc &&
    job.kind === "review" &&
    (!job.workflow ||
      job.workflow[index]?.startsWith("recommendations/") ||
      job.workflow[index] === "review/links" ||
      job.workflow[index] === verifyContext)
      ? await reviewLinks(ctx, job, doc, pins)
      : []
  const discovery = job.kind === "ideas" && !job.title
  const compare = !job.update && !discovery && ["ideas", "draft"].includes(job.kind) && index === 0 && pins.length < 8
  const shortlist = compare ? await inspiration(ctx, job, pins, true) : []
  if (!job.workflow) {
    const sequence =
      job.kind === "draft"
        ? draftWorkflow(ctx, job, pins, !!shortlist.length)
        : steps(
            job,
            links,
            pins.some((p) => p.kind === "feed" && p.source !== researchSource)
          )
    job.workflow = shortlist.length ? ["planning/library", ...sequence] : sequence
  }
  const chain = job.workflow
  const step = chain[index]
  ensure(step)
  const options = optionsFor(step, links)
  const writingRole = doc ? "editor" : "writer"
  const reviewStep =
    job.kind === "review" ||
    step.startsWith("review/") ||
    ["planning/assess", "planning/pitch", "planning/review", "planning/reader"].includes(step)
  const role = reviewStep && step !== proposeContext ? "reviewer" : writingRole
  const model = job.settings?.[role] ?? ctx.env.BLOG_MODELS?.[role] ?? defaultModels[role]
  job.model ??= job.settings?.[writingRole] ?? ctx.env.BLOG_MODELS?.[writingRole] ?? defaultModels[writingRole]
  if (job.kind !== "draft") {
    job.model = model
  }
  job.trace ??= uid()
  const instruction: Instruction = job.input
    ? await read<Instruction>(ctx, job.input)
    : { count: 1, instruction: "", passage: "" }
  const { signals, history } = instruction
  let scout: Awaited<ReturnType<typeof discover>> | undefined
  if (step === "planning/discover") {
    const weights = ideaWeights(job)
    if (
      (!signals?.searches.length && leads(weights, "searchOpportunity")) ||
      (!signals?.products.length && leads(weights, "productRelevance"))
    ) {
      job.reason = "noSuggestions"
      return true
    }
    try {
      scout = await discover(ctx, job, signals?.searches, history)
    } catch (error) {
      if (error instanceof Rejected && error.message === "noSuggestions" && !job.intermediate) {
        job.reason = "noSuggestions"
        return true
      }
      throw error
    }
  }
  const coverage =
    (!job.update && ["ideas", "outline"].includes(job.kind)) ||
    (job.kind === "draft" &&
      ["planning/library", "planning/angles", "planning/pitch", "outline", "draft", "polish"].includes(step))
      ? await coverageFor(ctx, job, history)
      : undefined
  const candidates =
    step === "research/select" ? (await researchCandidates(ctx, job)).slice(job.additionalFrom ?? 0) : []
  const context = step === "planning/library" ? pins : await expandEvidence(ctx, job, pins)
  const planStep = job.kind === "draft" || step === "planning/library" ? "draft" : step
  const plan = inputFor(
    discovery ? "topic-ideas" : planStep,
    job,
    context,
    instruction,
    coverage?.nearby ?? [],
    options,
    doc
  )
  if (isRecord(plan.brief)) {
    if (
      (job.kind === "draft" && ["planning/angles", "planning/pitch", "planning/synthesis"].includes(step)) ||
      (job.kind === "outline" && step === "outline")
    ) {
      const candidates = await findStoreExamples(ctx, job, pins)
      if (candidates.length) {
        plan.brief.storeCandidates = storeExamples(candidates)
        plan.brief.exampleLimit = Math.min(3, 8 - pins.length)
      }
    }
    if (job.idea?.linkUses?.length) {
      plan.brief.linkOpportunities = job.idea.linkUses.flatMap((link) => {
        const i = pins.findIndex((p) => p.id === link.id && p.source === link.source)
        return i >= 0 && linkPreference(job, pins[i].kind) !== "off"
          ? [{ sourceId: "R" + (i + 1), benefit: link.benefit }]
          : []
      })
    }
    if (examples.length) {
      plan.brief.storeUses = examples.map(({ pin, need, benefit, quote }) => ({
        sourceId: "R" + (pins.findIndex((p) => p.source === pin.source && p.id === pin.id) + 1),
        need,
        benefit,
        quote
      }))
    }
    if (job.kind === "review" && job.parent && step.startsWith("recommendations/") && step !== proposeContext) {
      const original = m.jobs.find((j) => j.kind === "draft" && j.id === job.parent && j.article === job.target)
      const planned = original ? await storePlan(ctx, original) : []
      plan.brief.plannedDestinations = planned.flatMap(({ pin, need, benefit }) => {
        const match = options.find(
          (o) => o.pin.source === pin.source && o.pin.id === pin.id && o.pin.version === pin.version
        )
        return match ? [{ candidateId: match.id, need, benefit }] : []
      })
    }
  }
  let input: Input = plan
  const screen = async (output: Input) => {
    ensure(coverage)
    const ideas = proposals(output, pins, instruction.count, signals?.searches)
    const focused = discovery && leads(ideaWeights(job), "searchOpportunity")
    return coverage.screen(
      discovery
        ? ideas.filter((i) => i.pins.length > 0 && i.pins.length <= 3 && (!focused || i.keywords?.length))
        : ideas
    )
  }
  let screened: Awaited<ReturnType<typeof screen>> | undefined
  let evidence: Awaited<ReturnType<typeof assessmentEvidence>> | undefined
  if (job.update) {
    input = await updateInput(ctx, job.update, brief(job))
  } else if ((step === proposeContext || step === verifyContext) && doc) {
    const head = articleHead(m, job.target, job.revision).history[0]
    const kept = protectedLinks(job, head.review ?? [])
    const { choices, feedback } = auditCandidates(links, kept, job.scores)
    const article = articleInput(doc)
    if (step === proposeContext) {
      input = {
        brief: brief(job, doc),
        article,
        candidates: publicOptions(choices),
        protectedLinks: kept.map((f) => ({ anchor: f.excerpt, heading: f.linkHeading })),
        feedback
      }
    } else {
      const previous = job.snapshots?.at(-1)
      ensure(previous)
      changes = productEdits(doc, choices, kept, (await read<Run>(ctx, previous)).output)
      if (!changes.length) {
        return true
      }
      input = {
        article,
        edits: changes.map(({ candidateId, heading, before, after, evidence, finding }) => ({
          candidateId,
          heading,
          before,
          after,
          evidence,
          anchor: finding.excerpt
        })),
        candidates: publicOptions(choices.filter((o) => changes.some((e) => e.candidateId === o.id)))
      }
    }
  } else if (step === "review/links" && doc) {
    const reviewed: string[] = []
    const placements = audit.flatMap((finding) => {
      if (
        job.parent &&
        chain[index - 1] === "review/links" &&
        (!finding.evaluation || !job.reviewedLinks?.includes(finding.evaluation))
      ) {
        return []
      }
      const link = links.find((l) => l.pin.url === finding.target?.url)
      if (!link) {
        return []
      }
      if (finding.evaluation) {
        reviewed.push(finding.evaluation)
      }
      return [
        { candidateId: link.id, anchor: finding.excerpt, context: finding.linkContext, heading: finding.linkHeading }
      ]
    })
    if (!job.intermediate && !revisedBody) {
      job.reviewedLinks = reviewed
    }
    input = {
      brief: brief(job, doc),
      article: articleInput(revisedBody ? { ...doc, body: revisedBody } : doc),
      candidates: publicOptions(links),
      placements
    }
  } else if (scout) {
    input = { articles: signals ? { archive: scout.articles, ...signals } : scout.articles, coverage: plan.coverage }
  } else if (step === "planning/candidates") {
    const comparisons = signals?.searches
      .map(({ term }) => {
        const urls = job.searchDemand?.find((d) => d.term === term)?.referenceUrls ?? []
        const sources = pins.flatMap((p, i) =>
          p.kind === "feed" && urls.includes(p.url.replace(/\/$/u, "")) ? ["R" + (i + 1)] : []
        )
        return { term, sources }
      })
      .filter((c) => c.sources.length)
    input = { ...plan, brief: { ...brief(job), ...signals, priorities: ideaWeights(job), comparisons } }
  } else if (step === "planning/assess") {
    const prior = job.snapshots?.at(-1)
    ensure(prior, "stale")
    screened = await screen((await read<Run>(ctx, prior)).output)
    if (!screened.accepted.length) {
      job.reason = screened.decisions.length ? "allCovered" : "noSuggestions"
      job.result = (await put(ctx, { decisions: screened.decisions, compared: screened.compared })).key
      return true
    }
    evidence = await assessmentEvidence(ctx, job, screened.accepted, pins)
    input = {
      locale: job.settings?.language ?? "English",
      ideas: { choices: evidence.choices, searches: signals?.searches ?? [] },
      sources: plan.sources
    }
  } else if (step === "planning/library") {
    ensure(shortlist.length, "stale")
    input = {
      brief: plan.brief,
      articles: shortlist.map((item) => ({ id: item.material.id, title: item.title, passages: item.excerpts }))
    }
    job.inspiration = shortlist.map(({ title, url }) => ({ title, url }))
    job.sources = [...new Set([...(job.sources ?? []), ...shortlist.map((m) => m.source)])]
  } else if (job.kind === "draft") {
    input = await editorialInput(ctx, job, step, plan, candidates)
  }
  const matches = job.kind === "outline" ? await inspiration(ctx, job, pins) : []
  if (matches.length) {
    input.sources = [...formatEvidence(context), ...matches.map((m) => m.material)]
    job.inspiration = matches.map(({ title, url }) => ({ title, url }))
    job.sources = [...new Set([...(job.sources ?? []), ...matches.map((m) => m.source)])]
  }
  const rejected = job.originality?.find((attempt) => attempt.step === step)
  if (rejected && isRecord(input.brief)) {
    input.brief.originality = {
      sourceId: rejected.sourceId,
      instruction:
        "An earlier attempt repeated a passage from this source. Rebuild the explanation from facts in your own structure. Preserve the meaning and attribution. Omit incidental details if they cannot be expressed independently. Do not mention the review."
    }
  }
  ensure(JSON.stringify(input).length < 65000, "capacity")
  if (!job.intermediate) {
    const prompt = await loadPrompt(keys, step, job.prompts?.[step])
    if (step === proposeContext || step === verifyContext) {
      job.prompts = { ...job.prompts, [step]: prompt.version }
    }
    if (!index) {
      const versions: Record<string, number> = { ...job.prompts, [step]: prompt.version }
      for (const name of new Set(chain.slice(1))) {
        versions[name] ??= (await loadPrompt(keys, name)).version
      }
      if (job.kind === "draft" && ctx.env.BLOG_EVALUATIONS === "on") {
        versions["review/answer"] ??= (await loadPrompt(keys, "review/answer")).version
      }
      job.prompts = versions
    }
    const saved = await trackedGeneration(ctx, job, checkpoint, router, model, prompt, input)
    job.intermediate = { key: saved.key, span: uid().slice(0, 16) }
  }
  const saved = job.intermediate
  const { span } = saved
  const run = await read<Run>(ctx, saved.key)
  const writing = step === "draft" || step === "polish" || ["passage", "title"].includes(job.kind)
  if (writing) {
    const score =
      m.jobs.find((j) => j.parent === job.id && j.input === saved.key) ??
      enqueue(m, "scores", job.target, job.title, job.actor)
    score.scope = evaluationScope(run.name)
    score.settings = job.settings
    score.articlePanel = job.articlePanel
    score.parent = job.id
    score.revision = job.revision
    score.article = doc ? job.target : undefined
    score.input = saved.key
    score.trace = job.trace
    score.span = span
    score.sources = job.sources ?? pins.map((p) => p.source)
    if (job.kind === "draft") {
      score.prompts = job.prompts && { "review/answer": job.prompts["review/answer"] }
      score.draftStage = step === "draft" ? "first" : "final"
    }
    if (step === "draft" || step === "polish") {
      try {
        const words = validateWriting(run.output, context, matches)
        if (job.editorial) {
          if (step === "draft") {
            job.editorial.firstWords = words
          } else {
            job.editorial.finalWords = words
          }
        }
      } catch (error) {
        if (!(error instanceof CopiedPassage)) {
          throw error
        }
        // Retain the frozen output on its own grading job, outside the accepted
        // snapshot sequence. A second overlap is terminal for this revision.
        score.rejectedCopy = true
        score.draftStage = undefined
        job.originality = [...(job.originality ?? []), { step, sourceId: error.sourceId, evaluation: score.id }]
        job.intermediate = undefined
        if (rejected) {
          job.result = saved.key
          throw new Rejected("copied")
        }
        job.due = Date.now()
        return false
      }
    }
    if (job.kind !== "draft" || step === "polish") {
      job.result = saved.key
    }
  } else if (ctx.env.BLOG_EVALUATIONS === "on") {
    await observe(keys, job.trace, span, run, { strategy: job.settings?.strategy })
  }
  const output = run.output
  if (
    scout ||
    step === "planning/candidates" ||
    step === "planning/library" ||
    (job.kind === "draft" && step !== "polish")
  ) {
    if (scout) {
      ensure(JSON.stringify(run.input.articles) === JSON.stringify(input.articles), "stale")
      await scout.select(output.choices)
      await prepareOpportunities(ctx, job, signals?.searches ?? [], checkpoint, history)
    } else if (step === "planning/candidates") {
      const ideas = proposals(output, pins, instruction.count, signals?.searches)
      if (!ideas.some((i) => i.pins.length && i.pins.length <= 3)) {
        job.reason = "noSuggestions"
        job.intermediate = undefined
        job.snapshots = [...(job.snapshots ?? []), saved.key]
        return true
      }
    } else if (step === "planning/library") {
      const original = run.input.articles
      ensure(JSON.stringify(original) === JSON.stringify(input.articles), "stale")
      // Leave room for both research questions and at least one useful store example.
      const researchSlots = chain.includes("research/questions") ? 2 : 0
      const storeSlots =
        job.kind === "draft" &&
        m.sources.some((s) => job.storeSources?.includes(s.id) && linkPreference(job, s.kind) !== "off")
          ? 2
          : 0
      const reserve = Math.min(researchSlots + storeSlots, 8 - pins.length)
      await selectLibrary(ctx, job, shortlist, output.selections, 8 - pins.length - reserve)
      if (!job.library?.length && !pins.some((p) => p.kind === "feed" && p.source !== researchSource)) {
        job.workflow = chain.filter((name) => name !== "review/comparison")
      }
    } else if (step !== "draft") {
      await advancePlan(ctx, job, step, output, pins, candidates, checkpoint)
    }
    job.intermediate = undefined
    job.snapshots = [...(job.snapshots ?? []), saved.key]
    job.due = Date.now()
    return false
  }
  if (job.kind !== "ideas") {
    job.intermediate = undefined
  }
  if (job.update) {
    const idea = updateResult(m, job.update, run.input, output)
    job.result = saved.key
    if (idea) {
      idea.writing = job.settings?.strategy?.writing
      m.ideas.unshift(idea)
      job.suggestions = [idea.id]
    } else {
      job.reason = "noSuggestions"
    }
  } else if (job.kind === "ideas") {
    ensure(coverage)
    const batch = screened ?? (await screen(output))
    const { decisions, compared } = batch
    if (evidence) {
      ensure(JSON.stringify(run.input.ideas) === JSON.stringify(input.ideas), "stale")
    }
    const assessment = evidence && assessIdeas(job, batch.accepted, evidence, output)
    const accepted =
      assessment && leads(ideaWeights(job), "searchOpportunity")
        ? assessment.accepted.filter((i) => i.id === assessment.report.ranking.winner)
        : (assessment?.accepted ?? batch.accepted)
    job.result = (await put(ctx, { decisions, compared, assessment: assessment?.report })).key
    job.intermediate = undefined
    if (!decisions.length || (assessment && !accepted.length)) {
      job.reason = "noSuggestions"
    } else if (batch.accepted.length < decisions.length) {
      job.reason = accepted.length ? "someCovered" : "allCovered"
    }
    job.suggestions = accepted.map((i) => i.id)
    for (const idea of accepted.reverse()) {
      m.ideas.unshift({
        ...idea,
        writing: job.settings?.strategy?.writing,
        reader: job.idea?.reader?.trim() || idea.reader,
        origin: idea.keywords?.length ? "search" : "library",
        format: job.idea?.format,
        customFormat: job.idea?.customFormat
      })
    }
  } else if (job.kind === "outline") {
    const idea = m.ideas.find((i) => i.id === job.target)
    ensure(idea && Array.isArray(output.sections))
    idea.outline = output.sections
      .map((v: unknown) => {
        ensure(isRecord(v))
        return str(v.heading) + "\n" + str(v.purpose, 800)
      })
      .join("\n\n")
      .slice(0, 4000)
  } else if (step === proposeContext && doc) {
    if (Array.isArray(output.edits) && output.edits.length) {
      chain.push(verifyContext)
    }
  } else if (step === verifyContext && doc) {
    const approved = approvedEdits(changes, output.decisions)
    const body = approved.length ? editedBody(doc.body, approved) : undefined
    if (body) {
      await gradeSuggestions(
        ctx,
        job,
        { brief: brief(job, doc), article: articleInput({ ...doc, body }) },
        options,
        approved.map((e) => e.finding),
        true
      )
      job.productEditsKey = (await put(ctx, approved)).key
      chain.push("review/links")
    }
  } else if (step === "review/links" && revisedBody) {
    const scores = linkAudit(output, true)
    const reviewed = audit.flatMap((f) => (f.evaluation ? [f.evaluation] : []))
    const kept = retainedLinks(reviewed, run.input.placements, output.removals)
    if (
      kept.length === reviewed.length &&
      reviewed.length === (job.reviewedLinks?.length ?? 0) + changes.length &&
      improvesLinks(job.scores, scores)
    ) {
      job.productEditsKey = (await put(ctx, changes)).key
      job.reviewedLinks = kept
      job.scores = scores
      job.result = saved.key
    } else {
      job.productEditsKey = undefined
    }
  } else if (step === "review/links") {
    job.scores = linkAudit(output, Array.isArray(run.input.placements) && run.input.placements.length > 0)
    job.result = saved.key
    if (job.parent && job.reviewedLinks?.length) {
      const kept = retainedLinks(job.reviewedLinks, run.input.placements, output.removals)
      if (kept.length < job.reviewedLinks.length) {
        if (kept.length && chain[index - 1] !== "review/links") {
          job.reviewedLinks = kept
          chain.push("review/links")
        } else {
          job.reviewedLinks = []
        }
      }
    }
    if (
      job.parent &&
      doc &&
      index + 1 === chain.length &&
      !chain.includes(proposeContext) &&
      (coverageScore(job.scores) ?? 10) < 8 &&
      m.settings.dailyLimit - m.budget.calls >= 3 &&
      ((passesLinkReview(job.scores) && job.reviewedLinks?.length) || !audit.length) &&
      linkPreference(job, "products") !== "off"
    ) {
      const article = articleHead(m, job.target, job.revision)
      const head = article.history[0]
      if (
        head.generated &&
        !head.approved &&
        !article.pending &&
        !article.remote &&
        !head.linkedFrom &&
        unusedProducts(links, protectedLinks(job, head.review ?? [])).length
      ) {
        chain.push(proposeContext)
      }
    }
  } else if (step === "review/comparison") {
    job.comparison = comparePassage(output, pins)
  } else if (job.kind === "review") {
    ensure(doc)
    const head = articleHead(m, job.target, job.revision).history[0]
    const prior = (head.review ?? []).filter((f) => index || f.type === "question")
    const recommending = step.startsWith("recommendations/")
    const next = recommending ? suggestLinks(options, doc, output, prior) : findings(step, output, pins, doc)
    if (recommending) {
      await gradeSuggestions(ctx, job, { brief: brief(job, doc), article: articleInput(doc) }, options, next)
    }
    head.review = [...prior, ...next.filter((f) => !prior.some((p) => p.excerpt === f.excerpt && p.issue === f.issue))]
    head.approved = undefined
  } else if (job.kind === "title" || job.kind === "passage") {
    ensure(doc)
    job.proposal = {
      before: job.kind === "title" ? doc.title : instruction.passage,
      after: job.kind === "title" ? str(output.title, 250, true) : str(output.replacement, 5000, true)
    }
  } else {
    const title = str(output.title, 250, true)
    const body = str(output.bodyHtml, 120000, true)
    if (doc) {
      job.proposal = { before: doc.title, after: title }
    } else {
      const article: DocBody = {
        format: job.idea?.format,
        customFormat: job.idea?.customFormat,
        title,
        body,
        excerpt: str(output.excerpt),
        handle: "",
        author: job.settings?.author ?? "",
        blog: job.settings?.blog ?? "",
        tags: "",
        note: "",
        references: pins.map((p) => ({
          id: p.kind === "feed" ? undefined : p.id,
          title: p.title,
          url: p.url,
          kind: p.kind === "feed" ? "url" : p.kind
        })),
        pins
      }
      const { articleId, revisionId } = await revise(ctx, article, job.actor, undefined, undefined, true)
      job.article = articleId
      const scoring = m.jobs.find((j) => j.parent === job.id && j.draftStage === "final")
      if (scoring) {
        scoring.article = articleId
        scoring.revision = revisionId
      }
      const head = articleHead(m, articleId, revisionId).history[0]
      ensure(isStringList(output.openQuestions))
      head.evaluation = scoring?.id
      head.review = output.openQuestions.map((issue) => ({ type: "question", excerpt: "", issue, action: "" }))
      const review = enqueue(m, "review", articleId, title, job.actor)
      review.revision = revisionId
      review.settings = job.settings
      review.storeSources = job.storeSources
      review.trace = job.trace
      review.idea = job.idea
      review.parent = job.id
      review.sources = job.sources
      if (job.prompts) {
        const versions = job.prompts
        review.prompts = Object.fromEntries(
          Object.entries(versions).filter(([name]) => name.startsWith("review/") || name.startsWith("recommendations/"))
        )
      }
    }
  }
  job.snapshots = [...(job.snapshots ?? []), saved.key]
  job.due = Date.now()
  return index + 1 === chain.length
}
