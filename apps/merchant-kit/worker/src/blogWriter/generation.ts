import {
  articleChecks,
  coreArticleChecks,
  writingChecks,
  linkChecks,
  type Grade,
  type ContentStrategy,
  type EvaluationScope
} from "../../../shared/blogWriter.ts"

/** Server-only clients. The caller owns budget, consent, scheduling and the immutable run record. */
type Credentials = { publicKey: string; secretKey: string }
type Message = { role: "system" | "user"; content: string }
type Prompt = {
  name: string
  version: number
  messages: Message[]
  schema: unknown
  skillDigest?: string
  maxTokens: number
  temperature: number
}
type Input = Record<string, unknown>

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

const origin = "https://us.cloud.langfuse.com/api/public/"
function authorization(keys: Credentials) {
  return "Basic " + btoa(keys.publicKey + ":" + keys.secretKey)
}
export async function loadPrompt(keys: Credentials, step: string, version?: number) {
  if (!/^[a-z0-9-]+(?:\/[a-z0-9-]+)?$/u.test(step)) {
    throw new Error("Invalid step")
  }
  const name = "blog-writer/" + step
  const label = version === undefined ? "label=merchant-kit" : "version=" + version
  const result = await fetch(origin + "v2/prompts/" + encodeURIComponent(name) + "?" + label, {
    redirect: "manual",
    headers: { Authorization: authorization(keys) },
    signal: AbortSignal.timeout(15000)
  })
  if (!result.ok) {
    throw new Error("Prompt " + step + " unavailable (" + result.status + ")")
  }
  const data: unknown = await result.json()
  if (
    !record(data) ||
    data.name !== name ||
    !Array.isArray(data.prompt) ||
    typeof data.version !== "number" ||
    (version !== undefined && data.version !== version) ||
    !record(data.config)
  ) {
    throw new Error("Invalid prompt")
  }
  const config = data.config
  if (
    config.contract !== "merchant-kit.write.1" ||
    !record(config.responseSchema) ||
    typeof config.temperature !== "number" ||
    typeof config.max_tokens !== "number" ||
    config.max_tokens > 8000 ||
    config.max_tokens <= 0
  ) {
    throw new Error("Invalid prompt configuration")
  }
  const messages: Message[] = data.prompt.map((entry: unknown) => {
    if (!record(entry) || (entry.role !== "system" && entry.role !== "user") || typeof entry.content !== "string") {
      throw new Error("Invalid prompt message")
    }
    return { role: entry.role, content: entry.content }
  })
  return {
    name,
    version: data.version,
    messages,
    schema: config.responseSchema,
    skillDigest: typeof config.skillDigest === "string" ? config.skillDigest : undefined,
    maxTokens: config.max_tokens,
    temperature: config.temperature
  }
}

const placeholder = /\{\{(\w+)\}\}/gu

/** A missing field and a silently dropped field both change the task the model performs. */
export function checkInputs(prompt: Prompt, input: Input) {
  const expected = new Set<string>()
  for (const { content } of prompt.messages) {
    if (/\{\{|\}\}/u.test(content.replaceAll(placeholder, ""))) {
      throw new Error("Invalid prompt placeholder in " + prompt.name)
    }
    for (const [, key] of content.matchAll(placeholder)) {
      if (!Object.hasOwn(input, key) || input[key] === undefined) {
        throw new Error("Missing prompt input " + key)
      }
      expected.add(key)
    }
  }
  for (const key of Object.keys(input)) {
    if (input[key] !== undefined && !expected.has(key)) {
      throw new Error("Unused prompt input " + key)
    }
  }
}

export function compile(prompt: Prompt, input: Input) {
  checkInputs(prompt, input)
  return prompt.messages.map((message) => ({
    role: message.role,
    content: message.content.replaceAll(placeholder, (_, key: string) => JSON.stringify(input[key]))
  }))
}

