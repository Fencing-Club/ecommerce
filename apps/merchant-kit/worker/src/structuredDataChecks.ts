// Structured data checks: the Worker reads a shop's storefront pages as a visitor would, through a queue a few pages at
// a time, and keeps what each page's structured data got wrong. Each morning at 6 in the shop's time zone it reads up
// to 250 pages, a theme publish reads one page of each kind, and staff can check now or check chosen pages. A check
// that finds new errors emails staff, at most once a day. A shop that connected Search Console also gets Google's
// verdict on each page read. See docs/structured-data-issues.md and docs/search-console.md.
import { and, asc, desc, eq, inArray, isNull, lt } from "drizzle-orm"
import { request } from "../../shared/adminApi"
import {
  choosePages,
  isCheckHour,
  type ListedPage,
  maxSitemaps,
  ownSitemaps,
  readSitemap,
  templatePages
} from "../../shared/checkPlan"
import { checkChanges } from "../../shared/issueReport"
import type { CheckTrigger } from "../../shared/issuesApi"
import { type Finding, findingKey, pageFindings } from "../../shared/markupRules"
import {
  liveTheme,
  type PageKind,
  pageResource,
  type PageScript,
  pageScripts,
  pageSummary,
  type ScriptSource
} from "../../shared/pageMarkup"
import { sectionNames, writingScript } from "../../shared/themeScripts"
import { isBusy, retryAfter } from "./busyStore"
import { type Signer, storefrontSigner, visit } from "./crawlerSignatures"
import { chunks, database } from "./db"
import {
  structuredDataChecks as checks,
  structuredDataFindingScripts as findingScripts,
  structuredDataFindings as findings,
  structuredDataFindingSources as findingSources,
  structuredDataIgnores as ignores,
  structuredDataPageChecks as pageChecks,
  structuredDataPages as pages,
  structuredDataScripts as scripts,
  structuredDataSettings as settings,
  structuredDataThemePublishes as publishes
} from "./db/schema"
import { sendBatch } from "./resend"
import { inspectPages } from "./searchConsole"
import { fromHeader, shopSender } from "./sender"
import { connectedShops, type Env, shopAdmin } from "./shopify"
import { reportRows } from "./structuredDataRows"
import { type ThemeScripts, themeScripts } from "./themeScripts"

/** What the checks queue carries: the check to carry on with. */
export type CheckMessage = { shop: string; checkId: number }

/** Pages one queue message reads, and how many at once. */
const pagesPerMessage = 10
const pagesAtOnce = 5

/** A check still running after this long has stopped somewhere, so it counts as failed. */
export const staleAfter = 2 * 60 * 60 * 1000

/** How long checks and fixed findings are kept, which the chart's longest range needs. */
export const keepDays = 90

const day = 24 * 60 * 60 * 1000

/** Alerts go out at most this often, and daily checks start no closer together. */
const alertEvery = 20 * 60 * 60 * 1000

const userAgent = "Merchant Kit structured data check"

/**
 * A storefront page, fetched as a visitor would, with the password's cookie when the store is closed, and signed for
 * its host so Shopify doesn't throttle the check.
 */
const load = (url: string, cookie: string | undefined, sign: Signer) =>
  visit(url, { "user-agent": userAgent, ...(cookie ? { cookie } : {}) }, sign)

/** A closed store sends every page to /password. */
const isPasswordPage = (response: Response) => new URL(response.url).pathname.startsWith("/password")

/**
 * Logs why a check couldn't use a storefront address: the answer's status and the address it ended at, or the error the
 * request threw. Gives null, the read's result.
 */
function unreadable(url: string, outcome: unknown): null {
  const detail =
    outcome instanceof Response
      ? `it answered ${outcome.status} at ${outcome.url}`
      : `the request failed: ${String(outcome)}`
  console.warn(`A structured data check couldn't read ${url}: ${detail}`)
  return null
}

/** Seconds to wait for a busy store when Shopify doesn't say, and the least and most to wait. */
export type BusyWait = { usual: number; least: number; most: number }

/** A check's waits: it reads again later, from the queue. */
const checkWait: BusyWait = { usual: 120, least: 30, most: 15 * 60 }

