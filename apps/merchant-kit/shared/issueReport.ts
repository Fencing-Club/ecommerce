/**
 * The Issues page's view of the stored check results: open issues grouped by rule and source, what's fixed and
 * ignored, each page's result, and pages by result per day for the chart. The Worker reads the rows from D1 and builds
 * the report here, so the rules for counting live in one place with their tests. See docs/structured-data-issues.md.
 */
import { markupRules, type RuleId, type Severity } from "./markupRules"
import type { PageKind } from "./pageMarkup"

/** A page the checks know. A page that's gone, such as a deleted product, has the time it went. */
export type PageRow = {
  id: number
  kind: PageKind
  path: string
  title: string | null
  image: string | null
  /** The Shopify resource's ID, such as a product's, which the admin links to. */
  resourceId: string | null
  template?: string | null
  lastCheckedAt?: number | null
  removedAt: number | null
}

/** One page's result in one check. A page that didn't load keeps its last result; one that's gone leaves the counts. */
export type PageCheckRow = { pageId: number; checkedAt: number; outcome: "checked" | "unreachable" | "gone" }

/** One source of a finding, and the value it gave, such as a price, when the value is the point. */
export type SourceRow = {
  kind: "theme" | "embed" | "app" | "unknown"
  app: string | null
  value: string | null
  currency: string | null
}

/**
 * A rule broken on a page, from the check that first found it until the check that found it fixed. `key` names its
 * sources, such as `theme`, and issues group by rule and key.
 */
export type FindingRow = {
  id: number
  pageId: number
  rule: RuleId
  key: string
  openedAt: number
  closedAt: number | null
  sources: SourceRow[]
  /** The theme files that wrote the scripts the finding is about, when the check found them. */
  files: string[]
}

/** Staff's choice to stop seeing an issue on one page, or on every page when `pageId` is null. */
export type IgnoreRow = {
  id: number
  rule: RuleId
  key: string
  pageId: number | null
  ignoredBy: string
  ignoredAt: number
}

export type PublishRow = { themeName: string; publishedAt: number }

export type IssuePage = Pick<PageRow, "kind" | "path" | "title" | "image" | "resourceId"> & {
  pageId: number
  findingId: number
  sources: SourceRow[]
}

export type Issue = {
  rule: RuleId
  key: string
  severity: Severity
  sources: SourceRow[]
  /** The theme files behind the issue on any of its pages, each once. */
  files: string[]
  firstFoundAt: number
  pages: IssuePage[]
  /** The theme published just before the issue was first found, which likely caused it. */
  since: PublishRow | undefined
}

export type FixedIssue = {
  rule: RuleId
  key: string
  severity: Severity
  foundAt: number
  fixedAt: number
  pages: IssuePage[]
  /** The theme published between the issue's last sighting and its fix, which likely fixed it. */
  fixedWith: PublishRow | undefined
}

export type IgnoredIssue = IgnoreRow & { page: Pick<PageRow, "kind" | "path" | "title"> | undefined }

export type Result = Exclude<Severity, "info"> | "clean"

const day = 24 * 60 * 60 * 1000

/** How long fixed issues stay in their group. */
export const fixedDays = 30

const rank: Record<Result | Severity, number> = { clean: 0, info: 0, warning: 1, error: 2 }

const isIgnored = (ignores: readonly IgnoreRow[], finding: Pick<FindingRow, "rule" | "key" | "pageId">) =>
  ignores.some(
    ({ rule, key, pageId }) =>
      rule === finding.rule && key === finding.key && (pageId === null || pageId === finding.pageId)
  )

const issueId = ({ rule, key }: { rule: RuleId; key: string }) => `${rule} ${key}`

/** The worst result among findings, or clean without any. */
function worst(findings: readonly Pick<FindingRow, "rule">[]): Result {
  let result: Result = "clean"
  for (const { rule } of findings) {
    const severity = markupRules[rule].severity
    if (severity !== "info" && rank[severity] > rank[result]) {
      result = severity
    }
  }
  return result
}

const openAt = (finding: FindingRow, time: number) =>
  finding.openedAt <= time && (finding.closedAt === null || finding.closedAt > time)

function byPage<Row extends { pageId: number }>(rows: readonly Row[]) {
  const grouped = new Map<number, Row[]>()
  for (const row of rows) {
    grouped.set(row.pageId, [...(grouped.get(row.pageId) ?? []), row])
  }
  return grouped
}

const issuePage = (page: PageRow, finding: FindingRow): IssuePage => ({
  pageId: page.id,
  findingId: finding.id,
  kind: page.kind,
  path: page.path,
  title: page.title,
  image: page.image,
  resourceId: page.resourceId,
  sources: finding.sources
})