/** A rejected request is distinct from a timeout after a possible charge. */
export class RequestRejected extends Error {}
export class OutputLimit extends Error {
  readonly cost: number
  constructor(usage: unknown) {
    super("Generation reached the output limit")
    this.cost = record(usage) && typeof usage.cost === "number" ? usage.cost : 0
  }
}
const modelOptions = new Map<string, { at: number; options: Awaited<ReturnType<typeof generationOptions>> }>()
async function settingsFor(model: string, prompt: Prompt) {
  const key = JSON.stringify([model, prompt.name.startsWith("blog-writer/cleanup/"), prompt.temperature])
  const hit = modelOptions.get(key)
  if (hit && Date.now() - hit.at < 600000) {
    return hit.options
  }
  const options = await generationOptions(model, prompt)
  if (modelOptions.size >= 16) {
    modelOptions.clear()
  }
  modelOptions.set(key, { at: Date.now(), options })
  return options
}
async function generationOptions(model: string, prompt: Prompt) {
  const { temperature } = prompt
  if (model === "google/gemini-4-carbon") {
    return { temperature, reasoning: { effort: "low", exclude: true } }
  }
  if (!/^[\w.-]+\/[\w.-]+$/u.test(model)) {
    throw new RequestRejected("Invalid model ID")
  }
  const response = await fetch("https://openrouter.ai/api/v1/models/" + model + "/endpoints", {
    redirect: "manual",
    signal: AbortSignal.timeout(10000)
  })
  const result: unknown = response.ok ? await response.json() : null
  if (!record(result) || !record(result.data) || !Array.isArray(result.data.endpoints)) {
    throw new RequestRejected("Model capabilities unavailable")
  }
  const endpoints = result.data.endpoints.filter(
    (e: unknown) =>
      record(e) &&
      Array.isArray(e.supported_parameters) &&
      e.supported_parameters.includes("response_format") &&
      e.supported_parameters.includes("structured_outputs")
  )
  if (!endpoints.length) {
    throw new RequestRejected("Structured output unavailable")
  }
  const adjustable = endpoints.some(
    (e: unknown) => record(e) && Array.isArray(e.supported_parameters) && e.supported_parameters.includes("temperature")
  )
  if (
    prompt.name.startsWith("blog-writer/cleanup/") &&
    endpoints.some(
      (e) => record(e) && Array.isArray(e.supported_parameters) && e.supported_parameters.includes("reasoning")
    )
  ) {
    return { ...(adjustable ? { temperature } : {}), reasoning: { enabled: false, exclude: true } }
  }
  if (
    model === "openai/gpt-6.3-astra" &&
    endpoints.some(
      (e) => record(e) && Array.isArray(e.supported_parameters) && e.supported_parameters.includes("reasoning")
    )
  ) {
    return { ...(adjustable ? { temperature } : {}), reasoning: { effort: "low", exclude: true } }
  }
  return adjustable ? { temperature } : {}
}
export async function generate(key: string, model: string, prompt: Prompt, input: Input) {
  const messages = compile(prompt, input)
  const settings = {
    model,
    ...(await settingsFor(model, prompt)),
    max_tokens: prompt.maxTokens,
    provider: { require_parameters: true, data_collection: "deny", zdr: true }
  }
  const start = Date.now()
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    redirect: "manual",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      ...settings,
      messages,
      response_format: {
        type: "json_schema",
        json_schema: { name: "article_result", strict: true, schema: prompt.schema }
      }
    }),
    // Full articles can take over 100 seconds. Leave time in the five-minute lease
    // to record the response, including when a slow provider reaches its limit.
    signal: AbortSignal.timeout(prompt.maxTokens >= 6000 ? 200000 : 100000)
  })
  if (!response.ok) {
    const error = "OpenRouter " + prompt.name + " failed (" + response.status + ")"
    if ([400, 401, 402, 403, 404, 413, 422, 429].includes(response.status)) {
      throw new RequestRejected(error)
    }
    throw new Error(error)
  }
  const value: unknown = await response.json()
  if (!record(value) || !Array.isArray(value.choices) || typeof value.model !== "string") {
    throw new Error("Missing response")
  }
  const choice: unknown = value.choices[0]
  if (record(choice) && choice.finish_reason === "length") {
    throw new OutputLimit(value.usage)
  }
  if (
    !record(choice) ||
    choice.finish_reason !== "stop" ||
    !record(choice.message) ||
    typeof choice.message.content !== "string"
  ) {
    throw new Error("Incomplete generation")
  }
  const output: unknown = JSON.parse(choice.message.content)
  if (!record(output) || !conforms(output, prompt.schema)) {
    throw new Error("Malformed result")
  }
  return {
    start,
    end: Date.now(),
    name: prompt.name,
    version: prompt.version,
    skillDigest: prompt.skillDigest,
    settings,
    input,
    output,
    actualModel: value.model,
    usage: value.usage,
    provider: value.provider,
    requestId: value.id
  }
}

