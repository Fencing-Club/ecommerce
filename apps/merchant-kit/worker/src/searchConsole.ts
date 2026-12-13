// Search Console for the Issues page: connecting a Google account in its own window, keeping its refresh token and
// the property the store is in, asking Google about each page a check reads, and reading the store's rich result
// impressions each day. Google's answers stay in D1 for the Issues page. See docs/search-console.md.
import { and, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm"
import { request } from "../../shared/adminApi"
import type { FindingRow, PageRow } from "../../shared/issueReport"
import {
  type GoogleIssue,
  googleFinding,
  googlePages,
  impressionDays,
  type Inspection,
  productAppearances,
  type SearchConsoleView,
  searchConsoleScope,
  storeProperty
} from "../../shared/searchConsole"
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
  listSites,
  randomToken,
  revokeToken
} from "./google"
import { type Env, shopAdmin } from "./shopify"

const day = 24 * 60 * 60 * 1000

/** How long a sign-in can take, from opening its window to Google's answer. */
const signInSeconds = 10 * 60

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

const ticketKey = (ticket: string) => `google-ticket:${ticket}`
const stateKey = (state: string) => `google-state:${state}`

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
  const ticket = randomToken()
  await env.TOKENS.put(ticketKey(ticket), JSON.stringify({ shop }), { expirationTtl: signInSeconds })
  return `${env.GOOGLE_SIGN_IN_ORIGIN}${connectPath}?ticket=${ticket}`
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

/** Reads and drops a one-time value, so a ticket or state works once. */
async function takeOnce(env: Env, key: string) {
  const value = await env.TOKENS.get(key, "json")
  if (value !== null) {
    await env.TOKENS.delete(key)
  }
  return isObject(value) ? value : null
}

/** `/google/connect`: trades a ticket for Google's sign-in, with a one-time state and a PKCE verifier. */
export async function startSignIn(request: Request, env: Env) {
  const url = new URL(request.url)
  const ticket = await takeOnce(env, ticketKey(url.searchParams.get("ticket") ?? ""))
  if (typeof ticket?.shop !== "string") {
    return signInPage("expired", 400)
  }
  const state = randomToken()
  const verifier = randomToken()
  await env.TOKENS.put(stateKey(state), JSON.stringify({ shop: ticket.shop, verifier }), {
    expirationTtl: signInSeconds
  })
  return Response.redirect(await authorizeUrl(env, callbackUrl(env), state, verifier), 302)
}

/**
 * `/google/callback`: Google's answer to the sign-in. Keeps the refresh token for the shop the sign-in started for,
 * drops the one it replaces, and finds the store's property. Gives the shop it connected, and the page to show.
 */
export async function finishSignIn(request: Request, env: Env, now = Date.now()) {
  const url = new URL(request.url)
  const pending = await takeOnce(env, stateKey(url.searchParams.get("state") ?? ""))
  if (typeof pending?.shop !== "string" || typeof pending.verifier !== "string") {
    return { shop: null, page: signInPage("expired", 400) }
  }
  const code = url.searchParams.get("code")
  if (!code) {
    return { shop: null, page: signInPage("cancelled", 200) }
  }
  const tokens = await exchangeCode(env, code, callbackUrl(env), pending.verifier).catch((error: unknown) => {
    console.error(`Google refused the Search Console sign-in for ${pending.shop}`, error)
    return null
  })
  if (!tokens) {
    return { shop: null, page: signInPage("failed", 502) }
  }
  if (!tokens.scopes.includes(searchConsoleScope) || !tokens.refreshToken) {
    await revokeToken(tokens.refreshToken ?? tokens.accessToken)
    return { shop: null, page: signInPage("noAccess", 200) }
  }
  const { shop } = pending
  const previous = await connectionOf(env, shop)
  if (previous?.refreshToken && previous.refreshToken !== tokens.refreshToken) {
    await revokeToken(previous.refreshToken).catch(() => undefined)
  }
  const connected = {
    refreshToken: tokens.refreshToken,
    siteUrl: null,
    connectedAt: new Date(now),
    refreshedAt: null,
    lostAt: null
  }
  await database(env)
    .insert(connections)
    .values({ shop, ...connected })
    .onConflictDoUpdate({ target: connections.shop, set: connected })
  await refreshSearchConsole(env, shop, now, tokens.accessToken).catch((error: unknown) =>
    console.error(`Reading Search Console for ${shop} failed`, error)
  )
  return { shop, page: signInPage("connected", 200) }
}

