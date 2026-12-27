import { researchSource, type Evidence } from "../../../shared/blogWriter"
import { isRecord, isStringList } from "../../../shared/valueGuards"
import { gradingContext, visibleArticle } from "./answer"
import { str } from "./content"
import { canResearch, investigate, selectReferences } from "./research"
import { type Context, type Work, ensure, read, Rejected } from "./storage"
import { chooseExamples } from "./storeResearch"
import { linkPreference } from "./strategy"

type Data = Record<string, unknown>
type Snapshot = { output: Data }

export function comparePassage(output: Data, pins: Evidence[]): NonNullable<Work["comparison"]> {
  const { verdict } = output
  ensure(verdict === "stronger" || verdict === "similar" || verdict === "weaker" || verdict === "unclear")
  const match = pins.find(
    (p, i) => "R" + (i + 1) === output.sourceId && p.kind === "feed" && p.source !== researchSource
  )
  ensure(match, "stale")
  return {
    verdict,
    title: match.title,
    url: match.url,
    assessment: str(output.assessment, 1000, true),
    action: str(output.action, 1000, true)
  }
}
function reviewCalls(ctx: Context, job: Work, pins: Evidence[], compare = false) {
  const indexed = ctx.row.manifest.sources.filter(
    (s) => job.storeSources?.includes(s.id) && !s.unavailable && (s.catalog || s.index) && s.count
  )
  const candidates = [...pins, ...indexed].filter((pin) => linkPreference(job, pin.kind) !== "off")
  return (
    2 +
    Number(compare || pins.some((p) => p.kind === "feed" && p.source !== researchSource)) +
    Number(candidates.some((p) => p.kind === "products")) +
    Number(candidates.some((p) => p.kind === "articles" || p.kind === "pages")) +
    Number(candidates.some((p) => p.kind !== "feed"))
  )
}
export function draftWorkflow(ctx: Context, job: Work, pins: Evidence[], compare: boolean) {
  const hasComparison = compare || pins.some((p) => p.kind === "feed" && p.source !== researchSource)
  const stages = [
    "planning/angles",
    "planning/pitch",
    "planning/synthesis",
    "outline",
    "planning/review",
    "draft",
    "review/claims",
    "review/writing",
    ...(hasComparison ? ["review/comparison"] : []),
    "planning/reader",
    "polish"
  ]
  // Reserve headroom for both final reviews and eligible link suggestions.
  if (
    canResearch(ctx, job, 8 - pins.length, stages.length + reviewCalls(ctx, job, pins, compare) + 4 + Number(compare))
  ) {
    stages.splice(2, 0, "research/questions", "research/select")
  }
  return stages
}

function prior(ctx: Context, job: Work, name: string) {
  const before = job.snapshots?.length ?? 0
  const index = job.workflow?.slice(0, before).lastIndexOf(name) ?? -1
  const key = job.snapshots?.[index]
  ensure(key, "stale")
  return read<Snapshot>(ctx, key).then((run) => run.output)
}