type Generation = Awaited<ReturnType<typeof generate>>
type EditorialObservation = {
  name: "blog-writer/manual-revision" | "blog-writer/internal-link" | "blog-writer/editing/regrade"
  version: number
  start: number
  end: number
  settings: Input
  input: Input
  output: Input
  skillDigest?: undefined
  actualModel?: undefined
  usage?: undefined
  requestId?: undefined
  provider?: undefined
}
export function evaluationScope(name: string): EvaluationScope | undefined {
  if (name === "blog-writer/internal-link") {
    return "link"
  }
  if (["blog-writer/draft", "blog-writer/polish", "blog-writer/manual-revision"].includes(name)) {
    return "article"
  }
  if (name === "blog-writer/section" || name.startsWith("blog-writer/editing/")) {
    return "writing"
  }
}
export type ArticlePanel = "core" | "full"

// Run IDs are server-generated UUIDs. Four of the 16 equally likely leading
// hex digits select both extra checks, across every draft in the same run.
export function panelForRun(id: string): ArticlePanel {
  return /^[0-3]/u.test(id) ? "full" : "core"
}
export function checksFor(scope: EvaluationScope, panel: ArticlePanel = "full") {
  const article = panel === "core" ? coreArticleChecks : articleChecks
  return { article, writing: writingChecks, link: linkChecks }[scope]
}
/** An observation belongs to one frozen piece of writing. Retry delivery with the same IDs. */
export async function observe(
  keys: Credentials,
  traceId: string,
  spanId: string,
  run: Generation | EditorialObservation,
  {
    articlePanel,
    recheck,
    strategy
  }: { articlePanel?: ArticlePanel; recheck?: string[]; strategy?: ContentStrategy } = {}
) {
  const scope = evaluationScope(run.name)
  if (recheck && (!scope || !recheck.length || recheck.some((key) => !checksFor(scope, articlePanel).includes(key)))) {
    throw new Error("Invalid evaluation request")
  }
  const targeted = scope !== "link" && recheck
  const rule = scope === "article" && articlePanel === "core" ? "article-core" : scope
  const name = rule ? "merchant-kit.blog-writer." + (targeted ? "recheck" : rule) : run.name
  const values: Record<string, unknown> = {
    "langfuse.trace.name": "Blog Writer",
    "langfuse.observation.type": run.actualModel ? "generation" : "span",
    "langfuse.observation.input": run.input,
    "langfuse.observation.output": run.output,
    "langfuse.observation.metadata.checks": targeted ? "|" + targeted.join("|") + "|" : undefined,
    "langfuse.observation.metadata.articlePanel": scope === "article" ? (articlePanel ?? "full") : undefined,
    "langfuse.observation.model.name": run.actualModel,
    "langfuse.observation.model.parameters": run.settings,
    "langfuse.observation.metadata.requestId": run.requestId,
    "langfuse.observation.metadata.provider": run.provider,
    "langfuse.observation.metadata.usage": run.usage,
    "langfuse.observation.usage_details": record(run.usage)
      ? { input: run.usage.prompt_tokens, output: run.usage.completion_tokens }
      : undefined,
    "langfuse.observation.cost_details": record(run.usage) ? { total: run.usage.cost } : undefined,
    "langfuse.observation.metadata.promptName": run.name,
    "langfuse.observation.metadata.strategy": strategy,
    "langfuse.observation.metadata.promptVersion": run.version,
    "langfuse.observation.metadata.skillDigest": run.skillDigest,
    "langfuse.observation.prompt.name": run.actualModel ? run.name : undefined,
    "langfuse.observation.prompt.version": run.actualModel ? run.version : undefined,
    "langfuse.environment": "merchant-kit"
  }
  const attributes = Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => ({ key, value: { stringValue: typeof value === "string" ? value : JSON.stringify(value) } }))
  const span = {
    traceId,
    spanId,
    name,
    kind: 1,
    startTimeUnixNano: run.start + "000000",
    endTimeUnixNano: run.end + "000000",
    attributes,
    status: { code: 1 }
  }
  const response = await fetch(origin + "otel/v1/traces", {
    method: "POST",
    redirect: "manual",
    headers: {
      Authorization: authorization(keys),
      "Content-Type": "application/json",
      "x-langfuse-ingestion-version": "4"
    },
    body: JSON.stringify({
      resourceSpans: [
        {
          resource: { attributes: [{ key: "service.name", value: { stringValue: "merchant-kit-blog-writer" } }] },
          scopeSpans: [{ scope: { name: "merchant-kit" }, spans: [span] }]
        }
      ]
    }),
    signal: AbortSignal.timeout(18000)
  })
  if (!response.ok) {
    throw new Error("Trace delivery failed (" + response.status + ")")
  }
  const receipt: unknown = await response.json()
  if (record(receipt) && record(receipt.partialSuccess) && Number(receipt.partialSuccess.rejectedSpans) > 0) {
    throw new Error("Observation rejected")
  }
}

