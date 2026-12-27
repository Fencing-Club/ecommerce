import type { ChartDay, FixedIssue, IgnoredIssue, Issue, PublishRow, summary } from "./issueReport"
import { isRuleId, type RuleId } from "./markupRules"
import type { PageKind, ScriptSource } from "./pageMarkup"
import type { SearchConsoleView } from "./searchConsole"
/**
 * What the Worker's structured data checks API answers and takes, which the Issues page and the Structured data page
 * read. See docs/structured-data-issues.md.
 */
import { isObject } from "./valueGuards"

/** What started a check: the daily run, Check now, staff checking chosen pages, or a theme publish. */
export const checkTriggers = ["scheduled", "manual", "pages", "theme"] as const
export type CheckTrigger = (typeof checkTriggers)[number]

/** Interrupted work belongs to a previous installation. Only these failures need a warning. */
const checkFailures = ["failed", "timeout", "busy", "unreachable"] as const
export const checkStatuses = ["running", "finished", "password", "interrupted", ...checkFailures] as const
export type CheckStatus = (typeof checkStatuses)[number]

export function isCheckFailure(status: CheckStatus): status is (typeof checkFailures)[number] {
  return checkFailures.some((failure) => failure === status)
}

export type CheckState = {
  id: number
  trigger: CheckTrigger
  status: CheckStatus
  startedAt: number
  finishedAt: number | null
  /** Pages the check reads. */
  planned: number
  /** Pages read so far, whatever they gave. */
  done: number
  successful?: number
  /** Pages that didn't load, which keep their last result. */
  unreachable: number
  /** The live theme, when the check read the home page. */
  theme: string | null
  /** Whether a stored password was refused, for the password state. */
  wrongPassword: boolean
  /** When a running check that Shopify asked to slow down reads again, while it waits. */
  resumesAt: number | null
}

/** What a check changed: issues it found that weren't open before, and issues it found fixed. */
export type CheckChanges = { newErrors: number; newWarnings: number; fixed: number }

/** The app embed on the live theme, as the latest check of the home page found it. */
export type EmbedState = {
  on: boolean
  theme: string | null
  /** The live theme's ID, for links to its code editor. */
  themeId: string | null
  /** Whether any check found the embed on before. */
  wasOn: boolean
  /** A theme published since the embed was last found on, which likely turned it off. */
  publishedSince: PublishRow | null
}

export type IssuesView = {
  protectedStore: boolean
  /** The storefront's address, such as https://example.com, which pages' paths sit under. */
  origin: string | null
  running: CheckState | null
  /** The latest check of the whole store that ended. */
  latest: CheckState | null
  /** The latest check of any kind that ended, with what it changed, for the toast when a running check ends. */
  lastEnded: (CheckState & { changes: CheckChanges }) | null
  /** When a check last read pages, so a failed check can say how old the results are. */
  resultsFrom: number | null
  /** When the next daily check starts. */
  nextCheckAt: number
  /** Pages the store has, and how many of each kind, for "38 of 96 products". */
  pageCount: number
  coverage?: {
    oldest: number | null
    outstanding: number
    complete: boolean
    skipped: number
    templates: { name: string; count: number }[]
    unknown: number
  }
  pagesByKind: Partial<Record<PageKind, number>>
  /** The shop's time zone, which days and times are given in. */
  timeZone: string
  embed: EmbedState | null
  summary: ReturnType<typeof summary>
  issues: Issue[]
  fixed: FixedIssue[]
  ignored: IgnoredIssue[]
  chart: { days: ChartDay[]; publishes: PublishRow[]; daysWithResults: number }
  /** The alert settings, whether the store password is saved, and whether alerts can go out: they're sent from the
   * shop's own sending domain once it's verified. */
  settings: AlertSettings & {
    canManage: boolean
    hasPassword: boolean
    sender?: "verified" | "default" | "unavailable"
  }
  /** Google's own view of the store's pages, for a store that connected Search Console. */
  searchConsole: SearchConsoleView
}