/**
 * Shopify asking the visitor to slow down (429) or briefly down (503): read again after `wait` seconds, the answer's
 * Retry-After within limits, instead of counting the store as unreachable.
 */
type Busy = { status: "busy"; wait: number }

function busy(url: string, response: Response, waits = checkWait): Busy | undefined {
  if (!isBusy(response)) {
    return undefined
  }
  unreadable(url, response)
  const wait = retryAfter(response) ?? waits.usual
  return { status: "busy", wait: Math.min(waits.most, Math.max(waits.least, wait)) }
}

/** The storefront's address, the cookie its password gives when the store is closed, and the signer for its requests. */
export type Storefront = { origin: string; cookie: string | undefined; sign: Signer }

export type StorefrontAccess =
  | { status: "open"; storefront: Storefront }
  | { status: "password"; wrong: boolean }
  | { status: "unreachable" }
  | Busy

/**
 * Opens the storefront as a visitor: its own domain, from where the myshopify address sends visitors, and, for a store
 * behind a password, the cookie typing the password gives. Every request is signed with `sign`. A busy store's wait
 * follows `waits`: a check's by default.
 */
export async function openStorefront(
  shop: string,
  password: string | null,
  sign: Signer,
  waits = checkWait
): Promise<StorefrontAccess> {
  const homeUrl = `https://${shop}/`
  const home = await load(homeUrl, undefined, sign).catch((error: unknown) => unreadable(homeUrl, error))
  if (!home) {
    return { status: "unreachable" }
  }
  const homeBusy = busy(homeUrl, home, waits)
  if (homeBusy) {
    return homeBusy
  }
  const { origin } = new URL(home.url)
  if (!isPasswordPage(home)) {
    if (!home.ok) {
      unreadable(homeUrl, home)
      return { status: "unreachable" }
    }
    return { status: "open", storefront: { origin, cookie: undefined, sign } }
  }
  if (!password) {
    return { status: "password", wrong: false }
  }
  const login = await fetch(`${origin}/password`, {
    method: "POST",
    redirect: "manual",
    headers: {
      "user-agent": userAgent,
      "content-type": "application/x-www-form-urlencoded",
      ...sign(`${origin}/password`)
    },
    body: new URLSearchParams({ form_type: "storefront_password", utf8: "✓", password })
  }).catch((error: unknown) => unreadable(`${origin}/password`, error))
  if (!login) {
    return { status: "unreachable" }
  }
  const loginBusy = busy(`${origin}/password`, login, waits)
  if (loginBusy) {
    return loginBusy
  }
  const cookie = login.headers
    .getSetCookie()
    .map((each) => each.split(";")[0] ?? "")
    .filter(Boolean)
    .join("; ")
  const location = login.headers.get("location") ?? ""
  if (!cookie || location.includes("/password")) {
    return { status: "password", wrong: true }
  }
  // Which cookie holds the password is Shopify's business, so the home page answers whether the cookies opened it.
  const opened = await load(`${origin}/`, cookie, sign).catch((error: unknown) => unreadable(`${origin}/`, error))
  if (!opened) {
    return { status: "unreachable" }
  }
  const openedBusy = busy(`${origin}/`, opened, waits)
  if (openedBusy) {
    return openedBusy
  }
  return isPasswordPage(opened)
    ? { status: "password", wrong: true }
    : { status: "open", storefront: { origin, cookie, sign } }
}

/**
 * The pages a store's sitemap lists, the home page first, null when the sitemap can't be read, or busy when Shopify
 * asks the check to wait.
 */
export async function listPages({ origin, cookie, sign }: Storefront): Promise<ListedPage[] | Busy | null> {
  const indexUrl = `${origin}/sitemap.xml`
  const index = await load(indexUrl, cookie, sign).catch((error: unknown) => unreadable(indexUrl, error))
  if (!index) {
    return null
  }
  const indexBusy = busy(indexUrl, index)
  if (indexBusy) {
    return indexBusy
  }
  if (!index.ok || isPasswordPage(index)) {
    return unreadable(indexUrl, index)
  }
  const root = readSitemap(await index.text(), origin)
  const listed = [...root.pages]
  for (const location of ownSitemaps(root.sitemaps, origin).slice(0, maxSitemaps)) {
    const file = await load(location, cookie, sign).catch((error: unknown) => unreadable(location, error))
    const fileBusy = file ? busy(location, file) : undefined
    if (fileBusy) {
      return fileBusy
    }
    if (file?.ok) {
      listed.push(...readSitemap(await file.text(), origin).pages)
    } else if (file) {
      unreadable(location, file)
    }
  }
  const home: ListedPage = { path: "/", kind: "home", title: undefined, image: undefined }
  const seen = new Set<string>()
  return [home, ...listed].filter(({ path }) => !seen.has(path) && Boolean(seen.add(path)))
}