// The prompt contract uses closed objects, homogeneous arrays, strings and booleans.
function conforms(value: unknown, schema: unknown): boolean {
  if (!record(schema)) {
    return false
  }
  if (schema.type === "string") {
    return typeof value === "string"
  }
  if (schema.type === "boolean") {
    return typeof value === "boolean"
  }
  if (schema.type === "array") {
    return Array.isArray(value) && value.every((item) => conforms(item, schema.items))
  }
  if (schema.type !== "object" || !record(schema.properties) || !record(value)) {
    return false
  }
  const entries = Object.entries(schema.properties)
  return (
    Object.keys(value).length === entries.length &&
    entries.every(([key, field]) => Object.hasOwn(value, key) && conforms(value[key], field))
  )
}

// These immutable Langfuse revisions predate the ten-point rubric. A raw 4 has
// two meanings, so a backtest must use the evaluator version, never the value.
const fiveLevelVersions = new Set([
  "cmxpz3sy0000oad0ecifpu8v9",
  "cmxpyl7lw02vyad0igi7pde71",
  "cmxps7vox00hlad0m1hvutzxx",
  "cmxps85o80bmwad0ksvn1uo0i",
  "cmxpylev804bhad0mr264yfkj",
  "cmxps6sue0bg4ad0fi6nrkn3p",
  "cmxpylnq5009lad0koo4hjuoi",
  "cmxpylzaq0fn2ad0l6vtjpv3r",
  "cmxpz421e000yad0erv0dnnfn",
  "cmxpymaoe0fj9ad0k2o0fh8py"
])
function gradeFor(score: Record<string, unknown>): Grade | undefined {
  if (
    score.source !== "EVAL" ||
    typeof score.name !== "string" ||
    typeof score.value !== "number" ||
    !Number.isInteger(score.value) ||
    typeof score.comment !== "string"
  ) {
    return
  }
  const comment = score.comment.trim()
  if (!comment || /^wait\b.{0,90}\b(?:json|markdown|extra text)\b/iu.test(comment)) {
    return
  }
  const version = record(score.metadata) ? score.metadata.evaluator_version_id : undefined
  const fiveLevel = typeof version === "string" && fiveLevelVersions.has(version)
  const { value, name } = score
  if (fiveLevel ? value < 0 || value > 4 : value < 1 || value > 10) {
    return
  }
  return { name, value, scale: fiveLevel ? "0-4" : "1-10", comment: comment.slice(0, 1200) }
}

/** A score may never be created if the provider paused the evaluator. Ignore
 * archived definitions and ambiguous names. A failed lookup cannot authorize a retry. */
export async function evaluatorStates(keys: Credentials) {
  const response = await fetch(origin + "v2/evaluators?limit=100", {
    redirect: "manual",
    headers: { Authorization: authorization(keys) },
    signal: AbortSignal.timeout(10000)
  })
  if (!response.ok) {
    return
  }
  const data: unknown = await response.json()
  if (!record(data) || !Array.isArray(data.data)) {
    return
  }
  const states = new Map<string, "active" | "paused" | "unknown">()
  for (const item of data.data) {
    if (
      !record(item) ||
      typeof item.name !== "string" ||
      !Array.isArray(item.evaluationRuleAssignments) ||
      !item.evaluationRuleAssignments.length
    ) {
      continue
    }
    const state = item.status === "active" || item.status === "paused" ? item.status : "unknown"
    states.set(item.name, states.has(item.name) ? "unknown" : state)
  }
  return states
}

/** A judge appears both on its own observation and on the provider span.
 * Match the evaluator environment and the exact trace and writing observation.
 * Unknown prices must never be reported as free calls. */