const pageWords = {
  connected: ["Search Console is connected", "Close this window to go back to Merchant Kit."],
  cancelled: ["Search Console isn't connected", "Close this window. You can connect it from the Issues page."],
  noAccess: [
    "Search Console isn't connected",
    "Merchant Kit needs permission to view your Search Console data. Close this window and connect again."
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
async function markLost(env: Env, shop: string, now: number) {
  await database(env)
    .update(connections)
    .set({ refreshToken: null, lostAt: new Date(now) })
    .where(eq(connections.shop, shop))
}

/** An access token for a shop's connection, or null when it has none it can use. A refused one marks it lost. */
async function shopAccess(env: Env, shop: string, now: number) {
  const connection = await connectionOf(env, shop)
  if (!connection?.refreshToken) {
    return null
  }
  try {
    return { connection, accessToken: await accessFor(env, connection.refreshToken) }
  } catch (error) {
    if (error instanceof GoogleAccessLostError) {
      await markLost(env, shop, now)
      return null
    }
    throw error
  }
}

/** The storefront's own address, such as https://fencing.club, from Shopify. */
async function storefrontOrigin(env: Env, shop: string) {
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    return null
  }
  const data = await request<{ shop: { primaryDomain: { url: string } } }>(
    admin,
    "query SearchConsoleStore { shop { primaryDomain { url } } }"
  )
  return new URL(data.shop.primaryDomain.url).origin
}

const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10)

/**
 * Finds the property the store is in among the account's, and reads its product rich result impressions for the last
 * month, day by day. The daily run, connecting, and the Issues page while the property is missing call it.
 */
export async function refreshSearchConsole(env: Env, shop: string, now = Date.now(), accessToken?: string) {
  const access = accessToken ?? (await shopAccess(env, shop, now))?.accessToken
  const origin = access ? await storefrontOrigin(env, shop) : null
  if (!access || !origin) {
    return
  }
  const siteUrl = storeProperty(origin, await listSites(access))
  const db = database(env)
  if (siteUrl) {
    // Google's numbers settle over a few days, so the last few are read again each day.
    const dates = { start: isoDate(now - (impressionDays + 3) * day), end: isoDate(now) }
    for (const appearance of productAppearances) {
      const rows = await appearanceImpressions(access, siteUrl, appearance, dates)
      for (const part of chunks(rows, 20)) {
        await db
          .insert(impressions)
          .values(part.map((row) => ({ shop, appearance, ...row })))
          .onConflictDoUpdate({
            target: [impressions.shop, impressions.date, impressions.appearance],
            set: { impressions: sql`excluded.impressions` }
          })
      }
    }
  }
  await db
    .update(connections)
    .set({ siteUrl, refreshedAt: new Date(now) })
    .where(eq(connections.shop, shop))
}