/**
 * A shop's check settings, made the first time with its time zone from Shopify. Reading the time zone fails rather
 * than guessing, so a guess isn't stored and the next call asks Shopify again.
 */
export async function shopSettings(env: Env, shop: string) {
  const db = database(env)
  const stored = await db.select().from(settings).where(eq(settings.shop, shop)).get()
  if (stored) {
    return stored
  }
  const timeZone = await shopTimeZone(env, shop)
  await db.insert(settings).values({ shop, timeZone }).onConflictDoNothing()
  return (
    (await db.select().from(settings).where(eq(settings.shop, shop)).get()) ?? { ...defaultSettings, shop, timeZone }
  )
}

const defaultSettings = { alerts: true, alertEmail: null, storefrontPassword: null, lastAlertAt: null }

async function shopTimeZone(env: Env, shop: string) {
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    throw new Error(`${shop} has no access token to read its time zone with`)
  }
  const data = await request<{ shop: { ianaTimezone: string } }>(admin, "query CheckZone { shop { ianaTimezone } }")
  return data.shop.ianaTimezone
}

/** Keeps a shop's time zone in step with Shopify's, for the daily check's 6 AM. */
export async function refreshTimeZone(env: Env, shop: string) {
  const timeZone = await shopTimeZone(env, shop)
  await shopSettings(env, shop)
  await database(env).update(settings).set({ timeZone }).where(eq(settings.shop, shop))
}

/** A check that's running, after marking one that stopped somewhere as failed. */
export async function runningCheck(env: Env, shop: string, now = Date.now()) {
  const db = database(env)
  const running = await db
    .select()
    .from(checks)
    .where(and(eq(checks.shop, shop), eq(checks.status, "running")))
    .orderBy(desc(checks.startedAt))
    .get()
  if (running && running.startedAt.getTime() < now - staleAfter) {
    await endCheck(env, running.id, "failed", now)
    return undefined
  }
  return running
}

/** A check is already running, and the shop has one at a time. */
export class CheckRunningError extends Error {
  constructor() {
    super("A check is already running")
  }
}

/** None of the pages a check was asked to read are the shop's pages still in its store. */
export class NoPagesError extends Error {
  constructor() {
    super("None of those pages are in the store")
  }
}

/**
 * Starts a check and hands it to the queue, which reads the given pages, or else chooses them: up to 250 for a check
 * of the whole store, and one of each kind for a theme publish.
 */
export async function startCheck(
  env: Env,
  shop: string,
  trigger: CheckTrigger,
  pageIds: readonly number[] | null = null,
  now = Date.now()
) {
  if (await runningCheck(env, shop, now)) {
    throw new CheckRunningError()
  }
  const live = pageIds && (await shopPages(env, shop, pageIds)).filter(({ removedAt }) => removedAt === null)
  if (live?.length === 0) {
    throw new NoPagesError()
  }
  await shopSettings(env, shop)
  const created = await database(env)
    .insert(checks)
    .values({ shop, trigger, startedAt: new Date(now) })
    .returning({ id: checks.id })
    .get()
  if (live) {
    await planPages(
      env,
      created.id,
      live.map(({ id }) => id)
    )
  }
  await env.CHECKS.send({ shop, checkId: created.id })
  return created.id
}

async function shopPages(env: Env, shop: string, ids: readonly number[]) {
  const db = database(env)
  const found = []
  for (const part of chunks(ids, 90)) {
    found.push(
      ...(await db
        .select()
        .from(pages)
        .where(and(eq(pages.shop, shop), inArray(pages.id, part)))
        .all())
    )
  }
  return found
}

