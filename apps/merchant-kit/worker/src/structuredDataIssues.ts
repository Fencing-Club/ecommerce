// What the Issues page and the Structured data page's Issues card read and change: check results, checks, ignores,
// alert settings, the storefront password and the Search Console connection. The admin calls it under
// /api/structured-data. See docs/structured-data-issues.md and docs/search-console.md.
import { and, asc, count, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm"
import { request as queryShopify } from "../../shared/adminApi"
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
import { scriptEvidence, type PageKind, type ScriptSource } from "../../shared/pageMarkup"
import { completeFacts, FactsChangedError, syncStoreFacts } from "../../shared/storeFactsSync"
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
import { coverageEvidence, googleRoute } from "./googleComparisons"
import { cancelSelection } from "./googleGrants"
import { coverageVariant } from "./merchantComparison"
import { connectTicket, forgetSearchConsole, searchConsoleView, storefrontOrigin } from "./searchConsole"
import { shopSender } from "./sender"
import { adminQuery, type Env, installedAfter } from "./shopify"
import { exchangeStaffToken } from "./staffSession"
import { checkStorefront, coverageReader } from "./storefront"
import {
  CheckRunningError,
  CheckQueueError,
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
    successful: of("checked"),
    unreachable: of("unreachable"),
    theme: check.themeName,
    wrongPassword: check.wrongPassword,
    resumesAt: check.status === "running" ? (check.resumesAt?.getTime() ?? null) : null
  }
}

/** An authorized first visit after interruption starts a new plan without scheduling a report. */
async function firstCheck(env: Env, shop: string, now: number) {
  const last = await latestWhere(env, eq(checks.shop, shop))
  // Older installations recorded interruptions as generic failures. Never retry a current failure on every read.
  if (
    last &&
    last.status !== "interrupted" &&
    !(last.status === "failed" && (await installedAfter(env, shop, last.startedAt.getTime())))
  ) {
    return
  }
  try {
    await startCheck(env, shop, last ? "manual" : "scheduled", null, now, last ? { id: last.id, origin: null } : null)
  } catch (error) {
    // A failed queue submission already has a terminal status. Keep the last good results accessible.
    if (!(error instanceof CheckRunningError || error instanceof CheckQueueError)) {
      throw error
    }
  }
}

const latestWhere = (env: Env, ...filters: Parameters<typeof and>) =>
  database(env)
    .select()
    .from(checks)
    .where(and(...filters))
    .orderBy(desc(checks.startedAt), desc(checks.id))
    .get()

const wholeStore = inArray(checks.trigger, ["scheduled", "manual"])

/** Everything the Issues page shows, with the chart over the last `range` days. */
async function issuesView(
  env: Env,
  shop: string,
  range: ChartRange,
  canManage: boolean,
  now = Date.now()
): Promise<IssuesView> {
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
  const success = live.flatMap((p) => (p.lastCheckedAt ? [p.lastCheckedAt] : []))
  const templates = new Map<string, number>()
  for (const page of live) {
    if (page.template && page.lastCheckedAt) {
      templates.set(page.template, (templates.get(page.template) ?? 0) + 1)
    }
  }
  const sender = await shopSender(env, shop)
  const fallbackSender = env.DEFAULT_SENDER ? "default" : "unavailable"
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
    protectedStore: Boolean(stored.storefrontPassword) || latest?.status === "password",
    running: running ? await checkState(env, running) : null,
    latest: latest ? await checkState(env, latest) : null,
    lastEnded: ended ?? null,
    resultsFrom: success.length ? success.reduce((a, b) => Math.max(a, b)) : null,
    coverage: {
      oldest: success.length ? success.reduce((a, b) => Math.min(a, b)) : null,
      outstanding: live.length - success.length,
      skipped: latest?.discovery?.skipped ?? 0,
      complete: latest?.discovery?.complete === true,
      templates: [...templates].map(([name, count]) => ({ name, count })),
      unknown: live.filter((page) => page.lastCheckedAt && !page.template).length
    },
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
      frequency: stored.alertFrequency,
      sender: sender?.verified ? "verified" : fallbackSender,
      canManage,
      email: canManage ? stored.alertEmail : null,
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

const scriptSource = (row: { kind: "theme" | "embed" | "app" | "unknown"; app: string | null }): ScriptSource =>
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
    scripts: shown.map((row) => ({ source: scriptSource(row), body: scriptEvidence(row.body), file: row.file }))
  }
}