export async function editorialInput(ctx: Context, job: Work, step: string, plan: Data, candidates: Evidence[]) {
  const { sources, idea } = plan
  ensure(isRecord(plan.brief))
  const brief = plan.brief
  const suppliedOutline = job.idea?.outline ?? ""
  const questions = job.research?.questions ?? []
  if (step === "planning/angles") {
    return { brief, sources, idea, suppliedOutline }
  }
  if (step === "planning/pitch") {
    const { angles } = await prior(ctx, job, "planning/angles")
    ensure(Array.isArray(angles))
    return {
      brief,
      sources,
      suppliedOutline,
      angles: angles.map((a: unknown, i) => {
        ensure(isRecord(a))
        return { ...a, id: "A" + (i + 1) }
      })
    }
  }
  const commission = job.editorial
  ensure(commission?.focus)
  const focus = {
    ...brief,
    commission: {
      focus: commission.focus,
      promise: commission.promise,
      depth: commission.depth,
      selected: commission.selected
    }
  }
  if (step === "research/questions") {
    const { topic, locale, articleType, purpose } = brief
    return {
      brief: {
        topic,
        locale,
        asOf: brief.asOf,
        reader: brief.reader,
        articleType,
        purpose,
        focus: brief.focus || brief.topic,
        keywords: brief.keywords,
        angle: commission.focus,
        promise: commission.promise,
        library: brief.library
      }
    }
  }
  if (step === "research/select") {
    return {
      brief: focus,
      questions,
      candidates: candidates.map(({ title, url, excerpt }, i) => ({ id: "W" + (i + 1), title, url, excerpt }))
    }
  }
  if (step === "planning/synthesis") {
    return { brief: focus, questions, sources }
  }
  const synthesis = await prior(ctx, job, "planning/synthesis")
  ensure(Array.isArray(synthesis.insights) && Array.isArray(sources))
  // Notes may help interpretation. Only verbatim passages in the selected evidence can support them.
  const insights = synthesis.insights
    .filter(
      (v: unknown) =>
        isRecord(v) &&
        typeof v.quote === "string" &&
        v.quote.trim().length >= 5 &&
        v.quote.length <= 160 &&
        sources.some(
          (r: unknown) =>
            isRecord(r) &&
            r.kind !== "background" &&
            r.id === v.sourceId &&
            typeof r.text === "string" &&
            typeof v.quote === "string" &&
            r.text.includes(v.quote)
        )
    )
    .slice(0, 8)
  const evidence = { insights, gaps: synthesis.gaps }
  const feedback = commission.feedback ?? []
  if (step === "outline") {
    const previousOutline = feedback.length ? await prior(ctx, job, "outline") : undefined
    return { brief: { ...focus, evidence, suppliedOutline, previousOutline, previousReview: feedback }, idea, sources }
  }
  const outline = await prior(ctx, job, "outline")
  if (step === "planning/review") {
    return { brief: { ...focus, suppliedOutline }, outline, sources, evidence, previousReview: feedback }
  }
  // Attach each optional example to the reviewed sections that actually cite it.
  const examples = brief.storeUses
  const placements =
    Array.isArray(examples) && Array.isArray(outline.sections)
      ? outline.sections.flatMap((s: unknown) => {
          if (!isRecord(s) || !isStringList(s.sourceIds)) {
            return []
          }
          const ids = new Set(s.sourceIds)
          const uses = examples.filter(
            (u: unknown) => isRecord(u) && typeof u.sourceId === "string" && ids.has(u.sourceId)
          )
          return uses.length ? [{ heading: s.heading, uses }] : []
        })
      : []
  const assignment = { ...focus, planReview: feedback.at(-1), evidence, suppliedOutline, placements }
  if (step === "draft") {
    return { brief: assignment, outline, idea, sources }
  }
  const article = await prior(ctx, job, "draft")
  if (step === "review/comparison") {
    return { ...gradingContext(plan), article: visibleArticle(article) }
  }
  if (step.startsWith("review/")) {
    return { brief: focus, article, sources }
  }
  const [claims, writing] = await Promise.all([prior(ctx, job, "review/claims"), prior(ctx, job, "review/writing")])
  const critiques: Data = { claims, writing }
  if (job.workflow?.includes("review/comparison")) {
    const { sourceId, assessment, action } = await prior(ctx, job, "review/comparison")
    critiques.comparison = { sourceId, assessment, action }
  }
  const first = ctx.row.manifest.jobs.find((j) => j.parent === job.id && j.draftStage === "first")
  if (first?.answer) {
    critiques.answer = first.answer
  }
  const grade = first?.scores?.find((g) => g.name === "bw-reader-value")
  if (grade) {
    critiques.readerValue = grade
  }
  const weaknesses = first?.scores?.filter(
    (g) => g.scale === "1-10" && g.value < (g.name === "bw-grounding" || g.name === "bw-promise" ? 9 : 8) && g !== grade
  )
  if (weaknesses?.length) {
    critiques.weaknesses = weaknesses.map(({ name, comment }) => ({ name, comment }))
  }
  if (step === "polish") {
    critiques.reader = await prior(ctx, job, "planning/reader")
  }
  return { brief: assignment, article, outline, sources, critiques }
}
function hold(job: Work, reason = "editorialHold"): never {
  job.result = job.intermediate?.key
  job.intermediate = undefined
  throw new Rejected(reason)
}
export async function advancePlan(
  ctx: Context,
  job: Work,
  step: string,
  output: Data,
  pins: Evidence[],
  candidates: Evidence[],
  checkpoint: () => Promise<void>
) {
  const chain = job.workflow
  ensure(chain)
  const next = (job.snapshots?.length ?? 0) + 1
  if (step === "planning/angles") {
    ensure(Array.isArray(output.angles) && output.angles.length >= 2 && output.angles.length <= 3)
    const angles = output.angles.map((item: unknown) => {
      ensure(isRecord(item))
      return str(item.title, 250, true)
    })
    ensure(new Set(angles).size === angles.length)
    job.editorial = { angles }
    return
  }
  const plan = job.editorial
  ensure(plan)
  switch (step) {
    case "planning/pitch": {
      plan.reason = str(output.reason, 800, true)
      if (output.decision === "decline") {
        hold(job)
      }
      ensure(output.decision === "article" || output.decision === "brief")
      plan.selected = plan.angles.find((_, i) => "A" + (i + 1) === output.choice)
      ensure(plan.selected)
      plan.focus = str(output.focus, 500, true)
      plan.promise = str(output.promise, 800, true)
      plan.depth = str(output.depth, 500, true)
      break
    }
    case "research/questions": {
      if (!(await investigate(ctx, job, output.questions, pins, checkpoint))) {
        chain.splice(next, 1)
      }
      break
    }
    case "research/select": {
      // Preserve capacity for store examples when the archive and public research compete for space.
      const available = 8 - pins.length
      ensure(job.research)
      const questions = job.additionalFrom ? 1 : job.research.questions.length
      const reserve = job.destinationsKey ? Math.min(2, Math.max(0, available - questions)) : 0
      selectReferences(job, candidates, output.selections, available - reserve)
      break
    }
    case "planning/synthesis": {
      ensure(isStringList(output.gaps) && Array.isArray(output.insights))
      plan.gaps = output.gaps.slice(0, 4).map((v) => v.slice(0, 450))
      // At most one further public question, with a fresh selection and synthesis.
      if (
        output.followUp &&
        plan.gaps.length &&
        job.research?.questions.length &&
        chain.indexOf(step) === next - 1 &&
        canResearch(ctx, job, 8 - pins.length, chain.length - next + 2 + reviewCalls(ctx, job, pins)) &&
        (await investigate(ctx, job, [output.followUp], pins, checkpoint))
      ) {
        chain.splice(next, 0, "research/select", "planning/synthesis")
      } else {
        await chooseExamples(ctx, job, pins, output.storeUses)
      }
      break
    }
    case "outline": {
      ensure(Array.isArray(output.sections) && isStringList(output.gaps))
      plan.outline = output.sections.map((section: unknown) => {
        ensure(
          isRecord(section) &&
            isStringList(section.sourceIds) &&
            section.sourceIds.every((id) => pins.some((_, i) => id === "R" + (i + 1))),
          "stale"
        )
        str(section.purpose, 1800, true)
        return str(section.heading, 250, true)
      })
      if (!plan.outline.length) {
        plan.gaps = output.gaps.map((g) => g.slice(0, 450)).slice(0, 4)
        // The planner can demand evidence for its own added premise. Allow the scheduled
        // reviewer to request one new plan, never to authorize writing without one.
        if (!pins.length || !plan.gaps.length || job.idea?.outline?.trim() || plan.feedback?.length) {
          hold(job, "researchGap")
        }
      }
      break
    }
    case "planning/review": {
      plan.feedback = [...(plan.feedback ?? []), str(output.feedback, 1200, true)]
      if (output.decision === "revise" && plan.feedback.length === 1) {
        chain.splice(next, 0, "outline", "planning/review")
      } else if (!plan.outline?.length) {
        hold(job, "researchGap")
      } else if (output.decision !== "accept") {
        hold(job)
      }
      break
    }
    case "review/comparison": {
      job.comparison = comparePassage(output, pins)
      break
    }
    case "planning/reader": {
      plan.revision = str(output.summary, 1200, true)
      if (output.decision !== "revise") {
        hold(job)
      }
      break
    }
  }
}