async function planPages(env: Env, checkId: number, pageIds: readonly number[]) {
  const db = database(env)
  // Three values a row: the check, the page and its outcome.
  for (const part of chunks(pageIds, 30)) {
    await db
      .insert(pageChecks)
      .values(part.map((pageId) => ({ checkId, pageId })))
      .onConflictDoNothing()
  }
}

/** Brings the shop's pages in step with its sitemap: new pages added, missing ones removed, returning ones back. */
async function syncPages(env: Env, shop: string, listed: readonly ListedPage[], now: number) {
  const db = database(env)
  const known = await db.select().from(pages).where(eq(pages.shop, shop)).all()
  const byPath = new Map(known.map((page) => [page.path, page]))
  const listedPaths = new Set(listed.map(({ path }) => path))
  const added = listed.filter(({ path }) => !byPath.has(path))
  for (const part of chunks(added, 12)) {
    await db
      .insert(pages)
      .values(
        part.map((page) => ({
          shop,
          path: page.path,
          kind: page.kind,
          title: page.title ?? null,
          imageUrl: page.image ?? null,
          firstSeenAt: new Date(now)
        }))
      )
      .onConflictDoNothing()
  }
  const gone = known.filter(({ path, removedAt }) => removedAt === null && !listedPaths.has(path)).map(({ id }) => id)
  const back = known.filter(({ path, removedAt }) => removedAt !== null && listedPaths.has(path)).map(({ id }) => id)
  for (const part of chunks(gone, 90)) {
    await db
      .update(pages)
      .set({ removedAt: new Date(now) })
      .where(inArray(pages.id, part))
  }
  for (const part of chunks(back, 90)) {
    await db.update(pages).set({ removedAt: null }).where(inArray(pages.id, part))
  }
  return db
    .select()
    .from(pages)
    .where(and(eq(pages.shop, shop), isNull(pages.removedAt)))
    .all()
}

/** Ends a check: the time, how it ended, and, for a check of the whole store, the alert and the clean-up. */
async function endCheck(
  env: Env,
  checkId: number,
  status: "finished" | "failed" | "password",
  now: number,
  wrongPassword = false
) {
  await database(env)
    .update(checks)
    .set({ status, finishedAt: new Date(now), wrongPassword })
    .where(eq(checks.id, checkId))
}

/** What reading one page gave. */
type PageRead =
  | { outcome: "unreachable" | "gone" }
  | {
      outcome: "checked"
      scripts: PageScript[]
      findings: Finding[]
      title: string | undefined
      image: string | undefined
      resourceId: string | undefined
      /** The live theme, which every page names. */
      theme: { name: string; id: string | undefined } | undefined
    }

const resourceTypes: Record<string, string> = {
  product: "Product",
  collection: "Collection",
  page: "Page",
  article: "Article"
}

/** Reads one page as a visitor would and checks its structured data. */
export async function readPage(
  storefront: Storefront,
  page: { path: string; kind: PageKind }
): Promise<PageRead | Busy> {
  const url = `${storefront.origin}${page.path}`
  const response = await load(url, storefront.cookie, storefront.sign).catch((error: unknown) => unreadable(url, error))
  if (!response) {
    return { outcome: "unreachable" }
  }
  const pageBusy = busy(url, response)
  if (pageBusy) {
    return pageBusy
  }
  if (response.status === 404 || response.status === 410) {
    return { outcome: "gone" }
  }
  if (!response.ok || isPasswordPage(response)) {
    unreadable(url, response)
    return { outcome: "unreachable" }
  }
  const html = await response.text()
  const found = pageScripts(html)
  const summary = pageSummary(html)
  const resource = pageResource(html)
  const type = resource ? resourceTypes[resource.type] : undefined
  return {
    outcome: "checked",
    scripts: found,
    findings: pageFindings(page.kind, found),
    title: summary.title,
    image: summary.image,
    resourceId: resource && type ? `gid://shopify/${type}/${resource.id}` : undefined,
    theme: liveTheme(html)
  }
}

const sourceColumns = (source: ScriptSource) => ({
  kind: source.kind,
  app: source.kind === "app" ? source.app : null
})

/** The live theme's scripts by the theme's ID, read once a queue message, or undefined when they can't be read. */
type ThemeReader = (themeId: string) => Promise<ThemeScripts | undefined>