const isChartRange = (value: number): value is ChartRange => chartRanges.some((range) => range === value)

async function body(request: Request): Promise<unknown> {
  return request.json().catch(() => null)
}

type Caller = { shop: string; idToken: string }

/** handleApi already checked the signed session. Verify current staff access once per request, before
 * reading any saved evidence, using protected storefront access or starting even an implicit first check. */
export async function structuredDataRoute(request: Request, env: Env, caller: Caller, url: URL, rest: string[]) {
  const [section, id] = rest
  const { shop } = caller
  if (section === "facts" && request.method === "PUT") {
    return saveFacts(request, env, caller)
  }
  const staff = await staffAccess(env, caller)
  if (staff instanceof Response) {
    return staff
  }
  if (!staff.themes) {
    return problem("permission", 403)
  }
  if (section === "google") {
    return googleRoute(request, env, shop, staff, id, url)
  }
  if ((section === "search-console" || section === "settings") && !staff.owner) {
    return problem("owner", 403)
  }
  if (section === "storefront-check" && request.method === "POST") {
    return json(await checkStorefront(env, shop))
  }
  if (section === "coverage" && request.method === "POST") {
    const input = await body(request)
    if (!input || typeof input !== "object" || !("path" in input) || typeof input.path !== "string") {
      return problem("invalid", 400)
    }
    const inspect = coverageReader(env, shop)
    const report = await inspect(input.path, "render" in input && input.render === true).catch(() => "unreachable")
    if (!report) {
      return problem("invalid", 400)
    }
    if (typeof report === "string") {
      return Response.json({ error: report }, { status: 503 })
    }
    if (staff.products) {
      await coverageVariant(adminQuery(shop, staff.token), report).catch(() => undefined)
    }
    report.google = await coverageEvidence(env, shop, staff.products, report).catch(() => undefined)
    return Response.json(report, { headers: { "cache-control": "no-store" } })
  }
  const db = database(env)
  if (section === "issues" && request.method === "GET") {
    const range = Number(url.searchParams.get("range") ?? 30)
    return json(await issuesView(env, shop, isChartRange(range) ? range : 30, staff.owner))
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
      if (error instanceof CheckQueueError) {
        return problem("unavailable", 503)
      }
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
    const staffMember = await queryShopify<{ currentStaffMember: { name: string } | null }>(
      adminQuery(shop, staff.token),
      "query IssuesStaff { currentStaffMember { name } }"
    ).catch(() => null)
    const ignoredBy = staffMember?.currentStaffMember?.name?.trim().slice(0, 100) ?? ""
    // A single statement keeps multi-page ignores atomic and idempotent even when a response is lost.
    // json_each avoids D1's bound variable limit. Never apply only the subset belonging to this shop.
    const targets = JSON.stringify(input.pageIds ?? [null])
    const owned = await db
      .select({ id: pages.id })
      .from(pages)
      .where(and(eq(pages.shop, shop), sql`${pages.id} in (select value from json_each(${targets}))`))
      .all()
    if (input.pageIds && owned.length !== input.pageIds.length) {
      return problem("invalid", 400)
    }
    await db.run(sql`insert into structured_data_ignores (shop,rule,source_key,page_id,ignored_by,ignored_at)
      select ${shop},${input.rule},${input.key},target.value,${ignoredBy},${Date.now()}
      from json_each(${targets}) as target
      where not exists (
        select 1 from structured_data_ignores as prior
        where prior.shop=${shop} and prior.rule=${input.rule} and prior.source_key=${input.key}
        and prior.page_id is target.value
      )`)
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
        ...(input.frequency === undefined ? {} : { alertFrequency: input.frequency }),
        ...(input.email === undefined ? {} : { alertEmail: input.email })
      })
      .where(eq(settings.shop, shop))
    return new Response(null, { status: 204 })
  }
  if (section === "password" && request.method === "DELETE") {
    await db.update(settings).set({ storefrontPassword: null, passwordOrigin: null }).where(eq(settings.shop, shop))
    return new Response(null, { status: 204 })
  }
  if (section === "password" && request.method === "PUT") {
    const password = readPassword(await body(request))
    if (!password) {
      return problem("invalid", 400)
    }
    const primary = await storefrontOrigin(env, shop)
    if (!primary) {
      return problem("unreachable", 502)
    }
    const access = await openStorefront(
      shop,
      password,
      await storefrontSigner(env, shop),
      undefined,
      new URL(primary).origin
    )
    if (access.status === "password") {
      return problem("wrong-password", 400)
    }
    // A busy store couldn't say whether the password works, so staff try again as for one that didn't answer.
    if (access.status === "unreachable" || access.status === "busy") {
      return problem("unreachable", 502)
    }
    await shopSettings(env, shop)
    if (!access.storefront.cookie) {
      return problem("invalid", 400)
    }
    await db
      .update(settings)
      .set({ storefrontPassword: password, passwordOrigin: access.storefront.origin })
      .where(eq(settings.shop, shop))
    try {
      const checkId = await startCheck(env, shop, "manual")
      const started = await db.select().from(checks).where(eq(checks.id, checkId)).get()
      return json(started ? await checkState(env, started) : null)
    } catch (error) {
      if (error instanceof CheckQueueError) {
        return problem("unavailable", 503)
      }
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
    await cancelSelection(env, shop, "search")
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

/** Write through the viewing staff member's permissions. Never put an online token in the shop's offline cache. */
async function saveFacts(request: Request, env: Env, caller: Caller) {
  const { shop } = caller
  const input: unknown = await body(request)
  if (!input || typeof input !== "object" || !("original" in input) || !("entered" in input)) {
    return problem("invalid", 400)
  }
  const original = completeFacts(input.original)
  const entered = completeFacts(input.entered)
  if (!entered || !original) {
    return problem("invalid", 400)
  }
  const policy = entered.returns
  if (policy && policy.window !== "none" && (!policy.methods.length || !policy.refunds.length)) {
    return problem("invalid", 400)
  }
  const staff = await staffAccess(env, caller)
  if (staff instanceof Response) {
    return staff
  }
  if (!staff.shipping || ("review" in input && input.review && !staff.themes)) {
    return problem("permission", 403)
  }
  if ("review" in input && input.review) {
    const check = await checkStorefront(env, shop)
    if (
      check.status !== "checked" ||
      !check.active ||
      check.home ||
      typeof input.review !== "object" ||
      !("url" in input.review) ||
      input.review.url !== check.origin
    ) {
      return problem("changed", 409)
    }
  }
  try {
    return json(
      await syncStoreFacts(adminQuery(shop, staff.token), {
        entered,
        original,
        review: "review" in input ? input.review : undefined
      })
    )
  } catch (error) {
    if (error instanceof FactsChangedError) {
      return problem("changed", 409)
    }
    throw error
  }
}

async function staffAccess(env: Env, caller: Caller) {
  const session = await exchangeStaffToken(env, caller)
  if (session.status === "unavailable") {
    return problem("authorization", 503)
  }
  if (session.status !== "ok" || !session.scopes) {
    return problem("authorization", 403)
  }
  return {
    token: session.token,
    products: session.scopes.has("read_products") || session.scopes.has("write_products"),
    themes: session.scopes.has("read_themes") || session.scopes.has("write_themes"),
    shipping: session.scopes.has("read_shipping") || session.scopes.has("write_shipping"),
    owner: session.user?.owner === true
  }
}
