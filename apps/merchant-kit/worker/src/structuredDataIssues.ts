// What the Issues page and the Structured data page's Issues card read and change: check results, checks, ignores,
// alert settings, the storefront password and the Search Console connection. The admin calls it under
// /api/structured-data. See docs/structured-data-issues.md and docs/search-console.md.
import { and, asc, count, desc, eq, inArray, isNotNull, ne } from "drizzle-orm"
import { nextCheckAt } from "../../shared/checkPlan"
import {
  checkChanges,
  fixedIssues,
  ignoredIssues,
  lastDates,
  localDate,
  openIssues,
  pageResults,
  pagesByResult,
  summary
} from "../../shared/issueReport"
import {
  type ChartRange,
  chartRanges,
  type CheckState,
  type FindingCode,
  type IssuesSummary,
  type IssuesView,
  readAlertSettings,
  readCheckRequest,
  readIgnoreRequest,
  readPassword
} from "../../shared/issuesApi"
import type { PageKind, ScriptSource } from "../../shared/pageMarkup"
import { storefrontSigner } from "./crawlerSignatures"
import { database } from "./db"
import {
  structuredDataChecks as checks,
  structuredDataFindingScripts as findingScripts,
  structuredDataFindings as findings,
  structuredDataIgnores as ignores,
  structuredDataPageChecks as pageChecks,
  structuredDataPages as pages,
  structuredDataScripts as scripts,
  structuredDataSettings as settings
} from "./db/schema"
import { connectTicket, forgetSearchConsole, searchConsoleView } from "./searchConsole"
import type { Env } from "./shopify"
import {
  CheckRunningError,
  NoPagesError,
  openStorefront,
  runningCheck,
  shopSettings,
  startCheck
} from "./structuredDataChecks"
import { reportRows } from "./structuredDataRows"

type CheckRow = typeof checks.$inferSelect

const json = (body: unknown, status = 200) => Response.json(body, { status })
const problem = (error: string, status: number) => json({ error }, status)

/** A check as the admin shows it: how far it got, and what stopped it. */
async function checkState(env: Env, check: CheckRow): Promise<CheckState> {
  const outcomes = await database(env)
    .select({ outcome: pageChecks.outcome, pages: count() })
    .from(pageChecks)
    .where(eq(pageChecks.checkId, check.id))
    .groupBy(pageChecks.outcome)
    .all()
  const of = (outcome: string) => outcomes.find((row) => row.outcome === outcome)?.pages ?? 0
  const planned = outcomes.reduce((total, row) => total + row.pages, 0)
  return {
    id: check.id,
    trigger: check.trigger,
    status: check.status,
    startedAt: check.startedAt.getTime(),
    finishedAt: check.finishedAt?.getTime() ?? null,
    planned,
    done: planned - of("pending"),
    unreachable: of("unreachable"),
    theme: check.themeName,
    wrongPassword: check.wrongPassword,
    resumesAt: check.status === "running" ? (check.resumesAt?.getTime() ?? null) : null
  }
}

/** The shop's first check, started the first time staff look, so results come without waiting for the morning. */
async function firstCheck(env: Env, shop: string, now: number) {
  const any = await database(env).select({ id: checks.id }).from(checks).where(eq(checks.shop, shop)).get()
  if (!any) {
    await startCheck(env, shop, "scheduled", null, now).catch((error: unknown) => {
      if (!(error instanceof CheckRunningError)) {
        throw error
      }
    })
  }
}

const latestWhere = (env: Env, ...filters: Parameters<typeof and>) =>
  database(env)
    .select()
    .from(checks)
    .where(and(...filters))
    .orderBy(desc(checks.startedAt))
    .get()

const wholeStore = inArray(checks.trigger, ["scheduled", "manual"])