function themeReader(env: Env, shop: string): ThemeReader {
  const read = new Map<string, Promise<ThemeScripts | undefined>>()
  return (themeId) => {
    const found =
      read.get(themeId) ??
      shopAdmin(env, shop)
        .then((admin) => (admin ? themeScripts(admin, themeId) : undefined))
        .catch((error: unknown) => {
          console.error(`Reading the theme files of ${shop} failed`, error)
          return undefined
        })
    read.set(themeId, found)
    return found
  }
}

/**
 * The theme file that wrote each of a page's scripts, or null for another app's, the embed's, or one no file matches.
 * A script the page sent before, unchanged, keeps its file, so the theme's files are read only for new scripts.
 */
async function scriptFiles(
  env: Env,
  pageId: number,
  read: Extract<PageRead, { outcome: "checked" }>,
  theme: ThemeReader
) {
  const before = await database(env)
    .select({ position: scripts.position, body: scripts.body, file: scripts.file })
    .from(scripts)
    .where(eq(scripts.pageId, pageId))
    .all()
  return Promise.all(
    read.scripts.map(async (script, position) => {
      if (script.source.kind !== "theme") {
        return null
      }
      const kept = before.find((row) => row.position === position && row.body === script.body)?.file
      if (kept) {
        return kept
      }
      const found = read.theme?.id ? await theme(read.theme.id) : undefined
      return found
        ? (writingScript(script.body, found.scripts, sectionNames(script.section, found.sections))?.file ?? null)
        : null
    })
  )
}

/** Keeps what one read of a page gave: its outcome, its scripts, and its findings opened, kept or closed. */
async function recordPage(
  env: Env,
  check: { id: number },
  pageCheck: { id: number; pageId: number; kind: PageKind },
  read: PageRead,
  now: number,
  theme: ThemeReader
) {
  const db = database(env)
  const at = new Date(now)
  await db.update(pageChecks).set({ outcome: read.outcome, checkedAt: at }).where(eq(pageChecks.id, pageCheck.id))
  if (read.outcome === "gone") {
    await db.update(pages).set({ removedAt: at }).where(eq(pages.id, pageCheck.pageId))
    return
  }
  if (read.outcome !== "checked") {
    return
  }
  await db
    .update(pages)
    .set({
      lastCheckedAt: at,
      removedAt: null,
      ...(read.title ? { title: read.title } : {}),
      ...(read.image ? { imageUrl: read.image } : {}),
      ...(read.resourceId ? { resourceId: read.resourceId } : {})
    })
    .where(eq(pages.id, pageCheck.pageId))
  if (read.theme && pageCheck.kind === "home") {
    await db
      .update(checks)
      .set({
        themeName: read.theme.name,
        themeId: read.theme.id ?? null,
        embedOn: read.scripts.some(({ source }) => source.kind === "embed")
      })
      .where(eq(checks.id, check.id))
  }
  const files = await scriptFiles(env, pageCheck.pageId, read, theme)
  await db.delete(scripts).where(eq(scripts.pageId, pageCheck.pageId))
  for (const [position, script] of read.scripts.entries()) {
    await db.insert(scripts).values({
      pageId: pageCheck.pageId,
      position,
      ...sourceColumns(script.source),
      body: script.body,
      file: files[position] ?? null
    })
  }
  const open = await db
    .select({ id: findings.id, rule: findings.rule, sourceKey: findings.sourceKey })
    .from(findings)
    .where(and(eq(findings.pageId, pageCheck.pageId), isNull(findings.closedAt)))
    .all()
  const kept = new Set<number>()
  for (const finding of read.findings) {
    const key = findingKey(finding.sources)
    const existing = open.find((each) => each.rule === finding.rule && each.sourceKey === key && !kept.has(each.id))
    const id =
      existing?.id ??
      (
        await db
          .insert(findings)
          .values({ pageId: pageCheck.pageId, rule: finding.rule, sourceKey: key, openedAt: at })
          .returning({ id: findings.id })
          .get()
      ).id
    kept.add(id)
    await db.delete(findingSources).where(eq(findingSources.findingId, id))
    await db.delete(findingScripts).where(eq(findingScripts.findingId, id))
    for (const [position, source] of finding.sources.entries()) {
      await db.insert(findingSources).values({
        findingId: id,
        position,
        ...sourceColumns(source.source),
        value: source.value ?? null,
        currency: source.currency ?? null
      })
    }
    for (const position of new Set(finding.scripts)) {
      await db.insert(findingScripts).values({ findingId: id, position })
    }
  }
  const closed = open.filter(({ id }) => !kept.has(id)).map(({ id }) => id)
  for (const part of chunks(closed, 90)) {
    await db.update(findings).set({ closedAt: at }).where(inArray(findings.id, part))
  }
}