/** Issues, worst first, then by how many pages they're on. */
const order = <Item extends { severity: Severity; pages: unknown[] }>(items: Item[]) =>
  items.sort((a, b) => rank[b.severity] - rank[a.severity] || b.pages.length - a.pages.length)

/** The latest publish at or before a time, within a day of it. */
const publishedJustBefore = (publishes: readonly PublishRow[], time: number, after = time - day) =>
  publishes
    .filter(({ publishedAt }) => publishedAt <= time && publishedAt > after)
    .reduce<PublishRow | undefined>(
      (latest, each) => (!latest || each.publishedAt > latest.publishedAt ? each : latest),
      undefined
    )

/** Open findings on pages still in the store, as issues grouped by rule and source, leaving out ignored ones. */
export function openIssues(
  pages: readonly PageRow[],
  findings: readonly FindingRow[],
  ignores: readonly IgnoreRow[],
  publishes: readonly PublishRow[] = []
): Issue[] {
  const live = new Map(pages.filter(({ removedAt }) => removedAt === null).map((page) => [page.id, page]))
  const issues = new Map<string, Issue>()
  for (const finding of findings) {
    const page = live.get(finding.pageId)
    if (!page || finding.closedAt !== null || isIgnored(ignores, finding)) {
      continue
    }
    const id = issueId(finding)
    const issue = issues.get(id) ?? {
      rule: finding.rule,
      key: finding.key,
      severity: markupRules[finding.rule].severity,
      sources: finding.sources,
      files: [],
      firstFoundAt: finding.openedAt,
      pages: [],
      since: undefined
    }
    issue.files = [...new Set([...issue.files, ...finding.files])]
    issue.firstFoundAt = Math.min(issue.firstFoundAt, finding.openedAt)
    issue.pages.push(issuePage(page, finding))
    issues.set(id, issue)
  }
  return order(
    [...issues.values()].map((issue) => ({ ...issue, since: publishedJustBefore(publishes, issue.firstFoundAt) }))
  )
}

/** Issues fixed on every page in the last 30 days, newest first. */
export function fixedIssues(
  pages: readonly PageRow[],
  findings: readonly FindingRow[],
  ignores: readonly IgnoreRow[],
  publishes: readonly PublishRow[],
  now: number
): FixedIssue[] {
  const known = new Map(pages.map((page) => [page.id, page]))
  const stillOpen = new Set(openIssues(pages, findings, ignores).map(issueId))
  const fixed = new Map<string, FixedIssue>()
  for (const finding of findings) {
    const page = known.get(finding.pageId)
    const id = issueId(finding)
    if (
      !page ||
      markupRules[finding.rule].severity === "info" ||
      finding.closedAt === null ||
      finding.closedAt < now - fixedDays * day ||
      stillOpen.has(id)
    ) {
      continue
    }
    const issue = fixed.get(id) ?? {
      rule: finding.rule,
      key: finding.key,
      severity: markupRules[finding.rule].severity,
      foundAt: finding.openedAt,
      fixedAt: finding.closedAt,
      pages: [],
      fixedWith: undefined
    }
    issue.foundAt = Math.min(issue.foundAt, finding.openedAt)
    issue.fixedAt = Math.max(issue.fixedAt, finding.closedAt)
    issue.pages.push(issuePage(page, finding))
    fixed.set(id, issue)
  }
  return [...fixed.values()]
    .map((issue) => ({ ...issue, fixedWith: publishedJustBefore(publishes, issue.fixedAt, issue.foundAt) }))
    .sort((a, b) => b.fixedAt - a.fixedAt)
}

/** What staff ignored, newest first, with the page an ignore is for. */
export function ignoredIssues(pages: readonly PageRow[], ignores: readonly IgnoreRow[]): IgnoredIssue[] {
  const known = new Map(pages.map((page) => [page.id, page]))
  return ignores
    .map((ignore) => {
      const page = ignore.pageId === null ? undefined : known.get(ignore.pageId)
      return { ...ignore, page: page && { kind: page.kind, path: page.path, title: page.title } }
    })
    .sort((a, b) => b.ignoredAt - a.ignoredAt)
}

/**
 * Each page's result from its latest check, leaving out pages never read and pages that are gone. Ignored findings
 * don't count.
 */
