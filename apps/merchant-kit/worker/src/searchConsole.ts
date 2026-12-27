import { and, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm"
import { request } from "../../shared/adminApi"
import type { FindingRow, PageRow } from "../../shared/issueReport"
import {
  type GoogleIssue,
  googleFinding,
  googlePages,
  impressionDays,
  inspectionLink,
  type Inspection,
  productAppearances,
  type SearchConsoleView,
  searchConsoleScope,
  searchScope,
  storeProperty
} from "../../shared/searchConsole"
// Search Console for the Issues page: connecting a Google account in its own window, keeping its refresh token and
// the property the store is in, asking Google about each page a check reads, and reading the store's rich result
// impressions each day. Google's answers stay in D1 for the Issues page. See docs/search-console.md.
import { database } from "./db"
import {
  searchConsoleConnections as connections,
  searchConsoleImpressions as impressions,
  searchConsoleInspections as inspections,
  searchConsoleIssues as googleIssues,
  structuredDataPages as pages
} from "./db/schema"
import {
  accessFor,
  appearanceImpressions,
  authorizeUrl,
  exchangeCode,
  GoogleAccessLostError,
  inspectUrl,
  listSites
} from "./google"
import { finishSelection, openSelection, redeemState, redeemTicket, releaseGrant, selectionGuard } from "./googleGrants"
import { type Env, shopAdmin } from "./shopify"

const day = 24 * 60 * 60 * 1000

/** A page is asked about at most once in this long: Google's index changes slowly, and a property has 2,000 a day. */
const inspectEvery = 20 * 60 * 60 * 1000

/** Pages asked about at once, well under Google's 600 a minute per property. */
const inspectionsAtOnce = 5

/** A store whose account has no property for it looks again on the Issues page at most this often. */
const missingRecheck = 60 * 1000

/** Where Google's sign-in starts, and where it comes back to, which the app's Google client lists as its redirect. */
export const connectPath = "/google/connect"
export const callbackPath = "/google/callback"

/** Both run on the sign-in address, whichever address the admin is served from. */
const callbackUrl = (env: Env) => `${env.GOOGLE_SIGN_IN_ORIGIN}${callbackPath}`

/** D1 binds at most 100 values to one query, so long lists go in parts. */
const chunks = <Item>(items: readonly Item[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size))

const connectionOf = (env: Env, shop: string) =>
  database(env).select().from(connections).where(eq(connections.shop, shop)).get()

/**
 * Starts connecting a shop: a one-time ticket the admin opens in a new window, since Google's sign-in can't load in
 * the admin's frame. The ticket names the shop the admin's ID token proved, and lasts as long as a sign-in can.
 */
export async function connectTicket(env: Env, shop: string) {
  const { ticket } = await openSelection(env, shop, "search", "issues-")
  return `${env.GOOGLE_SIGN_IN_ORIGIN}${connectPath}?ticket=${ticket}`
}

/** The Issues flow connects immediately after consent, without a property picker. */
export async function startSignIn(request: Request, env: Env) {
  const ticket = new URL(request.url).searchParams.get("ticket") ?? ""
  const row = await redeemTicket(env, ticket, "issues-")
  if (!row?.verifier || !row.state || row.service !== "search") {
    return signInPage("expired", 400)
  }
  return Response.redirect(await authorizeUrl(env, callbackUrl(env), row.state, row.verifier), 302)
}

/**
 * `/google/callback`: Google's answer to the sign-in. Keeps the refresh token for the shop the sign-in started for,
 * drops the one it replaces, and finds the store's property. Gives the shop it connected, and the page to show.
 */
export async function finishSignIn(request: Request, env: Env, now = Date.now()) {
  const url = new URL(request.url)
  const pending = await redeemState(env, url.searchParams.get("state") ?? "")
  if (!pending?.verifier || pending.service !== "search") {
    return { shop: null, page: signInPage("expired", 400) }
  }
  const { shop, session } = pending
  const code = url.searchParams.get("code")
  if (!code) {
    await finishSelection(env, session)
    return { shop: null, page: signInPage("cancelled", 200) }
  }
  const tokens = await exchangeCode(env, code, callbackUrl(env), pending.verifier, "search").catch(() => null)
  if (!tokens) {
    await finishSelection(env, session)
    return { shop: null, page: signInPage("failed", 502) }
  }
  if (!tokens.scopes.includes(searchConsoleScope) || !tokens.refreshToken || !tokens.subjectHash) {
    await finishSelection(env, session)
    await releaseGrant(env, "search", tokens)
    return { shop: null, page: signInPage("noAccess", 200) }
  }
  const connected = await connectProperty(
    env,
    shop,
    {
      refreshToken: tokens.refreshToken,
      subjectHash: tokens.subjectHash,
      siteUrl: null,
      scope: null
    },
    tokens.accessToken,
    session,
    now
  )
  if (!connected) {
    await releaseGrant(env, "search", tokens)
    return { shop: null, page: signInPage("expired", 400) }
  }
  return { shop, page: signInPage("connected", 200) }
}

const pageWords = {
  connected: ["Search Console is connected", "Close this window to go back to Structured Data."],
  cancelled: ["Search Console isn't connected", "Close this window. You can connect it from the Issues page."],
  noAccess: [
    "Search Console isn't connected",
    "Structured Data needs permission to view your Search Console data. Close this window and connect again."
  ],
  failed: ["Search Console isn't connected", "Google didn't finish connecting. Close this window and try again."],
  expired: ["This link has expired", "Close this window and connect Search Console again from the Issues page."]
} as const

/** The small page the sign-in window ends on. It closes itself when the browser lets it. */
function signInPage(outcome: keyof typeof pageWords, status: number) {
  const [heading, body] = pageWords[outcome]
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${heading}</title>
    <style>
      body { margin: 0; padding: 64px 20px; font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1a1a1a; }
      main { max-width: 32rem; margin: 0 auto; }
      h1 { font-size: 1.5rem; line-height: 1.3; margin: 0 0 8px; }
    </style>
  </head>
  <body>
    <main>
      <h1>${heading}</h1>
      <p>${body}</p>
    </main>
    ${outcome === "connected" ? "<script>window.close()</script>" : ""}
  </body>
</html>`
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8" } })
}

/** Marks a connection lost: Google no longer takes its refresh token, which is dropped. */
async function markLost(env: Env, shop: string, token: string, now: number) {
  await database(env)
    .update(connections)
    .set({ refreshToken: null, subjectHash: null, lostAt: new Date(now) })
    .where(and(eq(connections.shop, shop), eq(connections.refreshToken, token)))
}

/** An access token for a shop's connection, or null when it has none it can use. A refused one marks it lost. */
export async function shopAccess(env: Env, shop: string, now: number) {
  const connection = await connectionOf(env, shop)
  if (!connection?.refreshToken) {
    return null
  }
  try {
    return { connection, accessToken: await accessFor(env, connection.refreshToken) }
  } catch (error) {
    if (error instanceof GoogleAccessLostError) {
      await markLost(env, shop, connection.refreshToken, now)
      return null
    }
    throw error
  }
}

/** The storefront's own address, such as https://example.com, from Shopify. */
export async function storefrontOrigin(env: Env, shop: string) {
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    return null
  }
  const data = await request<{ shop: { primaryDomain: { url: string } } }>(
    admin,
    "query SearchConsoleStore { shop { primaryDomain { url } } }"
  )
  return searchScope(data.shop.primaryDomain.url)
}

const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10)

/**
 * Finds the property the store is in among the account's, and reads its product rich result impressions for the last
 * month, day by day. The daily run, connecting, and the Issues page while the property is missing call it.
 */
export async function refreshSearchConsole(env: Env, shop: string, now = Date.now(), accessToken?: string) {
  const refreshed = accessToken ? null : await shopAccess(env, shop, now)
  const current = refreshed?.connection ?? (accessToken ? await connectionOf(env, shop) : null)
  if (!current?.refreshToken || (accessToken && current.connectedAt.getTime() !== now)) {
    return
  }
  const access = accessToken ?? refreshed?.accessToken
  const origin = access ? await storefrontOrigin(env, shop) : null
  if (!access || !origin) {
    return
  }
  const siteUrl = storeProperty(origin, await listSites(access))
  const db = database(env)
  const owner = and(
    eq(connections.shop, shop),
    eq(connections.connectedAt, current.connectedAt),
    eq(connections.refreshToken, current.refreshToken),
    sql`(${connections.refreshedAt} is null or ${connections.refreshedAt} <= ${now})`
  )
  if (current.scope !== origin || current.siteUrl !== siteUrl) {
    await db.update(connections).set({ siteUrl: null, scope: null, refreshedAt: null }).where(owner)
  }
  if (siteUrl) {
    // Google's numbers settle over a few days, so the last few are read again each day.
    const dates = { start: isoDate(now - (impressionDays + 3) * day), end: isoDate(now) }
    const reports = await Promise.all(
      productAppearances.map(async (appearance) => ({
        appearance,
        rows: await appearanceImpressions(access, siteUrl, appearance, dates, origin)
      }))
    )
    // Commit both appearances together, only while the connection that made the requests still owns this shop.
    const active = sql`exists (select 1 from ${connections} where ${owner})`
    const values = reports.flatMap(({ appearance, rows }) => rows.map((row) => ({ ...row, appearance })))
    await db.batch([
      db.delete(impressions).where(and(eq(impressions.shop, shop), gte(impressions.date, dates.start), active)),
      db.insert(impressions)
        .select(sql`select ${shop}, json_extract(value,'$.date'), json_extract(value,'$.appearance'), ${origin}, json_extract(value,'$.impressions')
        from json_each(${JSON.stringify(values)}) where ${active}`),
      db
        .update(connections)
        .set({ siteUrl, scope: origin, refreshedAt: new Date(now) })
        .where(owner)
    ])
    return
  }
  await db
    .update(connections)
    .set({ siteUrl, scope: origin, refreshedAt: new Date(now) })
    .where(owner)
}

/** Keeps a page's latest inspection, with the problems Google found in its rich results. */
async function recordInspection(
  env: Env,
  pageId: number,
  inspection: Inspection,
  now: number,
  scope: string,
  connection: typeof connections.$inferSelect
) {
  const db = database(env)
  // A late inspection must never restore observations after a disconnect, property switch or newer inspection.
  const valid = sql`exists (select 1 from ${connections} join ${pages} on ${pages.shop}=${connections.shop}
    where ${pages.id}=${pageId} and ${connections.shop}=${connection.shop}
    and ${connections.connectedAt}=${connection.connectedAt.getTime()} and ${connections.refreshToken} is not null
    and ${connections.scope}=${scope} and ${connections.siteUrl}=${connection.siteUrl})
    and not exists (select 1 from ${inspections} where ${inspections.pageId}=${pageId} and ${inspections.inspectedAt}>${now})`
  await db.batch([
    db.delete(inspections).where(and(eq(inspections.pageId, pageId), valid)),
    db
      .insert(inspections)
      .select(
        sql`select ${pageId}, ${now}, ${scope}, ${inspection.indexVerdict}, ${inspection.lastCrawlAt}, ${inspection.richVerdict}, ${inspection.inspectionLink ?? null} where ${valid}`
      ),
    db.insert(googleIssues)
      .select(sql`select ${pageId}, key, json_extract(value,'$.type'), json_extract(value,'$.severity'), json_extract(value,'$.message')
       from json_each(${JSON.stringify(inspection.issues)}) where ${valid}`)
  ])
}

/**
 * Asks Google about pages a check just read, at a shop with a connected property: each page at most once in 20 hours.
 * Google failing never fails the check; a used-up daily allowance stops until the next check.
 */
export async function inspectPages(
  env: Env,
  shop: string,
  origin: string,
  read: readonly { pageId: number; path: string }[],
  now = Date.now()
) {
  const connection = await connectionOf(env, shop)
  if (
    !connection?.refreshToken ||
    !connection.siteUrl ||
    connection.scope !== searchScope(origin) ||
    read.length === 0
  ) {
    return
  }
  const db = database(env)
  const recent = new Set(
    (
      await db
        .select({ pageId: inspections.pageId })
        .from(inspections)
        .where(
          and(
            inArray(
              inspections.pageId,
              read.map(({ pageId }) => pageId)
            ),
            eq(inspections.scope, connection.scope),
            gte(inspections.inspectedAt, new Date(now - inspectEvery))
          )
        )
        .all()
    ).map(({ pageId }) => pageId)
  )
  const due = read.filter(
    ({ pageId, path }) => !recent.has(pageId) && new URL(path, origin).href.startsWith(searchScope(origin))
  )
  if (due.length === 0) {
    return
  }
  const access = await shopAccess(env, shop, now)
  if (
    !access ||
    access.connection.connectedAt.getTime() !== connection.connectedAt.getTime() ||
    access.connection.scope !== connection.scope ||
    access.connection.siteUrl !== connection.siteUrl
  ) {
    return
  }
  const { siteUrl } = connection
  for (const part of chunks(due, inspectionsAtOnce)) {
    const results = await Promise.allSettled(
      part.map(({ path }) => inspectUrl(access.accessToken, siteUrl, `${origin}${path}`))
    )
    for (const [index, result] of results.entries()) {
      const page = part[index]
      if (page && result.status === "fulfilled") {
        await recordInspection(env, page.pageId, result.value, now, connection.scope, connection)
      }
    }
    const refused = results.find((result) => result.status === "rejected")
    if (refused) {
      // A refused page most often means the allowance is used up or the property's access changed: stop here.
      console.error(`Search Console inspections for ${shop} stopped`)
      return
    }
  }
}

type InspectionRow = typeof inspections.$inferSelect

/**
 * What the Issues page shows of Search Console. While the account has no property for the store, it looks again at
 * most once a minute, so a property staff just added shows up.
 */
export async function searchConsoleView(
  env: Env,
  shop: string,
  report: { origin: string | null; pages: readonly PageRow[]; findings: readonly FindingRow[] },
  now = Date.now()
): Promise<SearchConsoleView> {
  let connection = await connectionOf(env, shop)
  const scope = connection?.refreshToken ? await storefrontOrigin(env, shop).catch(() => null) : null
  if (
    connection?.refreshToken &&
    scope &&
    (connection.scope !== scope || (!connection.siteUrl && !isRecent(connection.refreshedAt, now)))
  ) {
    await refreshSearchConsole(env, shop, now).catch(() => console.error(`Reading Search Console for ${shop} failed`))
    connection = await connectionOf(env, shop)
  }
  if (!connection) {
    return { status: "off" }
  }
  if (connection.lostAt) {
    return { status: "lost", lostAt: connection.lostAt.getTime() }
  }
  if (!connection.siteUrl || !scope || scope !== connection.scope) {
    return { status: "missing", host: new URL(scope ?? report.origin ?? `https://${shop}`).hostname }
  }
  const live = report.pages.filter(
    ({ removedAt }) => removedAt === null && (!report.origin || searchScope(report.origin) === scope)
  )
  const found = await shopInspections(
    env,
    live.map(({ id }) => id),
    scope
  )
  const byPage = new Map(found.map((each) => [each.pageId, each]))
  const kinds = new Map(live.map((page) => [page.id, page.kind]))
  const inspectionLinks: Record<number, string> = {}
  const siteUrl = connection.siteUrl
  const findings = report.findings.flatMap((finding) => {
    const kind = kinds.get(finding.pageId)
    const inspection = byPage.get(finding.pageId)
    if (finding.closedAt !== null) {
      const link = inspectionLink(siteUrl, inspection?.inspectionLink)
      if (link) {
        inspectionLinks[finding.pageId] = link
      }
      return []
    }
    const result = kind ? googleFinding({ rule: finding.rule, kind, openedAt: finding.openedAt }, inspection) : null
    return result ? [{ findingId: finding.id, result }] : []
  })
  const since = isoDate((connection.refreshedAt?.getTime() ?? now) - (impressionDays - 1) * day)
  const days = await database(env)
    .select({ impressions: impressions.impressions, appearance: impressions.appearance })
    .from(impressions)
    .where(and(eq(impressions.shop, shop), eq(impressions.scope, scope), gte(impressions.date, since)))
    .all()
  const latest = Math.max(connection.refreshedAt?.getTime() ?? 0, ...found.map(({ inspectedAt }) => inspectedAt))
  const total = (appearance: string) =>
    days.reduce((sum, row) => (row.appearance === appearance ? sum + row.impressions : sum), 0)
  return {
    status: "connected",
    siteUrl: connection.siteUrl,
    scope,
    updatedAt: latest > 0 ? latest : null,
    impressionsAt: connection.refreshedAt?.getTime() ?? null,
    impressions: connection.refreshedAt ? days.reduce((total, row) => total + row.impressions, 0) : null,
    byAppearance: connection.refreshedAt
      ? { snippets: total("PRODUCT_SNIPPETS"), listings: total("MERCHANT_LISTINGS") }
      : undefined,
    pages: googlePages(found),
    inspectionLinks,
    findings
  }
}