/** Reads items a few at a time. */
async function inTurns<Item, Result>(items: readonly Item[], atOnce: number, each: (item: Item) => Promise<Result>) {
  const results: Result[] = []
  for (const part of chunks(items, atOnce)) {
    results.push(...(await Promise.all(part.map(each))))
  }
  return results
}

/**
 * Carries a check on by one queue message: chooses its pages the first time, then reads the next few, and sends
 * itself again until every page is read. A check that can't reach the store ends as failed, and one stopped by the
 * store's password ends waiting for it.
 */
export async function continueCheck(env: Env, message: CheckMessage, now = Date.now()) {
  const db = database(env)
  const check = await db
    .select()
    .from(checks)
    .where(and(eq(checks.id, message.checkId), eq(checks.shop, message.shop)))
    .get()
  if (!check || check.status !== "running") {
    return
  }
  if (check.resumesAt) {
    await db.update(checks).set({ resumesAt: null }).where(eq(checks.id, check.id))
  }
  const { storefrontPassword } = await shopSettings(env, check.shop)
  const access = await openStorefront(check.shop, storefrontPassword, await storefrontSigner(env, check.shop, now))
  if (access.status === "busy") {
    await readLater(env, check, message, access.wait, now)
    return
  }
  if (access.status === "password") {
    await endCheck(env, check.id, "password", now, access.wrong)
    return
  }
  if (access.status === "unreachable") {
    await endCheck(env, check.id, "failed", now)
    return
  }
  const { storefront } = access
  // The first message chooses the pages, from the sitemap, unless the check was given them.
  if (!check.origin) {
    const given = await pendingPage(env, check.id)
    if (check.trigger === "scheduled" || check.trigger === "manual" || !given) {
      const listed = await listPages(storefront)
      if (!listed) {
        await endCheck(env, check.id, "failed", now)
        return
      }
      if ("status" in listed) {
        await readLater(env, check, message, listed.wait, now)
        return
      }
      const known = (await syncPages(env, check.shop, listed, now)).map((page) => ({
        ...page,
        lastCheckedAt: page.lastCheckedAt?.getTime() ?? null
      }))
      const chosen =
        check.trigger === "scheduled" || check.trigger === "manual" ? choosePages(known) : templatePages(known)
      await planPages(
        env,
        check.id,
        chosen.map(({ id }) => id)
      )
    }
    await db.update(checks).set({ origin: storefront.origin }).where(eq(checks.id, check.id))
  }
  const next = await db
    .select({ id: pageChecks.id, pageId: pageChecks.pageId, path: pages.path, kind: pages.kind })
    .from(pageChecks)
    .innerJoin(pages, eq(pages.id, pageChecks.pageId))
    .where(and(eq(pageChecks.checkId, check.id), eq(pageChecks.outcome, "pending")))
    .orderBy(asc(pageChecks.id))
    .limit(pagesPerMessage)
    .all()
  const reads = await inTurns(next, pagesAtOnce, (page) => readPage(storefront, page))
  const theme = themeReader(env, check.shop)
  const waits: number[] = []
  for (const [index, page] of next.entries()) {
    const read = reads[index]
    // A page Shopify was too busy to send stays pending for the next message.
    if (read && "status" in read) {
      waits.push(read.wait)
    } else if (read) {
      await recordPage(env, check, page, read, now, theme)
    }
  }
  // Google's verdict on the pages that loaded, for a shop that connected Search Console. It never fails the check.
  const loaded = next.filter((_, index) => {
    const read = reads[index]
    return read !== undefined && !("status" in read) && read.outcome === "checked"
  })
  await inspectPages(env, check.shop, storefront.origin, loaded, now).catch((error: unknown) =>
    console.error(`Search Console inspections for ${check.shop} failed`, error)
  )
  if (waits.length > 0) {
    await readLater(env, check, message, Math.max(...waits), now)
    return
  }
  // A theme published meanwhile can add pages to the check, so it looks again before it ends.
  if (await pendingPage(env, check.id)) {
    await env.CHECKS.send(message)
    return
  }
  await finishCheck(env, check, now)
}