/** Everything the Issues page shows, with the chart over the last `range` days. */
export async function issuesView(env: Env, shop: string, range: ChartRange, now = Date.now()): Promise<IssuesView> {
  await firstCheck(env, shop, now)
  const stored = await shopSettings(env, shop)
  const { timeZone } = stored
  const db = database(env)
  const running = await runningCheck(env, shop, now)
  const [latest, lastEnded, lastHome, lastOn, withOrigin, rows] = await Promise.all([
    latestWhere(env, eq(checks.shop, shop), wholeStore, ne(checks.status, "running")),
    db
      .select()
      .from(checks)
      .where(and(eq(checks.shop, shop), ne(checks.status, "running")))
      .orderBy(desc(checks.finishedAt))
      .get(),
    latestWhere(env, eq(checks.shop, shop), isNotNull(checks.embedOn)),
    latestWhere(env, eq(checks.shop, shop), eq(checks.embedOn, true)),
    latestWhere(env, eq(checks.shop, shop), isNotNull(checks.origin)),
    reportRows(env, shop, now)
  ])
  const issues = openIssues(rows.pages, rows.findings, rows.ignores, rows.publishes)
  const results = pageResults(rows.pages, rows.pageChecks, rows.findings, rows.ignores)
  const dates = lastDates(now, range, timeZone)
  const days = pagesByResult(dates, timeZone, rows.pageChecks, rows.findings, rows.ignores)
  const live = rows.pages.filter(({ removedAt }) => removedAt === null)
  const pagesByKind: Partial<Record<PageKind, number>> = {}
  for (const page of live) {
    pagesByKind[page.kind] = (pagesByKind[page.kind] ?? 0) + 1
  }
  const read = rows.pageChecks.filter(({ outcome }) => outcome === "checked").map(({ checkedAt }) => checkedAt)
  const embedOff = lastHome && lastHome.embedOn === false
  const publishedSince = embedOff
    ? rows.publishes.findLast(({ publishedAt }) => publishedAt > (lastOn?.startedAt.getTime() ?? 0))
    : undefined
  const ended = lastEnded && {
    ...(await checkState(env, lastEnded)),
    changes: changeCounts(checkChanges(rows.pages, rows.findings, rows.ignores, lastEnded.startedAt.getTime()))
  }
  return {
    origin: withOrigin?.origin ?? null,
    running: running ? await checkState(env, running) : null,
    latest: latest ? await checkState(env, latest) : null,
    lastEnded: ended ?? null,
    resultsFrom: read.length > 0 ? Math.max(...read) : null,
    nextCheckAt: nextCheckAt(now, timeZone),
    pageCount: live.length,
    pagesByKind,
    timeZone,
    embed: lastHome
      ? {
          on: lastHome.embedOn === true,
          theme: lastHome.themeName,
          themeId: lastHome.themeId,
          wasOn: Boolean(lastOn),
          publishedSince: publishedSince ?? null
        }
      : null,
    summary: summary(results, issues),
    issues,
    fixed: fixedIssues(rows.pages, rows.findings, rows.ignores, rows.publishes, now),
    ignored: ignoredIssues(rows.pages, rows.ignores),
    chart: {
      days,
      publishes: rows.publishes.filter(({ publishedAt }) => dates.includes(localDate(publishedAt, timeZone))),
      daysWithResults: days.filter((each) => each.error + each.warning + each.clean > 0).length
    },
    settings: {
      alerts: stored.alerts,
      email: stored.alertEmail,
      hasPassword: stored.storefrontPassword !== null
    },
    searchConsole: await searchConsoleView(
      env,
      shop,
      { origin: withOrigin?.origin ?? null, pages: rows.pages, findings: rows.findings },
      now
    )
  }
}

const changeCounts = (changes: ReturnType<typeof checkChanges>) => ({
  newErrors: changes.newErrors.length,
  newWarnings: changes.newWarnings.length,
  fixed: changes.fixed
})

/** The few numbers the Structured data page's Issues card shows. */
export async function issuesSummary(env: Env, shop: string, now = Date.now()): Promise<IssuesSummary> {
  await firstCheck(env, shop, now)
  const [running, latest, rows] = await Promise.all([
    runningCheck(env, shop, now),
    latestWhere(env, eq(checks.shop, shop), wholeStore, ne(checks.status, "running")),
    reportRows(env, shop, now)
  ])
  const issues = openIssues(rows.pages, rows.findings, rows.ignores)
  const totals = summary(pageResults(rows.pages, rows.pageChecks, rows.findings, rows.ignores), issues)
  const read = rows.pageChecks.filter(({ outcome }) => outcome === "checked").map(({ checkedAt }) => checkedAt)
  return {
    checkedAt: read.length > 0 ? Math.max(...read) : null,
    checked: totals.checked,
    running: Boolean(running),
    password: !running && latest?.status === "password",
    errors: totals.errors,
    warnings: totals.warnings
  }
}

const scriptSource = (row: { kind: "theme" | "embed" | "app"; app: string | null }): ScriptSource =>
  row.kind === "app" ? { kind: "app", app: row.app ?? "" } : { kind: row.kind }

/** The scripts behind one of the shop's findings, as its page last sent them, or null when it isn't the shop's. */
export async function findingCode(env: Env, shop: string, findingId: number): Promise<FindingCode | null> {
  const db = database(env)
  const found = await db
    .select({ pageId: pages.id, path: pages.path, title: pages.title, resourceId: pages.resourceId })
    .from(findings)
    .innerJoin(pages, eq(pages.id, findings.pageId))
    .where(and(eq(findings.id, findingId), eq(pages.shop, shop)))
    .get()
  if (!found) {
    return null
  }
  const positions = (
    await db
      .select({ position: findingScripts.position })
      .from(findingScripts)
      .where(eq(findingScripts.findingId, findingId))
      .all()
  ).map(({ position }) => position)
  const pageScripts = await db
    .select()
    .from(scripts)
    .where(eq(scripts.pageId, found.pageId))
    .orderBy(asc(scripts.position))
    .all()
  // A finding about something missing, such as no product markup, points at no script: it shows them all.
  const shown = positions.length > 0 ? pageScripts.filter(({ position }) => positions.includes(position)) : pageScripts
  return {
    page: { path: found.path, title: found.title, resourceId: found.resourceId },
    scripts: shown.map((row) => ({ source: scriptSource(row), body: row.body, file: row.file }))
  }
}