/** Keeps a page's latest inspection, with the problems Google found in its rich results. */
async function recordInspection(env: Env, pageId: number, inspection: Inspection, now: number) {
  const db = database(env)
  const row = {
    inspectedAt: new Date(now),
    indexVerdict: inspection.indexVerdict,
    lastCrawlAt: inspection.lastCrawlAt === null ? null : new Date(inspection.lastCrawlAt),
    richVerdict: inspection.richVerdict
  }
  await db
    .insert(inspections)
    .values({ pageId, ...row })
    .onConflictDoUpdate({ target: inspections.pageId, set: row })
  await db.delete(googleIssues).where(eq(googleIssues.pageId, pageId))
  for (const [position, issue] of inspection.issues.entries()) {
    await db.insert(googleIssues).values({ pageId, position, ...issue })
  }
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
  if (!connection?.refreshToken || !connection.siteUrl || read.length === 0) {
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
            gte(inspections.inspectedAt, new Date(now - inspectEvery))
          )
        )
        .all()
    ).map(({ pageId }) => pageId)
  )
  const due = read.filter(({ pageId }) => !recent.has(pageId))
  if (due.length === 0) {
    return
  }
  const access = await shopAccess(env, shop, now)
  if (!access) {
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
        await recordInspection(env, page.pageId, result.value, now)
      }
    }
    const refused = results.find((result) => result.status === "rejected")
    if (refused) {
      // A refused page most often means the allowance is used up or the property's access changed: stop here.
      console.error(`Search Console inspections for ${shop} stopped`, refused.reason)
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
  if (connection?.refreshToken && !connection.siteUrl && !isRecent(connection.refreshedAt, now)) {
    await refreshSearchConsole(env, shop, now).catch((error: unknown) =>
      console.error(`Reading Search Console for ${shop} failed`, error)
    )
    connection = await connectionOf(env, shop)
  }
  if (!connection) {
    return { status: "off" }
  }
  if (connection.lostAt) {
    return { status: "lost", lostAt: connection.lostAt.getTime() }
  }
  if (!connection.siteUrl) {
    return { status: "missing", host: new URL(report.origin ?? `https://${shop}`).hostname }
  }
  const live = report.pages.filter(({ removedAt }) => removedAt === null)
  const found = await shopInspections(
    env,
    live.map(({ id }) => id)
  )
  const byPage = new Map(found.map((each) => [each.pageId, each]))
  const kinds = new Map(live.map((page) => [page.id, page.kind]))
  const findings = report.findings.flatMap((finding) => {
    const kind = kinds.get(finding.pageId)
    const result =
      kind && finding.closedAt === null
        ? googleFinding({ rule: finding.rule, kind, openedAt: finding.openedAt }, byPage.get(finding.pageId))
        : null
    return result ? [{ findingId: finding.id, result }] : []
  })
  const since = isoDate(now - impressionDays * day)
  const days = await database(env)
    .select({ impressions: impressions.impressions })
    .from(impressions)
    .where(and(eq(impressions.shop, shop), gte(impressions.date, since)))
    .all()
  const latest = Math.max(connection.refreshedAt?.getTime() ?? 0, ...found.map(({ inspectedAt }) => inspectedAt))
  return {
    status: "connected",
    siteUrl: connection.siteUrl,
    updatedAt: latest > 0 ? latest : null,
    impressions: connection.refreshedAt ? days.reduce((total, row) => total + row.impressions, 0) : null,
    pages: googlePages(found),
    findings
  }
}

const isRecent = (time: Date | null, now: number) => time !== null && time.getTime() > now - missingRecheck

/** The latest inspections of the given pages, with Google's problems in each. */
async function shopInspections(env: Env, pageIds: readonly number[]) {
  const db = database(env)
  const rows: InspectionRow[] = []
  const issues = new Map<number, GoogleIssue[]>()
  for (const part of chunks(pageIds, 90)) {
    rows.push(...(await db.select().from(inspections).where(inArray(inspections.pageId, part)).all()))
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
    indexVerdict: row.indexVerdict,
    lastCrawlAt: row.lastCrawlAt?.getTime() ?? null,
    richVerdict: row.richVerdict,
    issues: issues.get(row.pageId) ?? []
  }))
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
  const connection = await connectionOf(env, shop)
  if (connection?.refreshToken) {
    await revokeToken(connection.refreshToken).catch((error: unknown) =>
      console.error(`Revoking Search Console for ${shop} failed`, error)
    )
  }
  const pageIds = (await db.select({ id: pages.id }).from(pages).where(eq(pages.shop, shop)).all()).map(({ id }) => id)
  for (const part of chunks(pageIds, 90)) {
    await db.delete(inspections).where(inArray(inspections.pageId, part))
  }
  await db.delete(impressions).where(eq(impressions.shop, shop))
  await db.delete(connections).where(eq(connections.shop, shop))
}

/** Drops impressions older than the 90 days everything else keeps. */
export async function pruneImpressions(env: Env, now = Date.now()) {
  await database(env)
    .delete(impressions)
    .where(lt(impressions.date, isoDate(now - 90 * day)))
}