const isRecent = (time: Date | null, now: number) => time !== null && time.getTime() > now - missingRecheck

/** The latest inspections of the given pages, with Google's problems in each. */
export async function shopInspections(env: Env, pageIds: readonly number[], scope: string) {
  const db = database(env)
  const rows: InspectionRow[] = []
  const issues = new Map<number, GoogleIssue[]>()
  for (const part of chunks(pageIds, 90)) {
    rows.push(
      ...(await db
        .select()
        .from(inspections)
        .where(and(eq(inspections.scope, scope), inArray(inspections.pageId, part)))
        .all())
    )
    for (const issue of await db.select().from(googleIssues).where(inArray(googleIssues.pageId, part)).all()) {
      issues.set(issue.pageId, [
        ...(issues.get(issue.pageId) ?? []),
        { type: issue.type, severity: issue.severity, message: issue.message }
      ])
    }
  }
  return rows.map((row) => ({
    pageId: row.pageId,
    inspectedAt: row.inspectedAt.getTime(),
    inspectionLink: row.inspectionLink,
    indexVerdict: row.indexVerdict,
    lastCrawlAt: row.lastCrawlAt?.getTime() ?? null,
    richVerdict: row.richVerdict,
    issues: issues.get(row.pageId) ?? []
  }))
}