/**
 * Sends the check's message again once a busy store should answer, and keeps when, so the admin can say the check is
 * waiting. A check that has run past the two hours a check gets ends as failed instead, so a store that stays busy
 * doesn't keep it going.
 */
async function readLater(
  env: Env,
  check: typeof checks.$inferSelect,
  message: CheckMessage,
  wait: number,
  now: number
) {
  if (check.startedAt.getTime() < now - staleAfter) {
    await endCheck(env, check.id, "failed", now)
    return
  }
  await database(env)
    .update(checks)
    .set({ resumesAt: new Date(now + wait * 1000) })
    .where(eq(checks.id, check.id))
  await env.CHECKS.send(message, { delaySeconds: wait })
}

const pendingPage = (env: Env, checkId: number) =>
  database(env)
    .select({ id: pageChecks.id })
    .from(pageChecks)
    .where(and(eq(pageChecks.checkId, checkId), eq(pageChecks.outcome, "pending")))
    .get()

/** Ends a check once every page is read, as failed when none loaded, then alerts staff about new errors. */
async function finishCheck(env: Env, check: typeof checks.$inferSelect, now: number) {
  const db = database(env)
  const outcomes = await db
    .select({ outcome: pageChecks.outcome })
    .from(pageChecks)
    .where(eq(pageChecks.checkId, check.id))
    .all()
  const failed = outcomes.length > 0 && outcomes.every(({ outcome }) => outcome === "unreachable")
  await endCheck(env, check.id, failed ? "failed" : "finished", now)
  if (!failed) {
    await alertNewErrors(env, check.shop, check.startedAt.getTime(), now).catch((error: unknown) =>
      console.error(`The structured data alert for ${check.shop} failed`, error)
    )
  }
}

/**
 * Emails staff when a check found errors that weren't open before it, from the shop's verified sending domain, at
 * most once a day. Ignored issues don't count. A shop without a verified domain gets no email.
 */
export async function alertNewErrors(env: Env, shop: string, startedAt: number, now: number) {
  const stored = await shopSettings(env, shop)
  if (!stored.alerts || (stored.lastAlertAt && stored.lastAlertAt.getTime() > now - alertEvery)) {
    return
  }
  const rows = await reportRows(env, shop, now)
  const { newErrors } = checkChanges(rows.pages, rows.findings, rows.ignores, startedAt)
  if (newErrors.length === 0) {
    return
  }
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    return
  }
  const { shop: details } = await request<{ shop: { name: string; email: string } }>(
    admin,
    "query CheckAlert { shop { name email } }"
  )
  const pageCount = new Set(newErrors.flatMap((issue) => issue.pages.map(({ pageId }) => pageId))).size
  await sendBatch(
    env,
    [
      {
        from: fromHeader(env, await shopSender(env, shop), details.name),
        to: stored.alertEmail ?? details.email,
        subject: alertSubject(newErrors.length, details.name),
        html: alertHtml(
          newErrors.length,
          pageCount,
          `https://${shop}/admin/apps/${env.SHOPIFY_CLIENT_ID}/structured-data/issues`
        )
      }
    ],
    `structured-data-alert:${shop}:${new Date(now).toISOString().slice(0, 10)}`
  )
  await database(env)
    .update(settings)
    .set({ lastAlertAt: new Date(now) })
    .where(eq(settings.shop, shop))
}

const plural = (count: number, one: string, other: string) => (count === 1 ? one : other.replace("#", String(count)))

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)

export const alertSubject = (errors: number, shopName: string) =>
  `${plural(errors, "A new structured data error", "# new structured data errors")} on ${shopName}`

