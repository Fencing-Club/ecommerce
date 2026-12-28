// Structured data checks: the Worker reads a shop's storefront pages as a visitor would, through a queue a few pages at
// a time, and keeps what each page's structured data got wrong. Each morning at 6 in the shop's time zone it reads up
// to 250 pages, a theme publish reads one page of each kind, and staff can check now or check chosen pages. A check
// can send a scheduled summary of open issues. A shop that connected Search Console also gets Google's
// verdict on each page read. See docs/structured-data-issues.md and docs/search-console.md.
import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm"
import { request } from "../../shared/adminApi"
import {
  choosePages,
  isCheckHour,
  type ListedPage,
  pagesPerCheck,
  sitemapDocument,
  templatePages
} from "../../shared/checkPlan"
import { type CheckStatus, type CheckTrigger, defaultReportFrequency, isCheckFailure } from "../../shared/issuesApi"
import { findingKey, pageFindings } from "../../shared/markupRules"
import {
  liveTheme,
  type PageKind,
  pageResource,
  type PageScript,
  pageSummary,
  safeEvidence,
  scriptEvidence,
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
import { inspectPages } from "./searchConsole"
import { connectedShops, currentShopEvent, type Env, shopAdmin } from "./shopify"
import { deliverCheckAlert } from "./structuredDataAlerts"
import { storefrontGraph } from "./structuredDataGraph"
import { readDocument, sitemapBytes, storefrontTimeout } from "./structuredDataResponse"
import { type ThemeScripts, themeScripts } from "./themeScripts"

/** What the checks queue carries: the check to carry on with. */
export type CheckMessage = Parameters<Env["CHECKS"]["send"]>[0]

/** Pages one queue message reads, and how many at once. */
const pagesPerMessage = 10
const pagesAtOnce = 5

/** A check still running after this long has stopped somewhere, so it counts as failed. */
export const staleAfter = 2 * 60 * 60 * 1000

/** How long checks and fixed findings are kept, which the chart's longest range needs. */
export const keepDays = 90

const day = 24 * 60 * 60 * 1000

/** Allow a shorter local day when the shop changes clocks. */
const minimumCheckInterval = 20 * 60 * 60 * 1000

/** One chance to finish a morning that timed out, three hours after it started. */
const recoveryDelay = staleAfter + 60 * 60 * 1000

const userAgent = "Structured Data check"

/**
 * A storefront page, fetched as a visitor would, with the password's cookie when the store is closed, and signed for
 * its host so Shopify doesn't throttle the check. A request with the cookie never follows a redirect.
 */
const load = (url: string, cookie: string | undefined, sign: Signer, direct = false) =>
  visit(url, { "user-agent": userAgent, ...(cookie ? { cookie } : {}) }, sign, !cookie && !direct)

/** A closed store sends every page to /password. */
const isPasswordPage = (response: Response) => new URL(response.url).pathname.startsWith("/password")

type ReadStage = "home" | "password" | "preview" | "sitemap" | "page"

/** Distinguish access failures from a busy page without logging URLs, responses or credentials. */
function unreadable(stage: ReadStage, outcome: unknown): null {
  console.warn("Storefront read failed", { stage, status: outcome instanceof Response ? outcome.status : "network" })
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

function busy(stage: ReadStage, response: Response, waits = checkWait): Busy | undefined {
  if (!isBusy(response)) {
    return undefined
  }
  unreadable(stage, response)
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
  waits = checkWait,
  passwordOrigin?: string | null
): Promise<StorefrontAccess> {
  const homeUrl = `https://${shop}/`
  const home = await load(homeUrl, undefined, sign).catch((error: unknown) => unreadable("home", error))
  if (!home) {
    return { status: "unreachable" }
  }
  const homeBusy = busy("home", home, waits)
  if (homeBusy) {
    return homeBusy
  }
  const { origin } = new URL(home.url)
  if (!isPasswordPage(home)) {
    if (!home.ok) {
      unreadable("home", home)
      return { status: "unreachable" }
    }
    return { status: "open", storefront: { origin, cookie: undefined, sign } }
  }
  if (!password || origin !== passwordOrigin || !origin.startsWith("https://")) {
    return { status: "password", wrong: false }
  }
  const login = await fetch(`${origin}/password`, {
    method: "POST",
    signal: AbortSignal.timeout(storefrontTimeout),
    redirect: "manual",
    headers: {
      "user-agent": userAgent,
      "content-type": "application/x-www-form-urlencoded",
      ...sign(`${origin}/password`)
    },
    body: new URLSearchParams({ form_type: "storefront_password", utf8: "✓", password })
  }).catch((error: unknown) => unreadable("password", error))
  if (!login) {
    return { status: "unreachable" }
  }
  const loginBusy = busy("password", login, waits)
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
  const opened = await load(`${origin}/`, cookie, sign).catch((error: unknown) => unreadable("preview", error))
  if (!opened) {
    return { status: "unreachable" }
  }
  const openedBusy = busy("preview", opened, waits)
  if (openedBusy) {
    return openedBusy
  }
  return !opened.ok || new URL(opened.url).origin !== origin || isPasswordPage(opened)
    ? { status: "password", wrong: true }
    : { status: "open", storefront: { origin, cookie, sign } }
}

type Discovery = NonNullable<typeof checks.$inferSelect.discovery>
const filesPerMessage = 10
const listingsPerMessage = 480

async function documentAt({ origin, cookie, sign }: Storefront, url: string) {
  const response = await load(url, cookie, sign, true).catch((error: unknown) => unreadable("sitemap", error))
  if (!response) {
    return null
  }
  const retry = busy("sitemap", response)
  if (retry) {
    return retry
  }
  if (response.status !== 200 || response.url !== url) {
    return null
  }
  const xml = await readDocument(response, sitemapBytes)
  if (!xml) {
    return null
  }
  const data = sitemapDocument(xml, origin)
  if (!data) {
    return null
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(origin + "\n" + xml))
  return { ...data, digest: Array.from(new Uint8Array(digest)).join("-") }
}

/** A completed index is the retirement boundary. Each queue delivery can safely repeat its last window. */
async function discover(env: Env, check: typeof checks.$inferSelect, store: Storefront, now: number) {
  const db = database(env)
  const { shop, id } = check
  const state: Discovery = check.discovery ?? { root: "", file: 0, offset: 0, retries: 0, skipped: 0 }
  const checkpoint = async (wait: number, throttled = false) => {
    await db
      .update(checks)
      .set({ discovery: state })
      .where(and(eq(checks.id, id), eq(checks.status, "running")))
    return { wait, throttled }
  }
  const retry = async () => (++state.retries > 2 ? null : checkpoint(checkWait.least))
  const root = await documentAt(store, store.origin + "/sitemap.xml")
  if (!root) {
    return retry()
  }
  if ("status" in root) {
    return { wait: root.wait, throttled: true }
  }
  if (state.root && root.digest !== state.root) {
    return null
  }
  state.root = root.digest
  if (!state.file && root.index) {
    state.skipped = root.skipped
  }
  const files = root.index ? root.files : [store.origin + "/sitemap.xml"]
  let remaining = listingsPerMessage
  if (!state.file && !state.offset) {
    await syncPages(env, shop, id, [{ path: "/", kind: "home", title: undefined, image: undefined }], now)
  }
  for (let n = 0; n < filesPerMessage && remaining > 0 && state.file < files.length; n++) {
    const url = files[state.file]
    if (!url) {
      return null
    }
    const doc = root.index ? await documentAt(store, url) : root
    if (!doc) {
      return retry()
    }
    if ("status" in doc) {
      return checkpoint(doc.wait, true)
    }
    if (doc.index || (state.digest && state.digest !== doc.digest)) {
      return null
    }
    const part = doc.pages.slice(state.offset, state.offset + remaining)
    await syncPages(env, shop, id, part, now)
    remaining -= part.length
    state.offset += part.length
    state.retries = 0
    if (state.offset < doc.pages.length) {
      state.digest = doc.digest
      return checkpoint(0)
    }
    state.skipped += doc.skipped
    state.offset = 0
    delete state.digest
    state.file++
  }
  if (state.file < files.length) {
    return checkpoint(0)
  }
  const missing = and(eq(pages.shop, shop), isNull(pages.removedAt), or(isNull(pages.seenIn), lt(pages.seenIn, id)))
  const retired = await db
    .update(pages)
    .set({ removedAt: new Date(now) })
    .where(inArray(pages.id, db.select({ id: pages.id }).from(pages).where(missing).limit(listingsPerMessage)))
    .returning({ id: pages.id })
  if (retired.length === listingsPerMessage) {
    return checkpoint(0)
  }
  state.complete = true
  await checkpoint(0)
  return { complete: true }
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

const defaultSettings = {
  alerts: true,
  alertFrequency: defaultReportFrequency,
  alertEmail: null,
  storefrontPassword: null,
  passwordOrigin: null,
  lastAlertAt: null
}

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
  await database(env)
    .insert(settings)
    .values({ shop, timeZone })
    .onConflictDoUpdate({ target: settings.shop, set: { timeZone } })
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
  if (running && running.startedAt.getTime() <= now - staleAfter) {
    await endCheck(env, running.id, "timeout", now)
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
  now = Date.now(),
  retryOf?: Pick<typeof checks.$inferSelect, "id" | "origin"> | null
) {
  if (await runningCheck(env, shop, now)) {
    throw new CheckRunningError()
  }
  const live = pageIds && (await shopPages(env, shop, pageIds)).filter(({ removedAt }) => removedAt === null)
  if (live && (live.length === 0 || live.length !== pageIds?.length)) {
    throw new NoPagesError()
  }
  await shopSettings(env, shop)
  // A second scheduler or a staff check can win while this one is reading the settings.
  // Guard first visits (null) and restarts against a newer check, even if it already finished.
  const recovery =
    retryOf === undefined
      ? sql``
      : sql`and (
    select id from structured_data_checks where shop=${shop} order by started_at desc, id desc limit 1
  ) is ${retryOf?.id ?? null}`
  // Only a pending-page retry reuses the original sitemap. Fresh attempts discover their own pages.
  const discovery =
    trigger === "scheduled" && live && retryOf?.origin
      ? sql`(select discovery from structured_data_checks
          where id=${retryOf.id} and shop=${shop} and origin=${retryOf.origin} and trigger='scheduled')`
      : sql`null`
  const [created] = await database(env).all<{ id: number }>(sql`
    insert into structured_data_checks (shop, trigger, started_at, origin, discovery)
    select ${shop}, ${trigger}, ${now}, ${retryOf?.origin ?? null}, ${discovery}
    where not exists (select 1 from structured_data_checks where shop=${shop} and status='running')
    ${recovery}
    returning id
  `)
  if (!created) {
    throw new CheckRunningError()
  }
  try {
    if (live) {
      await planPages(
        env,
        created.id,
        live.map(({ id }) => id)
      )
    }
    await env.CHECKS.send({ shop, checkId: created.id })
    return created.id
  } catch (error) {
    await endCheck(env, created.id, "failed", now)
    throw new CheckQueueError("Could not submit check", { cause: error })
  }
}

export class CheckQueueError extends Error {}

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

/** A returning URL retains its original page ID. */
async function syncPages(env: Env, shop: string, id: number, listed: readonly ListedPage[], now: number) {
  const db = database(env)
  for (const part of chunks(listed, 12)) {
    await db
      .insert(pages)
      .values(
        part.map((page) => ({
          shop,
          path: page.path,
          kind: page.kind,
          title: page.title ?? null,
          imageUrl: page.image ?? null,
          firstSeenAt: new Date(now),
          seenIn: id
        }))
      )
      .onConflictDoUpdate({
        target: [pages.shop, pages.path],
        set: { seenIn: id, removedAt: null },
        setWhere: or(isNull(pages.seenIn), lt(pages.seenIn, id))
      })
  }
}

/** A late queue delivery cannot reopen a stopped check or finish the same check twice. */
async function endCheck(
  env: Env,
  checkId: number,
  status: Exclude<CheckStatus, "running">,
  now: number,
  { wrongPassword = false, requireComplete = false } = {}
) {
  return database(env)
    .update(checks)
    .set({ status, finishedAt: new Date(now), wrongPassword })
    .where(
      and(
        eq(checks.id, checkId),
        eq(checks.status, "running"),
        requireComplete
          ? sql`not exists (select 1 from structured_data_page_checks where check_id=${checkId} and outcome='pending')`
          : undefined
      )
    )
    .returning()
    .get()
}

/** What reading one page gave. */
type PageRead =
  | { outcome: "unreachable" | "gone" }
  | {
      outcome: "checked"
      url: URL
      template: string | null
      active: boolean
      scripts: PageScript[]
      privateScripts: Set<number>
      inlineProduct?: Record<string, unknown>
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
  const response = await load(url, storefront.cookie, storefront.sign, true).catch((error: unknown) =>
    unreadable("page", error)
  )
  if (!response) {
    return { outcome: "unreachable" }
  }
  const pageBusy = busy("page", response)
  if (pageBusy) {
    return pageBusy
  }
  if (response.redirected || response.url !== url) {
    return { outcome: "unreachable" }
  }
  if (response.status === 404 || response.status === 410) {
    return { outcome: "gone" }
  }
  if (!response.ok || isPasswordPage(response)) {
    unreadable("page", response)
    return { outcome: "unreachable" }
  }
  const html = await readDocument(response)
  if (!html) {
    return { outcome: "unreachable" }
  }
  const graph = await storefrontGraph(html, url)
  if (!graph.complete) {
    return { outcome: "unreachable" }
  }
  const found = graph.scripts
  if (
    page.kind === "product" &&
    !graph.inlineProduct &&
    (graph.inline.has("Product") || graph.inline.has("ProductGroup")) &&
    !graph.observations.some(
      (o) =>
        o.property === "@type" &&
        Array.isArray(o.value) &&
        o.value.some((t) => typeof t === "string" && /^https?:\/\/schema\.org\/Product(Group)?$/.test(t))
    )
  ) {
    return { outcome: "unreachable" }
  }
  const summary = pageSummary(html)
  const resource = pageResource(html)
  const type = resource ? resourceTypes[resource.type] : undefined
  return {
    outcome: "checked",
    url: new URL(url),
    template:
      html.match(/<meta name="store-schema-facts" content="v1"[^>]*data-template="([\w.-]{1,128})"/i)?.[1] ?? null,
    active: html.includes('<meta name="store-schema-facts" content="v1"'),
    scripts: found,
    privateScripts: new Set(graph.observations.filter((o) => graph.privateSubjects.has(o.entity)).map((o) => o.script)),
    inlineProduct: graph.inlineProduct,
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
        .catch(() => {
          console.error("Could not read the published theme files")
          return undefined
        })
    read.set(themeId, found)
    return found
  }
}

/** Revalidate even unchanged HTML. Different theme revisions can render the same script. */
async function scriptFiles(read: Extract<PageRead, { outcome: "checked" }>, theme: ThemeReader) {
  const found =
    read.theme?.id && read.scripts.some((script) => script.source.kind === "unknown")
      ? await theme(read.theme.id)
      : undefined
  return read.scripts.map((script) => {
    if (!found || script.source.kind !== "unknown") {
      return null
    }
    const match = writingScript(script.body, found.scripts, sectionNames(script.section, found.sections))
    return match?.file ?? null
  })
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
  const complete = () =>
    db.update(pageChecks).set({ outcome: read.outcome, checkedAt: at }).where(eq(pageChecks.id, pageCheck.id))
  if (read.outcome !== "checked") {
    await db
      .update(pages)
      .set(read.outcome === "gone" ? { removedAt: at } : { lastAttemptAt: at })
      .where(eq(pages.id, pageCheck.pageId))
    await complete()
    return
  }
  if (read.theme && pageCheck.kind === "home") {
    await db
      .update(checks)
      .set({
        themeName: read.theme.name,
        themeId: read.theme.id ?? null,
        embedOn: read.active || read.scripts.some(({ source }) => source.kind === "embed")
      })
      .where(eq(checks.id, check.id))
  }
  const files = await scriptFiles(read, theme)
  for (const [position, script] of read.scripts.entries()) {
    if (files[position]) {
      script.source = { kind: "theme" }
    }
  }
  const verified = pageFindings(pageCheck.kind, read.scripts, read.inlineProduct, read.url)
  await db.delete(scripts).where(eq(scripts.pageId, pageCheck.pageId))
  for (const [position, script] of read.scripts.entries()) {
    await db.insert(scripts).values({
      pageId: pageCheck.pageId,
      position,
      ...sourceColumns(script.source),
      body: scriptEvidence(script.body, read.privateScripts.has(position)),
      file: files[position] ?? null
    })
  }
  const open = await db
    .select({ id: findings.id, rule: findings.rule, sourceKey: findings.sourceKey })
    .from(findings)
    .where(and(eq(findings.pageId, pageCheck.pageId), isNull(findings.closedAt)))
    .all()
  const kept = new Set<number>()
  for (const finding of verified) {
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
        value: source.value ? safeEvidence(source.value) : null,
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
  // A failed evidence write must leave this page pending for the queue retry.
  await db
    .update(pages)
    .set({
      lastCheckedAt: at,
      lastAttemptAt: at,
      template: read.template,
      removedAt: null,
      ...(read.title ? { title: read.title } : {}),
      ...(read.image ? { imageUrl: read.image } : {}),
      ...(read.resourceId ? { resourceId: read.resourceId } : {})
    })
    .where(eq(pages.id, pageCheck.pageId))
  await complete()
}

/** After a throttle, keep completed reads and leave any unstarted pages pending for the next message. */
async function readPages(storefront: Storefront, pages: readonly { path: string; kind: PageKind }[]) {
  const results: (PageRead | Busy)[] = []
  for (const part of chunks(pages, pagesAtOnce)) {
    const reads = await Promise.all(part.map((page) => readPage(storefront, page)))
    results.push(...reads)
    if (reads.some((read) => "status" in read)) {
      break
    }
  }
  return results
}

/**
 * Carries a check on by one queue message: chooses its pages the first time, then reads the next few, and sends
 * itself again until every page is read. A check that can't reach the store ends as unreachable, and one stopped by the
 * store's password ends waiting for it.
 */
export async function continueCheck(env: Env, message: CheckMessage, redelivered = false, now = Date.now()) {
  const db = database(env)
  const check = await db
    .select()
    .from(checks)
    .where(and(eq(checks.id, message.checkId), eq(checks.shop, message.shop)))
    .get()
  if (message.alertRetry !== undefined) {
    if (check && (message.alertRetry === 0 || message.alertRetry === 1 || message.alertRetry === 2)) {
      await deliverCheckAlert(env, check, now, message, redelivered)
    }
    return
  }
  // Only the delivery message carries the destination fingerprints. Never re-prepare a finished crawl.
  if (!check || check.status !== "running") {
    return
  }
  if (!(await currentShopEvent(env, check.shop, check.startedAt.getTime()))) {
    await endCheck(env, check.id, "interrupted", now)
    return
  }
  if (check.startedAt.getTime() <= now - staleAfter) {
    await endCheck(env, check.id, "timeout", now)
    return
  }
  if (check.resumesAt) {
    await db.update(checks).set({ resumesAt: null }).where(eq(checks.id, check.id))
  }
  const { storefrontPassword, passwordOrigin } = await shopSettings(env, check.shop)
  const access = await openStorefront(
    check.shop,
    storefrontPassword,
    await storefrontSigner(env, check.shop, now),
    undefined,
    passwordOrigin
  )
  if (access.status === "busy") {
    await readLater(env, check, message, access.wait, now)
    return
  }
  if (access.status === "password") {
    await endCheck(env, check.id, "password", now, { wrongPassword: access.wrong })
    return
  }
  if (access.status === "unreachable") {
    await endCheck(env, check.id, "unreachable", now)
    return
  }
  const { storefront } = access
  if (check.origin && check.origin !== storefront.origin) {
    await endCheck(env, check.id, "failed", now)
    return
  }
  // The first message chooses the pages, from the sitemap, unless the check was given them.
  if (!check.origin) {
    const given = await pendingPage(env, check.id)
    if (check.trigger === "scheduled" || check.trigger === "manual" || !given) {
      const listed = await discover(env, check, storefront, now)
      if (!listed) {
        await endCheck(env, check.id, "failed", now)
        return
      }
      if ("wait" in listed) {
        return readLater(env, check, message, listed.wait, now, listed.throttled)
      }
      const candidates = await db
        .select({ id: pages.id, kind: pages.kind, template: pages.template, last: pages.lastAttemptAt })
        .from(pages)
        .where(and(eq(pages.shop, check.shop), isNull(pages.removedAt)))
        .orderBy(asc(pages.lastAttemptAt), asc(pages.id))
        .limit(pagesPerCheck)
        .all()
      const known = candidates.map((page) => ({ ...page, lastCheckedAt: page.last?.getTime() ?? null }))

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
  const reads = await readPages(storefront, next)
  // A pause, deletion or theme publish can invalidate a batch while the storefront responds.
  const current = await db
    .select({ id: pageChecks.id })
    .from(pageChecks)
    .innerJoin(checks, eq(checks.id, pageChecks.checkId))
    .where(
      and(
        eq(checks.id, check.id),
        eq(checks.status, "running"),
        eq(pageChecks.outcome, "pending"),
        inArray(
          pageChecks.id,
          next.map(({ id }) => id)
        )
      )
    )
    .all()
  const pending = new Set(current.map(({ id }) => id))
  const theme = themeReader(env, check.shop)
  const waits: number[] = []
  for (const [index, page] of next.entries()) {
    if (!pending.has(page.id)) {
      continue
    }
    const read = reads[index]
    // A page Shopify was too busy to send stays pending for the next message.
    if (read && "status" in read) {
      waits.push(read.wait)
    } else if (read) {
      await recordPage(env, check, page, read, now, theme)
    }
  }
  // Google's verdict on the pages that loaded, for a shop that connected Search Console. It never fails the check.
  const loaded = next.filter((page, index) => {
    const read = reads[index]
    return pending.has(page.id) && read !== undefined && !("status" in read) && read.outcome === "checked"
  })
  await inspectPages(env, check.shop, storefront.origin, loaded, now).catch(() =>
    console.error(`Search Console inspections for ${check.shop} failed`)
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
 * waiting. Stop if the next attempt would exceed the time limit. A discovery checkpoint alone is not evidence of
 * Shopify throttling, so it keeps no time.
 */
async function readLater(
  env: Env,
  check: typeof checks.$inferSelect,
  message: CheckMessage,
  wait: number,
  now: number,
  throttled = true
) {
  if (now + wait * 1000 >= check.startedAt.getTime() + staleAfter) {
    await endCheck(env, check.id, throttled ? "busy" : "timeout", now)
    return
  }
  if (throttled) {
    await database(env)
      .update(checks)
      .set({ resumesAt: new Date(now + wait * 1000) })
      .where(eq(checks.id, check.id))
  }
  await env.CHECKS.send(message, { delaySeconds: wait })
}

const pendingPage = (env: Env, checkId: number) =>
  database(env)
    .select({ id: pageChecks.id })
    .from(pageChecks)
    .innerJoin(checks, eq(checks.id, pageChecks.checkId))
    .where(and(eq(pageChecks.checkId, checkId), eq(checks.status, "running"), eq(pageChecks.outcome, "pending")))
    .get()

/** Ends a check once every page is read. Only a successful check can send a summary. */
async function finishCheck(env: Env, check: typeof checks.$inferSelect, now: number) {
  const db = database(env)
  const outcomes = await db
    .selectDistinct({ outcome: pageChecks.outcome })
    .from(pageChecks)
    .where(eq(pageChecks.checkId, check.id))
    .all()
  const failed = outcomes.length === 1 && outcomes[0]?.outcome === "unreachable"
  if (!failed) {
    await db.run(sql`delete from structured_data_ignores
      where shop=${check.shop} and exists (
        select 1 from structured_data_checks where id=${check.id} and status='running'
      ) and not exists (
        select 1 from structured_data_findings f join structured_data_pages p on p.id=f.page_id
        where p.shop=${check.shop} and p.removed_at is null and f.closed_at is null
        and f.rule=structured_data_ignores.rule and f.source_key=structured_data_ignores.source_key
        and (structured_data_ignores.page_id is null or f.page_id=structured_data_ignores.page_id)
      )`)
  }
  const ended = await endCheck(env, check.id, failed ? "failed" : "finished", now, { requireComplete: true })
  if (ended?.status === "finished") {
    await deliverCheckAlert(env, ended, now)
  } else if (!ended && (await pendingPage(env, check.id))) {
    await env.CHECKS.send({ shop: check.shop, checkId: check.id })
  }
}

/**
 * The hourly schedule starts checks at 6 AM for connected shops with a known time zone. The daily refresh
 * initializes this setting even for shops whose staff have never opened the page.
 */
export async function scheduleChecks(env: Env, now = Date.now()) {
  const connected = new Set(await connectedShops(env))
  const shops = await database(env).select({ shop: settings.shop, timeZone: settings.timeZone }).from(settings).all()
  for (const { shop, timeZone } of shops) {
    try {
      if (!connected.has(shop)) {
        continue
      }
      const recovery = isCheckHour(now - recoveryDelay, timeZone)
      if (!recovery && !isCheckHour(now, timeZone)) {
        continue
      }
      if (recovery && (await runningCheck(env, shop, now))) {
        continue
      }
      const last = await database(env)
        .select({
          id: checks.id,
          startedAt: checks.startedAt,
          finishedAt: checks.finishedAt,
          status: checks.status,
          origin: checks.origin
        })
        .from(checks)
        .where(and(eq(checks.shop, shop), eq(checks.trigger, "scheduled")))
        .orderBy(desc(checks.startedAt), desc(checks.id))
        .get()
      if (recovery) {
        if (
          last &&
          isCheckFailure(last.status) &&
          last.startedAt.getTime() > now - recoveryDelay - 60 * 60 * 1000 &&
          isCheckHour(last.startedAt.getTime(), timeZone) &&
          (await currentShopEvent(env, shop, last.startedAt.getTime()))
        ) {
          if (!last.origin) {
            await startCheck(env, shop, "scheduled", null, now, last)
          } else if (
            last.status === "busy" ||
            last.status === "timeout" ||
            (last.finishedAt && last.finishedAt.getTime() - last.startedAt.getTime() >= staleAfter)
          ) {
            // Resume pending pages only when the time budget ran out. Keep its origin pinned and the old attempt terminal.
            const remaining = await database(env)
              .select({ id: pages.id })
              .from(pageChecks)
              .innerJoin(pages, eq(pages.id, pageChecks.pageId))
              .where(
                and(
                  eq(pageChecks.checkId, last.id),
                  eq(pageChecks.outcome, "pending"),
                  eq(pages.shop, shop),
                  isNull(pages.removedAt)
                )
              )
              .orderBy(asc(pageChecks.id))
              .limit(pagesPerCheck + 1)
              .all()
            if (remaining.length && remaining.length <= pagesPerCheck) {
              await startCheck(
                env,
                shop,
                "scheduled",
                remaining.map(({ id }) => id),
                now,
                last
              )
            }
          }
        }
        continue
      }
      if (last && last.startedAt.getTime() > now - minimumCheckInterval) {
        continue
      }
      await startCheck(env, shop, "scheduled", null, now)
    } catch (error) {
      if (!(error instanceof CheckRunningError)) {
        console.error("Structured data check could not start", { shop })
      }
    }
  }
}

/**
 * A theme published as the live theme, at a shop with check settings: the chart marks it, and one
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
  // Rank in SQLite so a large catalog never crosses the Worker boundary. Give each kind a turn first.
  const templates = await db.all<{ id: number }>(sql`
    with samples as (
      select id, kind, last_checked_at,
        row_number() over (partition by kind, coalesce(template, kind) order by last_checked_at, id) as sample
      from structured_data_pages where shop=${shop} and removed_at is null
    )
    select id from samples where sample=1
    order by row_number() over (partition by kind order by last_checked_at, id), last_checked_at, id
    limit ${pagesPerCheck}
  `)
  const ids = templates.map(({ id }) => id)
  // A new theme may produce the same HTML from a different file.
  await db
    .update(scripts)
    .set({ file: null })
    .where(inArray(scripts.pageId, db.select({ id: pages.id }).from(pages).where(eq(pages.shop, shop))))
  const running = await runningCheck(env, shop, now)
  if (running && ids.length) {
    // Replace the row IDs too. Reads already in flight for the old theme cannot complete the new work.
    const queued = await db.all<{ id: number }>(sql`
      insert or replace into structured_data_page_checks (check_id, page_id, outcome)
      select structured_data_checks.id, value, 'pending' from structured_data_checks, json_each(${JSON.stringify(ids)})
      where structured_data_checks.id=${running.id} and status='running'
      returning id
    `)
    if (queued.length) {
      return
    }
  } else if (running) {
    return
  }
  await startCheck(env, shop, "theme", ids.length ? ids : null, now)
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
