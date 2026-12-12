// A shop's structured data check results as the report logic in shared/issueReport.ts takes them: its pages, each
// read of a page, its findings with what each source sent and the theme files behind them, its ignores and its theme
// publishes, kept for 90 days. See docs/structured-data-issues.md.
import { and, asc, eq, gt, inArray, isNotNull, isNull, ne, or } from "drizzle-orm"
import type { FindingRow, IgnoreRow, PageCheckRow, PageRow, PublishRow, SourceRow } from "../../shared/issueReport"
import { isRuleId } from "../../shared/markupRules"
import { database } from "./db"
import {
  structuredDataChecks as checks,
  structuredDataFindingScripts as findingScripts,
  structuredDataFindings as findings,
  structuredDataFindingSources as findingSources,
  structuredDataIgnores as ignores,
  structuredDataPageChecks as pageChecks,
  structuredDataPages as pages,
  structuredDataScripts as scripts,
  structuredDataThemePublishes as publishes
} from "./db/schema"
import type { Env } from "./shopify"

const day = 24 * 60 * 60 * 1000

/** D1 binds at most 100 values to one query, so long lists go in parts. */
const chunks = <Item>(items: readonly Item[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size))

export type ReportRows = {
  pages: PageRow[]
  pageChecks: PageCheckRow[]
  findings: FindingRow[]
  ignores: IgnoreRow[]
  publishes: PublishRow[]
}

/** Everything the report logic reads for a shop: open findings, and those closed in the last 90 days. */
export async function reportRows(env: Env, shop: string, now: number): Promise<ReportRows> {
  const db = database(env)
  const since = new Date(now - 90 * day)
  const [pageRows, checkRows, findingRows, ignoreRows, publishRows] = await Promise.all([
    db.select().from(pages).where(eq(pages.shop, shop)).all(),
    db
      .select({ pageId: pageChecks.pageId, checkedAt: pageChecks.checkedAt, outcome: pageChecks.outcome })
      .from(pageChecks)
      .innerJoin(checks, eq(checks.id, pageChecks.checkId))
      .where(and(eq(checks.shop, shop), ne(pageChecks.outcome, "pending")))
      .all(),
    db
      .select({
        id: findings.id,
        pageId: findings.pageId,
        rule: findings.rule,
        key: findings.sourceKey,
        openedAt: findings.openedAt,
        closedAt: findings.closedAt
      })
      .from(findings)
      .innerJoin(pages, eq(pages.id, findings.pageId))
      .where(and(eq(pages.shop, shop), or(isNull(findings.closedAt), gt(findings.closedAt, since))))
      .all(),
    db.select().from(ignores).where(eq(ignores.shop, shop)).all(),
    db.select().from(publishes).where(eq(publishes.shop, shop)).orderBy(asc(publishes.publishedAt)).all()
  ])
  const sources = new Map<number, SourceRow[]>()
  for (const part of chunks(
    findingRows.map(({ id }) => id),
    90
  )) {
    const rows = await db
      .select()
      .from(findingSources)
      .where(inArray(findingSources.findingId, part))
      .orderBy(asc(findingSources.findingId), asc(findingSources.position))
      .all()
    for (const row of rows) {
      sources.set(row.findingId, [
        ...(sources.get(row.findingId) ?? []),
        { kind: row.kind, app: row.app, value: row.value, currency: row.currency }
      ])
    }
  }
  const files = new Map<number, string[]>()
  for (const part of chunks(
    findingRows.map(({ id }) => id),
    90
  )) {
    const rows = await db
      .select({ findingId: findingScripts.findingId, file: scripts.file })
      .from(findingScripts)
      .innerJoin(findings, eq(findings.id, findingScripts.findingId))
      .innerJoin(scripts, and(eq(scripts.pageId, findings.pageId), eq(scripts.position, findingScripts.position)))
      .where(and(inArray(findingScripts.findingId, part), isNotNull(scripts.file)))
      .orderBy(asc(findingScripts.findingId), asc(findingScripts.position))
      .all()
    for (const { findingId, file } of rows) {
      const known = files.get(findingId) ?? []
      if (file && !known.includes(file)) {
        files.set(findingId, [...known, file])
      }
    }
  }
  return {
    pages: pageRows.map((page) => ({
      id: page.id,
      kind: page.kind,
      path: page.path,
      title: page.title,
      image: page.imageUrl,
      resourceId: page.resourceId,
      removedAt: page.removedAt?.getTime() ?? null
    })),
    pageChecks: checkRows.flatMap(({ pageId, checkedAt, outcome }) =>
      checkedAt && outcome !== "pending" ? [{ pageId, checkedAt: checkedAt.getTime(), outcome }] : []
    ),
    findings: findingRows.flatMap((row) => {
      const { rule } = row
      return isRuleId(rule)
        ? [
            {
              id: row.id,
              pageId: row.pageId,
              rule,
              key: row.key,
              openedAt: row.openedAt.getTime(),
              closedAt: row.closedAt?.getTime() ?? null,
              sources: sources.get(row.id) ?? [],
              files: files.get(row.id) ?? []
            }
          ]
        : []
    }),
    ignores: ignoreRows.flatMap((row) => {
      const { rule } = row
      return isRuleId(rule)
        ? [
            {
              id: row.id,
              rule,
              key: row.sourceKey,
              pageId: row.pageId,
              ignoredBy: row.ignoredBy,
              ignoredAt: row.ignoredAt.getTime()
            }
          ]
        : []
    }),
    publishes: publishRows.map((row) => ({ themeName: row.themeName, publishedAt: row.publishedAt.getTime() }))
  }
}