const isChartRange = (value: number): value is ChartRange => chartRanges.some((range) => range === value)

async function body(request: Request): Promise<unknown> {
  return request.json().catch(() => null)
}

/** Answers the admin's calls under /api/structured-data. `rest` is the path after it, such as `["ignores", "4"]`. */
export async function structuredDataRoute(request: Request, env: Env, shop: string, url: URL, rest: string[]) {
  const [section, id] = rest
  const db = database(env)
  if (section === "issues" && request.method === "GET") {
    const range = Number(url.searchParams.get("range") ?? 30)
    return json(await issuesView(env, shop, isChartRange(range) ? range : 30))
  }
  if (section === "summary" && request.method === "GET") {
    return json(await issuesSummary(env, shop))
  }
  if (section === "checks" && request.method === "POST") {
    const input = readCheckRequest(await body(request))
    if (!input) {
      return problem("invalid", 400)
    }
    try {
      const checkId = await startCheck(env, shop, input.pageIds ? "pages" : "manual", input.pageIds)
      const started = await db.select().from(checks).where(eq(checks.id, checkId)).get()
      return json(started ? await checkState(env, started) : null)
    } catch (error) {
      if (error instanceof CheckRunningError) {
        return problem("running", 409)
      }
      if (error instanceof NoPagesError) {
        return problem("invalid", 400)
      }
      throw error
    }
  }
  if (section === "ignores" && !id && request.method === "POST") {
    const input = readIgnoreRequest(await body(request))
    if (!input) {
      return problem("invalid", 400)
    }
    const owned = input.pageIds
      ? (
          await db
            .select({ id: pages.id })
            .from(pages)
            .where(and(eq(pages.shop, shop), inArray(pages.id, input.pageIds.slice(0, 90))))
            .all()
        ).map((page) => page.id)
      : [null]
    const ignoredAt = new Date()
    for (const pageId of owned) {
      await db.insert(ignores).values({
        shop,
        rule: input.rule,
        sourceKey: input.key,
        pageId,
        ignoredBy: input.ignoredBy,
        ignoredAt
      })
    }
    return new Response(null, { status: 204 })
  }
  if (section === "ignores" && id && request.method === "DELETE") {
    const ignoreId = Number(id)
    if (Number.isSafeInteger(ignoreId)) {
      await db.delete(ignores).where(and(eq(ignores.id, ignoreId), eq(ignores.shop, shop)))
    }
    return new Response(null, { status: 204 })
  }
  if (section === "settings" && request.method === "PUT") {
    const input = readAlertSettings(await body(request))
    if (!input) {
      return problem("invalid", 400)
    }
    await shopSettings(env, shop)
    await db
      .update(settings)
      .set({
        ...(input.alerts === undefined ? {} : { alerts: input.alerts }),
        ...(input.email === undefined ? {} : { alertEmail: input.email })
      })
      .where(eq(settings.shop, shop))
    return new Response(null, { status: 204 })
  }
  if (section === "password" && request.method === "PUT") {
    const password = readPassword(await body(request))
    if (!password) {
      return problem("invalid", 400)
    }
    const access = await openStorefront(shop, password, await storefrontSigner(env, shop))
    if (access.status === "password") {
      return problem("wrong-password", 400)
    }
    // A busy store couldn't say whether the password works, so staff try again as for one that didn't answer.
    if (access.status === "unreachable" || access.status === "busy") {
      return problem("unreachable", 502)
    }
    await shopSettings(env, shop)
    await db.update(settings).set({ storefrontPassword: password }).where(eq(settings.shop, shop))
    try {
      const checkId = await startCheck(env, shop, "manual")
      const started = await db.select().from(checks).where(eq(checks.id, checkId)).get()
      return json(started ? await checkState(env, started) : null)
    } catch (error) {
      if (error instanceof CheckRunningError) {
        return problem("running", 409)
      }
      throw error
    }
  }
  if (section === "search-console" && request.method === "POST") {
    return json({ url: await connectTicket(env, shop) })
  }
  if (section === "search-console" && request.method === "DELETE") {
    await forgetSearchConsole(env, shop)
    return new Response(null, { status: 204 })
  }
  if (section === "code" && request.method === "GET") {
    const findingId = Number(url.searchParams.get("finding"))
    const code = Number.isSafeInteger(findingId) ? await findingCode(env, shop, findingId) : null
    return code ? json(code) : new Response(null, { status: 404 })
  }
  return new Response(null, { status: 404 })
}