export const reportFrequencies = ["daily", "weekly", "monthly"] as const
export type ReportFrequency = (typeof reportFrequencies)[number]
export const defaultReportFrequency: ReportFrequency = "weekly"
export const isReportFrequency = (value: unknown): value is ReportFrequency =>
  reportFrequencies.some((frequency) => frequency === value)
export const emailReportsSection = "email-reports"

/** A null address uses the store's own email. Pausing leaves the schedule intact. */
export type AlertSettings = { alerts: boolean; email: string | null; frequency: ReportFrequency }

/** The few numbers the Structured data page shows in its Issues card. */
export type IssuesSummary = {
  checkedAt: number | null
  checked: number
  /** Whether a check is running, such as the first one after install. */
  running: boolean
  /** Whether checks wait for the storefront password. */
  password: boolean
  errors: { issues: number; pages: number }
  warnings: { issues: number; pages: number }
}

/** The scripts behind one finding, for View code: the page they're on and each script as the page sent it. */
export type FindingCode = {
  page: { path: string; title: string | null; resourceId: string | null }
  /** Each script with the theme file that wrote it, for the theme's. */
  scripts: { source: ScriptSource; body: string; file: string | null }[]
}

/** Why a request to the checks API was refused. */
export const issuesProblems = [
  "running",
  "invalid",
  "wrong-password",
  "permission",
  "authorization",
  "owner",
  "unreachable"
] as const
export type IssuesProblem = (typeof issuesProblems)[number]

export const isIssuesProblem = (value: unknown): value is IssuesProblem =>
  issuesProblems.some((problem) => problem === value)

export const chartRanges = [7, 30, 90] as const
export type ChartRange = (typeof chartRanges)[number]

const isIdList = (value: unknown): value is number[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= 250 &&
  new Set(value).size === value.length &&
  value.every((id) => Number.isSafeInteger(id) && id > 0)

/** A request to check now, or to check chosen pages. */
export function readCheckRequest(body: unknown): { pageIds: number[] | null } | null {
  if (!isObject(body)) {
    return null
  }
  if (body.pageIds === undefined || body.pageIds === null) {
    return { pageIds: null }
  }
  return isIdList(body.pageIds) ? { pageIds: body.pageIds } : null
}

/** A request to ignore an issue on chosen pages, or on every page when `pageIds` is null. */
export function readIgnoreRequest(body: unknown): { rule: RuleId; key: string; pageIds: number[] | null } | null {
  if (!isObject(body) || !isRuleId(body.rule) || typeof body.key !== "string" || body.key.length > 200) {
    return null
  }
  const pageIds = body.pageIds === null || body.pageIds === undefined ? null : body.pageIds
  if (pageIds !== null && !isIdList(pageIds)) {
    return null
  }
  return { rule: body.rule, key: body.key, pageIds }
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Whether an address looks like one an email can go to. */
export const isEmail = (value: string) => value.length <= 254 && emailPattern.test(value)

/** A change to the alert settings. An empty email goes back to the store's own. */
export function readAlertSettings(body: unknown): Partial<AlertSettings> | null {
  if (!isObject(body)) {
    return null
  }
  const settings: Partial<AlertSettings> = {}
  if (body.frequency !== undefined) {
    if (!isReportFrequency(body.frequency)) {
      return null
    }
    settings.frequency = body.frequency
  }
  if (body.alerts !== undefined) {
    if (typeof body.alerts !== "boolean") {
      return null
    }
    settings.alerts = body.alerts
  }
  if (body.email !== undefined) {
    if (body.email !== null && typeof body.email !== "string") {
      return null
    }
    const email = body.email?.trim() ?? ""
    if (email !== "" && !isEmail(email)) {
      return null
    }
    settings.email = email === "" ? null : email
  }
  return Object.keys(settings).length ? settings : null
}

/** The storefront password staff enter, which Merchant Kit uses only to load the store's pages. */
export function readPassword(body: unknown): string | null {
  if (!isObject(body) || typeof body.password !== "string") {
    return null
  }
  const password = body.password.trim()
  return password && password.length <= 100 ? password : null
}