export async function gradingCharges(keys: Credentials, traceId: string, spanId: string) {
  const filter = [
    ["target_trace_id", traceId],
    ["target_observation_id", spanId]
  ].map(([key, value]) => ({ type: "stringObject", column: "metadata", key, operator: "=", value }))
  const environment = "langfuse-llm-as-a-judge"
  const query = new URLSearchParams({
    fields: "core,basic,usage,metadata",
    environment,
    filter: JSON.stringify(filter),
    limit: "100"
  })
  const charges = new Map<string, number>()
  const timedOut = new Set<string>()
  let complete = true
  // One observation normally has six or fewer graders. Bound pagination on malformed responses.
  for (let page = 0; page < 3; page++) {
    const response = await fetch(origin + "v2/observations?" + query, {
      headers: { Authorization: authorization(keys) },
      redirect: "manual",
      signal: AbortSignal.timeout(10000)
    })
    if (!response.ok) {
      return
    }
    const data: unknown = await response.json()
    if (!record(data) || !Array.isArray(data.data) || !record(data.meta)) {
      return
    }
    for (const row of data.data) {
      if (!record(row) || row.environment !== environment || !record(row.metadata)) {
        continue
      }
      const meta = row.metadata
      if (meta.target_trace_id !== traceId || meta.target_observation_id !== spanId) {
        continue
      }
      if (
        row.level === "ERROR" &&
        typeof row.statusMessage === "string" &&
        /timed out|timeout/iu.test(row.statusMessage) &&
        typeof row.name === "string" &&
        row.name.startsWith("Execute evaluator: ")
      ) {
        timedOut.add(row.name.slice("Execute evaluator: ".length))
      }
      const id = meta.job_execution_id
      if (
        typeof id !== "string" ||
        !id ||
        typeof row.totalCost !== "number" ||
        !Number.isFinite(row.totalCost) ||
        row.totalCost < 0
      ) {
        complete = false
        continue
      }
      charges.set(id, row.totalCost)
    }
    if (!data.meta.cursor) {
      return { complete, timedOut: [...timedOut], charges: [...charges].map(([id, usd]) => ({ id, usd })) }
    }
    if (typeof data.meta.cursor !== "string") {
      return
    }
    query.set("cursor", data.meta.cursor)
  }
}

export async function collectFeedback(
  keys: Credentials,
  traceId: string,
  spanId: string,
  scope: EvaluationScope,
  requested?: string[]
) {
  const search = new URLSearchParams({ traceId, observationId: spanId, fields: "details,subject", limit: "100" })
  const scores: Record<string, unknown>[] = []
  const received = new Map<string, Grade>()
  const seen = new Set<string>()
  for (;;) {
    const response = await fetch(origin + "v3/scores?" + search, {
      headers: { Authorization: authorization(keys) },
      redirect: "manual",
      signal: AbortSignal.timeout(15000)
    })
    if (!response.ok) {
      throw new Error("Scores unavailable (" + response.status + ")")
    }
    const result: unknown = await response.json()
    if (!record(result) || !Array.isArray(result.data) || !record(result.meta)) {
      throw new Error("Invalid scores")
    }
    for (const score of result.data) {
      if (
        !record(score) ||
        !record(score.subject) ||
        score.subject.traceId !== traceId ||
        score.subject.id !== spanId
      ) {
        throw new Error("Score belongs to a different observation")
      }
      scores.push(score)
      const grade = gradeFor(score)
      if (grade && !received.has(grade.name)) {
        received.set(grade.name, grade)
      }
    }
    const next = result.meta.cursor
    if (!next) {
      break
    }
    if (typeof next !== "string" || seen.has(next)) {
      throw new Error("Invalid score cursor")
    }
    seen.add(next)
    search.set("cursor", next)
  }
  const expected = checksFor(scope).filter((name) => !requested || requested.includes(name))
  const grades = expected.flatMap((name) => received.get(name) ?? [])
  return { scope, expected, scores, grades, missing: expected.filter((key) => !received.has(key)) }
}

/** Only approved, de-identified snapshots can be sent to Langfuse. Keep live shop data in private storage. */
export async function archiveReplay(
  keys: Credentials,
  traceId: string,
  spanId: string,
  approvedInput: Input,
  runMetadata: Input,
  scope: EvaluationScope,
  articlePanel?: ArticlePanel
) {
  const feedback = await collectFeedback(keys, traceId, spanId, scope, checksFor(scope, articlePanel))
  if (feedback.missing.length) {
    return { status: "pending", ...feedback }
  }
  const id = "bw-" + traceId + "-" + spanId
  const item = {
    id,
    datasetName: "merchant-kit/blog-writer/revision-history",
    sourceTraceId: traceId,
    sourceObservationId: spanId,
    input: approvedInput,
    metadata: {
      ...runMetadata,
      scope,
      articlePanel: scope === "article" ? (articlePanel ?? "full") : undefined,
      expected: feedback.expected,
      grades: feedback.grades,
      feedback: feedback.scores
    }
  }
  const response = await fetch(origin + "dataset-items", {
    method: "POST",
    redirect: "manual",
    headers: { Authorization: authorization(keys), "Content-Type": "application/json" },
    body: JSON.stringify(item),
    signal: AbortSignal.timeout(20000)
  })
  if (!response.ok) {
    throw new Error("Replay storage failed (" + response.status + ")")
  }
  const saved: unknown = await response.json()
  if (!record(saved) || saved.id !== id) {
    throw new Error("Unconfirmed replay storage")
  }
  return { status: "saved", id, ...feedback }
}