/** The alert's body: how many new errors on how many pages, and a link to the Issues page. */
export function alertHtml(errors: number, pageCount: number, link: string) {
  const found = `Merchant Kit found ${plural(errors, "a new structured data error", "# new structured data errors")} on ${plural(pageCount, "1 of your store's pages", "# of your store's pages")}.`
  const effect = "Errors can stop Google from showing price, stock or ratings for these pages in search."
  return [
    `<p style="font-family: sans-serif; font-size: 15px; line-height: 22px;">${escapeHtml(found)}</p>`,
    `<p style="font-family: sans-serif; font-size: 15px; line-height: 22px;">${escapeHtml(effect)}</p>`,
    `<p style="font-family: sans-serif; font-size: 15px;"><a href="${escapeHtml(link)}">Review the issues</a></p>`,
    `<p style="font-family: sans-serif; font-size: 13px; color: #616161;">You get at most 1 of these emails a day. Turn them off on the Issues page.</p>`
  ].join("\n")
}

/**
 * Starts the daily check of each connected shop that has looked at its structured data, in the hour it's due: 6 AM in
 * the shop's time zone, unless one already ran in the last day. The hourly schedule calls it.
 */
export async function scheduleChecks(env: Env, now = Date.now()) {
  const connected = new Set(await connectedShops(env))
  const shops = await database(env).select({ shop: settings.shop, timeZone: settings.timeZone }).from(settings).all()
  for (const { shop, timeZone } of shops) {
    if (!connected.has(shop) || !isCheckHour(now, timeZone)) {
      continue
    }
    try {
      const last = await database(env)
        .select({ startedAt: checks.startedAt })
        .from(checks)
        .where(and(eq(checks.shop, shop), eq(checks.trigger, "scheduled")))
        .orderBy(desc(checks.startedAt))
        .get()
      if (last && last.startedAt.getTime() > now - alertEvery) {
        continue
      }
      await startCheck(env, shop, "scheduled", null, now)
    } catch (error) {
      if (!(error instanceof CheckRunningError)) {
        console.error(`The structured data check for ${shop} didn't start`, error)
      }
    }
  }
}

/**
 * A theme published as the live theme, at a shop that has looked at its structured data: the chart marks it, and one
 * page of each kind is read straight away, so a break shows the same morning. A check already running takes those
 * pages too.
 */
export async function themePublished(env: Env, shop: string, theme: { id: unknown; name: unknown }, now = Date.now()) {
  if ((typeof theme.id !== "number" && typeof theme.id !== "string") || typeof theme.name !== "string") {
    return
  }
  const db = database(env)
  if (!(await db.select({ shop: settings.shop }).from(settings).where(eq(settings.shop, shop)).get())) {
    return
  }
  await db.insert(publishes).values({
    shop,
    themeId: String(theme.id),
    themeName: theme.name,
    publishedAt: new Date(now)
  })
  const known = await db
    .select()
    .from(pages)
    .where(and(eq(pages.shop, shop), isNull(pages.removedAt)))
    .all()
  const templates = templatePages(
    known.map((page) => ({ ...page, lastCheckedAt: page.lastCheckedAt?.getTime() ?? null }))
  )
  const running = await runningCheck(env, shop, now)
  if (running) {
    await planPages(
      env,
      running.id,
      templates.map(({ id }) => id)
    )
    return
  }
  await startCheck(env, shop, "theme", templates.length > 0 ? templates.map(({ id }) => id) : null, now)
}

/**
 * Drops what's older than the chart's longest range: checks, fixed findings, theme publishes, and pages that left the
 * store, with their findings and ignores.
 */
export async function pruneChecks(env: Env, now = Date.now()) {
  const before = new Date(now - keepDays * day)
  const db = database(env)
  await db.delete(checks).where(lt(checks.startedAt, before))
  await db.delete(findings).where(lt(findings.closedAt, before))
  await db.delete(publishes).where(lt(publishes.publishedAt, before))
  await db.delete(pages).where(lt(pages.removedAt, before))
}

/** Erases everything checks kept for a shop. */
export async function forgetShopChecks(env: Env, shop: string) {
  const db = database(env)
  await db.delete(checks).where(eq(checks.shop, shop))
  await db.delete(ignores).where(eq(ignores.shop, shop))
  await db.delete(publishes).where(eq(publishes.shop, shop))
  await db.delete(pages).where(eq(pages.shop, shop))
  await db.delete(settings).where(eq(settings.shop, shop))
}
