export const postFormats = [
  "any",
  "how-to",
  "buying-guide",
  "comparison",
  "best-list",
  "problem-solution",
  "explainer",
  "care-guide",
  "sizing-guide",
  "checklist",
  "beginner-guide",
  "advanced-guide",
  "faq",
  "trend-update",
  "seasonal-guide",
  "gift-guide",
  "research-post",
  "announcement",
  "profile",
  "interview",
  "essay",
  "story",
  "custom"
] as const
export type PostFormat = (typeof postFormats)[number]
export function isPostFormat(value: unknown): value is PostFormat {
  return postFormats.some((key) => key === value)
}
export type FormatChoice = { format?: PostFormat; customFormat?: string }
export type BlogKind = "products" | "pages" | "articles" | "feed"
export const researchSource = "web-research"
export type Evidence = {
  id: string
  source: string
  version: string
  title: string
  url: string
  kind: BlogKind
  excerpt: string
}
export type IdeaWeights = {
  readerValue: number
  searchOpportunity: number
  productRelevance: number
  sourceDepth: number
  originality: number
  relatedReading: number
}
type LinkPreference = "off" | "whenUseful" | "prioritize"
export type WritingStrategy = {
  approach: "editorial" | "search" | "comparison"
  depth: "adaptive" | "concise" | "inDepth"
  productLinks: LinkPreference
  relatedReading: LinkPreference
  research: "existing" | "asNeeded"
}
export type ContentStrategy = {
  schemaVersion: 1
  ideas: { preset: "balanced" | "editorial" | "search" | "product"; weights: IdeaWeights }
  writing: WritingStrategy
}
export type Preference = {
  strategy?: ContentStrategy
  voice: string
  language: string
  author: string
  zone: string
  blog: string
  style: string
  automation: boolean
  autoResearch?: boolean
  sync: boolean
  dailyLimit: number
  writer?: string
  reviewer?: string
  editor?: string
}
export type UpdateTarget = { articleId: string; revision: string; term: string }
export type Idea = FormatChoice & {
  writing?: WritingStrategy
  linkUses?: { id: string; source: string; benefit: string }[]
  reader?: string
  keywords?: string[]
  origin?: "search" | "library" | "merchant"
  update?: UpdateTarget
  id: string
  title: string
  question: string
  brief: string
  outline: string
  status: "proposed" | "approved" | "deferred" | "archived"
  pins: Evidence[]
  overlap?: string
}
export type ArchiveStats = {
  discovered: number
  queued: number
  review: number
  failed: number
  cached: number
  indexed: number
  ready: number
  skipped: number
  bytes: number
  cost: number
  maps: number
}
export type ArchiveEntry = {
  id: string
  url: string
  title: string
  state: string
  reason?: string
  model?: string
  updated?: number
  bytes: number
  indexed: boolean
}
export type ArchivePage = {
  stats: ArchiveStats
  items: ArchiveEntry[]
  next?: string
  sample?: { raw: string; clean: string }
}
export type StoreProgress = {
  skipped?: number
  stage: "counting" | "importing" | "preparing" | "ready"
  processed: number
  total?: number
  delta: boolean
}
export type BlogSource = {
  progress?: StoreProgress
  unchanged?: boolean
  archive?: { prefix: string; cleanup: boolean; stats?: ArchiveStats }
  id: string
  kind: BlogKind
  url: string
  cadence: "daily" | "weekly"
  paused: boolean
  limit: number
  exclude: string
  count: number
  bytes: number
  skipped: number
  attempted?: number
  fetched?: number
  changed?: number
  completed?: number
  unavailable?: boolean
}
export type DocBody = FormatChoice & {
  title: string
  body: string
  references: { id?: string; title: string; url: string; kind: "url" | Exclude<BlogKind, "feed"> }[]
  excerpt: string
  tags: string
  handle: string
  author: string
  blog: string
  note: string
  pins: Evidence[]
}
export type Finding = {
  type: "claim" | "style" | "link" | "reading" | "question"
  excerpt: string
  issue: string
  action: string
  linkContext?: string
  linkHeading?: string
  target?: Evidence
  evaluation?: string
  sources?: string[]
  decision?: "dismiss" | "resolved" | "inserted"
}
export type Revision = {
  id: string
  title: string
  at: number
  bytes: number
  writer: string
  evaluation?: string
  review?: Finding[]
  approved?: string
  generated?: boolean
  linkedFrom?: string
}
export type Remote = {
  gid: string
  blog: string
  handle: string
  published: boolean
  publishedAt?: number
  scheduledFor?: number
  hash: string
  url: string
  at: number
  revision: string
}
export type Article = {
  id: string
  history: Revision[]
  remote?: Remote
  pending?: {
    revision: string
    action: string
    scheduledFor?: number
    handle: string
    blog: string
    gid?: string
    actor: string
  }
}
export type JobKind =
  | "refresh"
  | "reminder"
  | "manual"
  | "ideas"
  | "outline"
  | "draft"
  | "review"
  | "title"
  | "passage"
  | "polish"
  | "scores"
  | "probe"