/** Commit only while this session still owns the shop's pending connection. */
export async function connectProperty(
  env: Env,
  shop: string,
  selection: { siteUrl: string | null; scope: string | null; refreshToken: string; subjectHash: string | null },
  access: string,
  session: string,
  now = Date.now()
) {
  const db = database(env)
  const claimedAt = Date.now()
  const valid = selectionGuard(session, claimedAt)
  const [removed, , , , consumed] = await db.batch([
    db
      .delete(connections)
      .where(and(eq(connections.shop, shop), valid))
      .returning(),
    db
      .delete(inspections)
      .where(
        and(valid, inArray(inspections.pageId, db.select({ id: pages.id }).from(pages).where(eq(pages.shop, shop))))
      ),
    db.delete(impressions).where(and(valid, eq(impressions.shop, shop))),
    db.insert(connections).select(sql`select ${shop}, ${selection.refreshToken}, ${selection.subjectHash},
      ${selection.siteUrl}, ${selection.scope}, ${now}, null, null where ${valid}`),
    finishSelection(env, session, claimedAt)
  ])
  if (!consumed.length) {
    return false
  }
  await releaseGrant(env, "search", removed[0])
  await refreshSearchConsole(env, shop, now, access).catch(() => console.warn("Search Console refresh deferred"))
  return true
}

/** Shops with a Search Console connection Google still takes, for the daily run. */
export async function searchConsoleShops(env: Env) {
  const rows = await database(env)
    .select({ shop: connections.shop })
    .from(connections)
    .where(isNull(connections.lostAt))
    .all()
  return rows.map(({ shop }) => shop)
}

/**
 * Disconnects a shop's Search Console: tells Google to drop the token and forgets everything Google said. Staff's
 * Disconnect and the shop's erasure call it.
 */
export async function forgetSearchConsole(env: Env, shop: string) {
  const db = database(env)
  const [, , removed] = await db.batch([
    db
      .delete(inspections)
      .where(inArray(inspections.pageId, db.select({ id: pages.id }).from(pages).where(eq(pages.shop, shop)))),
    db.delete(impressions).where(eq(impressions.shop, shop)),
    db.delete(connections).where(eq(connections.shop, shop)).returning()
  ])
  await releaseGrant(env, "search", removed[0])
}

/** Drops impressions older than the 90 days everything else keeps. */
export async function pruneImpressions(env: Env, now = Date.now()) {
  await database(env)
    .delete(impressions)
    .where(lt(impressions.date, isoDate(now - 90 * day)))
}