export function pageResults(
  pages: readonly PageRow[],
  checks: readonly PageCheckRow[],
  findings: readonly FindingRow[],
  ignores: readonly IgnoreRow[]
): Map<number, Result> {
  const results = new Map<number, Result>()
  const latest = new Map<number, PageCheckRow>()
  for (const check of checks) {
    const found = latest.get(check.pageId)
    if (check.outcome !== "unreachable" && (!found || check.checkedAt > found.checkedAt)) {
      latest.set(check.pageId, check)
    }
  }
  const findingsByPage = byPage(findings.filter((finding) => !isIgnored(ignores, finding)))
  for (const page of pages) {
    const check = latest.get(page.id)
    if (page.removedAt === null && check?.outcome === "checked") {
      results.set(
        page.id,
        worst((findingsByPage.get(page.id) ?? []).filter((finding) => openAt(finding, check.checkedAt)))
      )
    }
  }
  return results
}

/** The pages with errors, those with warnings only and those without issues, and how many issues of each kind. */
export function summary(results: ReadonlyMap<number, Result>, issues: readonly Issue[]) {
  const pages = (result: Result) => [...results.values()].filter((each) => each === result).length
  const count = (severity: Severity) => issues.filter((issue) => issue.severity === severity).length
  return {
    errors: { pages: pages("error"), issues: count("error") },
    warnings: { pages: pages("warning"), issues: count("warning") },
    clean: pages("clean"),
    checked: results.size
  }
}

/** A date as `YYYY-MM-DD` in a time zone. */
export function localDate(time: number, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(time)
}

/** The last `count` dates in a time zone, oldest first, ending with today. */
export function lastDates(now: number, count: number, timeZone: string) {
  const [year = 0, month = 1, date = 1] = localDate(now, timeZone).split("-").map(Number)
  return Array.from({ length: count }, (_, index) =>
    new Date(Date.UTC(year, month - 1, date - (count - 1 - index))).toISOString().slice(0, 10)
  )
}

/** One day of the chart: pages by their result at the end of that day, and how many got better that day. */
export type ChartDay = { date: string; error: number; warning: number; clean: number; fixed: number }

/**
 * Pages by result at the end of each day, in the shop's time zone. Each page counts once, by its latest result so far,
 * carried forward from the day it was read, so a day never counts more pages than the store has. A page that's gone
 * stops counting; one that didn't load keeps its last result.
 */
export function pagesByResult(
  dates: readonly string[],
  timeZone: string,
  checks: readonly PageCheckRow[],
  findings: readonly FindingRow[],
  ignores: readonly IgnoreRow[]
): ChartDay[] {
  const findingsByPage = byPage(findings.filter((finding) => !isIgnored(ignores, finding)))
  const timeline = checks
    .filter(({ outcome }) => outcome !== "unreachable")
    .map((check) => ({ ...check, date: localDate(check.checkedAt, timeZone) }))
    .sort((a, b) => a.checkedAt - b.checkedAt)
  const current = new Map<number, Result | null>()
  let next = 0
  return dates.map((date) => {
    const before = new Map(current)
    while (next < timeline.length && (timeline[next]?.date ?? "") <= date) {
      const check = timeline[next]
      next += 1
      if (!check) {
        continue
      }
      current.set(
        check.pageId,
        check.outcome === "gone"
          ? null
          : worst((findingsByPage.get(check.pageId) ?? []).filter((finding) => openAt(finding, check.checkedAt)))
      )
    }
    const counts = { error: 0, warning: 0, clean: 0 }
    let fixed = 0
    for (const [pageId, result] of current) {
      if (result === null) {
        continue
      }
      counts[result] += 1
      const was = before.get(pageId)
      if (was && rank[result] < rank[was]) {
        fixed += 1
      }
    }
    return { date, ...counts, fixed }
  })
}

/** What a check changed: issues it found that weren't open before it, and issues open before it that it fixed. */
export function checkChanges(
  pages: readonly PageRow[],
  findings: readonly FindingRow[],
  ignores: readonly IgnoreRow[],
  startedAt: number
) {
  const openBefore = (finding: FindingRow) => openAt(finding, startedAt - 1)
  const before = new Set(
    openIssues(
      pages,
      findings
        .filter((finding) => openBefore(finding) && markupRules[finding.rule].severity !== "info")
        .map((finding) => ({ ...finding, closedAt: null })),
      ignores
    ).map(issueId)
  )
  const after = openIssues(pages, findings, ignores)
  const afterIds = new Set(after.map(issueId))
  return {
    newErrors: after.filter((issue) => issue.severity === "error" && !before.has(issueId(issue))),
    newWarnings: after.filter((issue) => issue.severity === "warning" && !before.has(issueId(issue))),
    fixed: [...before].filter((id) => !afterIds.has(id)).length
  }
}