export const writingChecks = ["bw-reader-value", "bw-writing", "bw-grounding"]
export const coreArticleChecks = [...writingChecks, "bw-promise"]
export const articleChecks = [...coreArticleChecks, "bw-contribution", "bw-structure"]
export type Grade = {
  name: string
  value: number
  comment: string
  /** Previously stored five-level grades have no scale tag. */
  scale?: "0-4" | "1-10"
}
export const linkChecks = ["bw-link-fit"]
export type EvaluationScope = "article" | "writing" | "link"
export type LinkDecision = {
  mode: "suggested" | "saved" | "skipped"
  kind: "products" | "articles" | "pages"
  anchor: string
}
export type ArticleTiming = {
  requestedAt: number
  draftRequestedAt: number
  draftReadyAt: number
  completedAt?: number
  discoveryMs?: number
  waitMs?: number
  draftMs: number
  wallMs?: number
  cost: {
    search?: number
    ideas: number
    drafting: number
    review: number
    grading: number
    total: number
    partial: boolean
    retries: number
  }
}
export type Job = {
  id: string
  kind: JobKind
  target: string
  title: string
  due: number
  created: number
  state: "waiting" | "queued" | "working" | "done" | "failed" | "missed" | "canceled" | "blocked"
  attempts: number
  finished?: number
  reason?: string
  revision?: string
  article?: string
  proposal?: { before: string; after: string; accepted?: boolean }
  scope?: EvaluationScope
  parent?: string
  link?: LinkDecision
  scores?: Grade[]
  cost?: number
  model?: string
  searchReview?: { charged: number; reused: boolean; partial: boolean; terms: { term: string; action: string }[] }
  timing?: ArticleTiming
  recommendation?: { id: string; reason: string }
  inspiration?: { title: string; url: string }[]
  library?: { title: string; url: string; strength: string; addition: string }[]
  editorial?: {
    examples?: { title: string; need: string; benefit: string }[]
    angles: string[]
    selected?: string
    focus?: string
    promise?: string
    reason?: string
    depth?: string
    outline?: string[]
    feedback?: string[]
    revision?: string
    gaps?: string[]
    firstWords?: number
    finalWords?: number
  }
  draftStage?: "first" | "final"
  comparison?: {
    verdict: "stronger" | "similar" | "weaker" | "unclear"
    title: string
    url: string
    assessment: string
    action: string
  }
  research?: {
    questions: string[]
    references: { title: string; url: string; use: string }[]
    warning?: "partial" | "failed" | "empty" | "limit" | "skipped"
  }
  stage?: string
}
export type BlogFeatures = {
  research?: boolean
  owner: boolean
  ai: boolean
  write: boolean
  handoff?: boolean
  models?: string[]
  publish: boolean
  feeds: boolean
  archive?: boolean
  read: boolean
  products: boolean
}
export type BlogRanking = { domain: string; position: number; title: string; url?: string }
export type BlogTerm = { term: string; volume: number; rankings: BlogRanking[] }
export type SearchRow = { keys: string[]; clicks: number; impressions: number; position: number }
export type BlogReport = {
  start: string
  end: string
  checked?: number
  market?: string
  terms: BlogTerm[]
  search?: SearchRow[]
  queries?: SearchRow[]
  visits?: { path: string; source: string; visits: number; products: number }[]
  sales?: { path: string; orders: number; net: number }[]
  currency?: string
}
export const storeKinds = ["products", "pages", "articles"] as const
export type Workspace = {
  checkedAt?: number
  storeSetupNeeded?: boolean
  shopifySync: boolean
  competitors?: string[]
  keywords?: string[]
  version: number
  features: BlogFeatures
  settings: Preference
  articles: Article[]
  ideas: Idea[]
  jobs: Job[]
  sources: BlogSource[]
}
export type WorkspaceResponse = {
  report?: BlogReport
  workspace: Workspace
  document?: DocBody
  articleId?: string
  revisionId?: string
  results?: Evidence[]
  researchWarning?: "partial" | "failed"
  feed?: string
  inspection?: ArchivePage
  replay?: unknown
  comparison?: string
}
export const activeJob = (job: Job) => job.state === "waiting" || job.state === "queued" || job.state === "working"
export function calendarTime(timestamp: number, zone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(timestamp)
  const field = (name: string) => parts.find((part) => part.type === name)?.value
  return field("year") + "-" + field("month") + "-" + field("day") + "T" + field("hour") + ":" + field("minute")
}
/** A wall time can be missing or repeated at clock changes. Require a choice for a repeated hour. */
export function instants(local: string, zone: string) {
  const nominal = Date.parse(local + "Z")
  if (!Number.isFinite(nominal)) {
    return []
  }
  const matches = new Set<number>()
  for (const shift of [-86400000, 0, 86400000]) {
    const check = nominal + shift
    const offset = Date.parse(calendarTime(check, zone) + "Z") - check
    const instant = nominal - offset
    if (calendarTime(instant, zone) === local) {
      matches.add(instant)
    }
  }
  return [...matches].toSorted((a, b) => a - b)
}
