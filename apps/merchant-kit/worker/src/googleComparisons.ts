import { and, desc, eq, isNotNull, isNull } from "drizzle-orm"
import type { GoogleOverview, InspectedPage } from "../../shared/googleComparisons"
import { isRuleId } from "../../shared/markupRules"
import { productPath } from "../../shared/merchantListing"
import { searchScope } from "../../shared/searchConsole"
import type { CoverageReport } from "../../shared/structuredDataCoverage"
import { isRecord } from "../../shared/valueGuards"
import { database } from "./db"
import {
  structuredDataPages as pages,
  structuredDataFindings as findings,
  searchConsoleConnections as connections,
  structuredDataChecks as checks
} from "./db/schema"
import { GoogleAccessLostError, GoogleError } from "./google"
import { cancelSelection } from "./googleGrants"
import { beginSetup, chooseGoogle } from "./googleSetup"
import { merchantClient } from "./merchantApi"
import { forgetMerchant, merchantAccount, merchantPage, merchantView, startMerchantRefresh } from "./merchantSync"
import {
  forgetSearchConsole,
  refreshSearchConsole,
  searchConsoleView,
  shopInspections,
  storefrontOrigin
} from "./searchConsole"
import type { Env } from "./shopify"
import { shopSettings, startCheck, CheckRunningError } from "./structuredDataChecks"

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "cache-control": "no-store" } })
const fail = (error: string, status: number) => json({ error }, status)
type Rights = { owner: boolean; products: boolean }

async function comparisons(env: Env, shop: string, rights: Rights): Promise<GoogleOverview> {
  const db = database(env)
  const [merchant, settings, last] = await Promise.all([
    rights.products ? merchantView(env, shop) : { status: "disabled" as const },
    shopSettings(env, shop),
    db
      .select({ origin: checks.origin })
      .from(checks)
      .where(and(eq(checks.shop, shop), isNotNull(checks.origin)))
      .orderBy(desc(checks.startedAt))
      .get()
  ])
  const origin = last?.origin ?? null
  const search = await searchConsoleView(env, shop, { origin, pages: [], findings: [] })
  const result: GoogleOverview = {
    merchant,
    owner: rights.owner,
    frequency: settings.alerts ? settings.alertFrequency : null,
    search,
    pages: []
  }
  if (search.status !== "connected" || !search.scope || !origin || searchScope(origin) !== search.scope) {
    return result
  }
  const live = await db
    .select({ id: pages.id, path: pages.path, title: pages.title, image: pages.imageUrl, checked: pages.lastCheckedAt })
    .from(pages)
    .where(and(eq(pages.shop, shop), isNull(pages.removedAt)))
    .orderBy(pages.path)
    .all()
  const scoped = live.filter((p) => new URL(p.path, origin).href.startsWith(search.scope ?? ""))
  const [inspections, open] = await Promise.all([
    shopInspections(
      env,
      scoped.map((p) => p.id),
      search.scope
    ),
    db
      .select({ page: findings.pageId, rule: findings.rule })
      .from(findings)
      .innerJoin(pages, eq(pages.id, findings.pageId))
      .where(and(eq(pages.shop, shop), isNull(findings.closedAt)))
      .all()
  ])
  const byPage = new Map(inspections.map((i) => [i.pageId, i]))
  const found = new Map<number, InspectedPage["rules"]>()
  for (const item of open) {
    const rules = found.get(item.page) ?? []
    if (isRuleId(item.rule) && !rules.includes(item.rule)) {
      rules.push(item.rule)
    }
    found.set(item.page, rules)
  }
  result.pages = scoped.map(({ id, checked, ...rest }) => ({
    ...rest,
    checked: checked?.getTime() ?? null,
    rules: found.get(id) ?? [],
    inspection: byPage.get(id)
  }))
  search.updatedAt = inspections.reduce((latest, r) => Math.max(latest, r.inspectedAt), search.updatedAt ?? 0) || null
  return result
}
/** Local evidence stands on its own. Add Google facts only for a single matching listing or exact URL. */
export async function coverageEvidence(
  env: Env,
  shop: string,
  products: boolean,
  report: CoverageReport
): Promise<CoverageReport["google"]> {
  const db = database(env)
  const [account, site] = await Promise.all([
    products && merchantClient(env) ? merchantAccount(env, shop) : undefined,
    db
      .select({ site: connections.siteUrl, scope: connections.scope, lost: connections.lostAt })
      .from(connections)
      .where(eq(connections.shop, shop))
      .get()
  ])
  if (!account && !site) {
    return
  }
  const scope = await storefrontOrigin(env, shop)
  if (!scope) {
    return
  }
  const result: NonNullable<CoverageReport["google"]> = {
    merchant: !!account?.active && !!account.refreshToken && account.scope === scope,
    search: !!site?.site && !site.lost && site.scope === scope
  }
  const { variant, feed, path } = report
  if (!feed || feed.url !== new URL(path, scope).href || !feed.url.startsWith(scope)) {
    return result
  }
  if (
    result.merchant &&
    variant &&
    account?.updatedAt &&
    account.market.country === feed.country &&
    account.market.language === feed.locale?.split("-")[0].toLowerCase()
  ) {
    const found = await merchantPage(
      env,
      shop,
      new URLSearchParams({ path: productPath(path), variant: variant.id, at: String(account.updatedAt) })
    )
    const row = found?.rows[0]
    if (found?.total === 1 && row && !row.reason && row.google.price && row.google.priceCurrency === variant.currency) {
      result.listing = {
        variant: variant.id,
        at: row.googleAt ?? row.checkedAt,
        price: row.google.price,
        currency: variant.currency,
        issue: row.issues[0]
      }
    }
  }
  if (result.search) {
    const page = await db
      .select({ id: pages.id })
      .from(pages)
      .where(and(eq(pages.shop, shop), eq(pages.path, path), isNull(pages.removedAt)))
      .get()
    const inspection = page ? (await shopInspections(env, [page.id], scope))[0] : undefined
    const issue = inspection?.issues.find((i) => i.severity === "error") ?? inspection?.issues[0]
    if (inspection?.lastCrawlAt && issue) {
      result.crawl = { at: inspection.lastCrawlAt, issue: issue.message }
    }
  }
  return result
}

