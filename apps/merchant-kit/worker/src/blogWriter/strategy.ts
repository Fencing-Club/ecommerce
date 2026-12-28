import type { BlogKind, ContentStrategy, IdeaWeights, WritingStrategy } from "../../../shared/blogWriter"
import { isRecord } from "../../../shared/valueGuards"
import { ensure, type Work } from "./storage"

type Preset = ContentStrategy["ideas"]["preset"]
export const factors = [
  "readerValue",
  "searchOpportunity",
  "productRelevance",
  "sourceDepth",
  "originality",
  "relatedReading"
] as const

function weights(
  readerValue: number,
  searchOpportunity: number,
  productRelevance: number,
  sourceDepth: number,
  originality: number,
  relatedReading: number
): IdeaWeights {
  return { readerValue, searchOpportunity, productRelevance, sourceDepth, originality, relatedReading }
}
const profiles = {
  balanced: weights(25, 20, 20, 15, 10, 10),
  editorial: weights(50, 0, 0, 25, 25, 0),
  search: weights(25, 40, 5, 15, 10, 5),
  product: weights(25, 10, 35, 15, 5, 10)
} satisfies Record<Preset, IdeaWeights>

const defaults: ContentStrategy = {
  schemaVersion: 1,
  ideas: { preset: "balanced", weights: profiles.balanced },
  writing: {
    approach: "editorial",
    depth: "adaptive",
    productLinks: "whenUseful",
    relatedReading: "whenUseful",
    research: "asNeeded"
  }
}

function fields(input: unknown, allowed: readonly string[]) {
  if (input === undefined) {
    return {}
  }
  ensure(isRecord(input) && Object.keys(input).every((k) => allowed.includes(k)))
  return input
}
function option<T extends string>(input: unknown, choices: readonly T[], current: T): T {
  if (input === undefined) {
    return current
  }
  const choice = choices.find((v) => v === input)
  ensure(choice)
  return choice
}

export function writingStrategy(input?: unknown, base: WritingStrategy = defaults.writing): WritingStrategy {
  const value = fields(input, Object.keys(defaults.writing))
  const modes = ["off", "whenUseful", "prioritize"] as const
  return {
    approach: option(value.approach, ["editorial", "search", "comparison"], base.approach),
    depth: option(value.depth, ["adaptive", "concise", "inDepth"], base.depth),
    productLinks: option(value.productLinks, modes, base.productLinks),
    relatedReading: option(value.relatedReading, modes, base.relatedReading),
    research: option(value.research, ["existing", "asNeeded"], base.research)
  }
}

/** A named preset starts fresh. A partial weight edit keeps the remaining shop defaults. */
export function resolveStrategy(input?: unknown, base: ContentStrategy = defaults): ContentStrategy {
  const value = fields(input, ["schemaVersion", "ideas", "writing"])
  ensure(value.schemaVersion === undefined || value.schemaVersion === 1)
  const ideas = fields(value.ideas, ["preset", "weights"])
  const preset = option(ideas.preset, ["balanced", "editorial", "search", "product"], base.ideas.preset)
  const updated = { ...(ideas.preset === undefined ? base.ideas.weights : profiles[preset]) }
  const changes = fields(ideas.weights, factors)
  for (const factor of factors) {
    const number = changes[factor]
    if (number !== undefined) {
      ensure(typeof number === "number" && Number.isInteger(number) && number >= 0 && number <= 100)
      updated[factor] = number
    }
  }
  ensure(factors.some((factor) => updated[factor] > 0))
  return {
    schemaVersion: 1,
    ideas: { preset, weights: updated },
    writing: writingStrategy(value.writing, base.writing)
  }
}

export function freezeStrategy(job: Work, settings: NonNullable<Work["settings"]>, override?: unknown) {
  const base = settings.strategy ?? defaults
  const strategy = resolveStrategy(override, { ...base, writing: job.idea?.writing ?? base.writing })
  job.settings = { ...settings, strategy }
}

export function ideaWeights(job: Work) {
  return job.settings?.strategy?.ideas.weights ?? profiles.balanced
}

export function leads(weights: IdeaWeights, key: keyof IdeaWeights) {
  return factors.every((f) => f === key || weights[f] < weights[key])
}

export function linkPreference(job: Work, kind: BlogKind) {
  const writing = job.settings?.strategy?.writing ?? defaults.writing
  return kind === "products" ? writing.productLinks : writing.relatedReading
}

export function writingDirection(strategy: WritingStrategy) {
  const approach = {
    editorial: "Choose a specific, original perspective that delivers the promised reader benefit.",
    search: "Address the exact question and its intent early. Answer the important follow-up questions.",
    comparison: "Compare real alternatives using practical differences and the circumstances in which each fits."
  }
  const depth = {
    adaptive:
      "Use the evidence to decide how much space each part needs. Spend words where the reader must weigh alternatives, follow a difficult step, understand a cause or see a change unfold. Resolve the hard part before adding breadth. Cut sections that only repeat earlier material.",
    concise: "Give the shortest complete treatment. Remove tangents and repetition.",
    inDepth: "Develop the important tradeoffs, examples, exceptions and uncertainties in depth. Avoid padding."
  }
  return {
    ...strategy,
    direction: [
      approach[strategy.approach],
      depth[strategy.depth],
      "Respect the assigned reader, question and form. Prioritize means investigate useful examples, never require a link. Off means omit automatic suggestions of that type."
    ].join(" ")
  }
}