async function queueInspections(env: Env, shop: string) {
  try {
    await startCheck(env, shop, "manual")
  } catch (err) {
    if (!(err instanceof CheckRunningError)) {
      console.warn("Search Console inspections deferred")
    }
  }
}
export async function googleRoute(
  request: Request,
  env: Env,
  shop: string,
  rights: Rights,
  action: string | undefined,
  url: URL
) {
  try {
    if (!action && request.method === "GET") {
      return json(await comparisons(env, shop, rights))
    }
    if (action === "listings" && request.method === "GET") {
      if (!rights.products) {
        return fail("permission", 403)
      }
      const page = await merchantPage(env, shop, url.searchParams)
      return page ? json(page) : fail("changed", 409)
    }
    if (!rights.owner) {
      return fail("owner", 403)
    }
    if (request.method !== "POST") {
      return fail("invalid", 400)
    }
    const data: unknown = await request.json().catch(() => null)
    if (!isRecord(data) || (data.service !== "search" && data.service !== "merchant")) {
      return fail("invalid", 400)
    }
    const { service } = data
    if (service === "merchant" && !rights.products) {
      return fail("permission", 403)
    }
    if (action === "begin") {
      const start = await beginSetup(env, shop, service, data.reuse === true)
      return start ? json(start) : fail("disabled", 409)
    }
    if (action === "cancel" && typeof data.session === "string" && data.session.length) {
      await cancelSelection(env, shop, service, data.session)
      return json({ ok: true })
    }
    if (action === "choose" || action === "confirm") {
      const choice = await chooseGoogle(env, shop, service, data, action === "confirm")
      if (choice === "connected" && service === "search") {
        await queueInspections(env, shop)
      }
      return choice ? json(choice) : fail("changed", 409)
    }
    if (action === "disconnect") {
      await cancelSelection(env, shop, service)
      if (service === "merchant") {
        await forgetMerchant(env, shop)
      } else {
        await forgetSearchConsole(env, shop)
      }
      return json({ ok: true })
    }
    if (action === "refresh") {
      if (service === "merchant") {
        await startMerchantRefresh(env, shop)
      } else {
        await refreshSearchConsole(env, shop)
        await queueInspections(env, shop)
      }
      return json({ ok: true })
    }
    return fail("invalid", 400)
  } catch (error) {
    if (error instanceof GoogleAccessLostError) {
      return fail("lost", 403)
    }
    if (error instanceof GoogleError && error.status === 429) {
      return fail("limited", 429)
    }
    if (error instanceof GoogleError && error.status === 403) {
      return fail("denied", 403)
    }
    return fail("failed", 503)
  }
}
