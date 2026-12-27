import { type Feature, type RuleId, ruleFeatures } from "./markupRules"
import type { PageKind } from "./pageMarkup"
/**
 * Search Console: Google's own view of a store's structured data, for a store that connects its Google account. The
 * Worker asks Google's URL Inspection API about each page a check reads and Search Analytics for how often products
 * showed as rich results; this file reads Google's answers and turns them into what the Issues page shows. See
 * docs/search-console.md.
 */
import { isObject } from "./valueGuards"

/** The one Google permission Merchant Kit asks for: reading Search Console. */
export const searchConsoleScope = "https://www.googleapis.com/auth/webmasters.readonly"

/** Google's verdicts, as URL Inspection gives them: PASS is valid, FAIL an error, NEUTRAL excluded. */
export const verdicts = ["PASS", "PARTIAL", "FAIL", "NEUTRAL", "VERDICT_UNSPECIFIED"] as const
export type Verdict = (typeof verdicts)[number]

const isVerdict = (value: unknown): value is Verdict => verdicts.some((verdict) => verdict === value)

/** A problem Google found in one of a page's rich results. */
export type GoogleIssue = {
  /** The rich result, as Google names it, such as `Merchant listings`. */
  type: string
  severity: "error" | "warning"
  /** Google's words, such as `Missing field "price" (in "offers")`. */
  message: string
}

/** What URL Inspection says about a page, from the copy of it in Google's index. */
export type Inspection = {
  /** Google's own URL Inspection link, when available for the connected property. */
  inspectionLink?: string | null
  /** PASS when the page is in Google's index. */
  indexVerdict: Verdict
  /** When Google last crawled the page. */
  lastCrawlAt: number | null
  /** Google's verdict on the page's rich results, or null when it found none. */
  richVerdict: Verdict | null
  issues: GoogleIssue[]
}

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

const time = (value: unknown) => {
  const parsed = typeof value === "string" ? Date.parse(value) : Number.NaN
  return Number.isNaN(parsed) ? null : parsed
}

/** A URL Inspection answer, or null when it isn't one. */
export function readInspection(body: unknown, siteUrl: string): Inspection | null {
  const result = isObject(body) ? body.inspectionResult : undefined
  const index = isObject(result) ? result.indexStatusResult : undefined
  if (!isObject(result) || !isObject(index)) {
    return null
  }
  const rich = result.richResultsResult
  // One page can repeat the same warning for every variant. Keep each distinct problem once.
  const issues = new Map<string, GoogleIssue>()
  for (const detected of isObject(rich) ? listOf(rich.detectedItems) : []) {
    if (!isObject(detected) || typeof detected.richResultType !== "string") {
      continue
    }
    for (const item of listOf(detected.items)) {
      for (const issue of isObject(item) ? listOf(item.issues) : []) {
        if (isObject(issue) && typeof issue.issueMessage === "string") {
          const problem: GoogleIssue = {
            type: detected.richResultType,
            severity: issue.severity === "ERROR" ? "error" : "warning",
            message: issue.issueMessage
          }
          issues.set(JSON.stringify(problem), problem)
        }
      }
    }
  }
  const verdict = (value: unknown) => (isVerdict(value) ? value : "VERDICT_UNSPECIFIED")
  return {
    inspectionLink: inspectionLink(siteUrl, result.inspectionResultLink),
    indexVerdict: verdict(index.verdict),
    lastCrawlAt: time(index.lastCrawlTime),
    richVerdict: isObject(rich) ? verdict(rich.verdict) : null,
    issues: [...issues.values()].sort((a, b) => Number(b.severity === "error") - Number(a.severity === "error"))
  }
}

/** A Search Console property the account can see, as Google's sites list gives it. */
export type Site = { siteUrl: string; permissionLevel: string }

/** The properties in a sites list answer. */
export function readSites(body: unknown): Site[] {
  return listOf(isObject(body) ? body.siteEntry : undefined).flatMap((entry) =>
    isObject(entry) && typeof entry.siteUrl === "string" && typeof entry.permissionLevel === "string"
      ? [{ siteUrl: entry.siteUrl, permissionLevel: entry.permissionLevel }]
      : []
  )
}

/** Normalize the path boundary before comparing properties or querying Google. */
export function searchScope(address: string) {
  const url = new URL(address)
  return url.origin + url.pathname.replace(/\/?$/, "/")
}

/** Prefer the narrowest verified URL prefix covering the scope. A parent domain needs the same page filter. */
export function storeProperty(origin: string, sites: readonly Site[]): string | null {
  const { hostname } = new URL(origin)
  const scope = searchScope(origin)
  const readable = sites
    .filter(({ permissionLevel }) => ["siteOwner", "siteFullUser", "siteRestrictedUser"].includes(permissionLevel))
    .map((site) => site.siteUrl)
  const domains = readable.filter((site) => {
    if (!site.startsWith("sc-domain:")) {
      return false
    }
    const domain = site.slice(10).toLowerCase()
    return hostname === domain || hostname.endsWith("." + domain)
  })
  const prefixes = readable.filter((site) => {
    if (!URL.canParse(site)) {
      return false
    }
    const url = new URL(site)
    return !url.search && !url.hash && !url.username && !url.password && scope.startsWith(searchScope(site))
  })
  const longest = (a: string, b: string) => b.length - a.length
  return prefixes.sort(longest)[0] ?? domains.sort(longest)[0] ?? null
}

/** Search Console's own page for a property, or its start page without one. */
export const searchConsoleLink = (siteUrl?: string | null) =>
  siteUrl
    ? `https://search.google.com/search-console?resource_id=${encodeURIComponent(siteUrl)}`
    : "https://search.google.com/search-console"

/** Search Console's page for adding a property, for a store whose connected account has none for it. */
export const addSiteLink = "https://search.google.com/search-console/welcome"

/** Google issues an opaque inspection ID. A storefront URL in its place gives a 404. */
export function inspectionLink(siteUrl: string, candidate: unknown): string | null {
  if (typeof candidate !== "string" || candidate.length > 4096 || !URL.canParse(candidate)) {
    return null
  }
  const url = new URL(candidate)
  const properties = url.searchParams.getAll("resource_id")
  const ids = url.searchParams.getAll("id")
  if (
    url.origin !== "https://search.google.com" ||
    url.pathname !== "/search-console/inspect" ||
    url.username ||
    url.password ||
    properties.length !== 1 ||
    properties[0] !== siteUrl ||
    ids.length !== 1 ||
    !/^[\w-]{1,512}={0,2}$/.test(ids[0])
  ) {
    return null
  }
  return url.origin + url.pathname + "?" + new URLSearchParams({ resource_id: siteUrl, id: ids[0] })
}

/**
 * The search appearances that are products shown as rich results, as Search Analytics names them: product snippets
 * in the web results, and merchant listings in Google's shopping features.
 */
export const productAppearances = ["PRODUCT_SNIPPETS", "MERCHANT_LISTINGS"] as const

/** How many days of rich result impressions the Issues page counts. */
export const impressionDays = 30

/** One day's impressions for one appearance, as Search Analytics gives them, by date in Google's time (Pacific). */
export type ImpressionRow = { date: string; impressions: number }

/** The days in a Search Analytics answer grouped by date. */
export function readImpressions(body: unknown): ImpressionRow[] {
  return listOf(isObject(body) ? body.rows : undefined).flatMap((row) => {
    const [date] = isObject(row) ? listOf(row.keys) : []
    const impressions = isObject(row) ? row.impressions : undefined
    return typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && typeof impressions === "number"
      ? [{ date, impressions }]
      : []
  })
}

/** The store's pages by Google's verdict, for the Issues page's Google card. */
export type GooglePages = { valid: number; errors: number; notIndexed: number; noMarkup: number }

/**
 * Counts pages by what Google says: not in its index, in it without rich result markup, with a rich result error, or
 * valid. Each page counts once.
 */
export function googlePages(inspections: readonly Pick<Inspection, "indexVerdict" | "richVerdict">[]): GooglePages {
  const counts: GooglePages = { valid: 0, errors: 0, notIndexed: 0, noMarkup: 0 }
  for (const { indexVerdict, richVerdict } of inspections) {
    if (indexVerdict !== "PASS") {
      counts.notIndexed += 1
    } else if (richVerdict === "FAIL") {
      counts.errors += 1
    } else if (richVerdict === "PASS" || richVerdict === "PARTIAL") {
      counts.valid += 1
    } else {
      counts.noMarkup += 1
    }
  }
  return counts
}

/** The rich results each feature's problems show under, as URL Inspection names them. */
const featureTypes: Record<Feature, RegExp> = {
  merchantListings: /merchant listing/i,
  productSnippets: /product snippet|review snippet/i,
  articles: /article/i,
  organization: /organization|logo/i,
  localBusiness: /local business/i,
  breadcrumbs: /breadcrumb/i
}

/**
 * The problems of Google's that mean the same as a Merchant Kit rule, by Google's message. Rules Google has no
 * message for, such as Merchant Kit's own duplicate markup checks, aren't here, so Google says nothing about them.
 */
const googleMessages: Partial<Record<RuleId, RegExp>> = {
  "no-name": /^Missing field "name"/,
  "no-price": /^Missing field "(price|offers)"|^Either "offers"/,
  "price-zero": /^Invalid .*"price"|"price".*(zero|positive)/i,
  "no-currency": /^Missing field "priceCurrency"/,
  "no-image": /^Missing field "image"/,
  "invalid-rating": /"(aggregateRating|ratingValue|ratingCount|reviewCount|bestRating|worstRating)"/,
  "no-barcode": /global identifier|^Missing field "(gtin\d*|mpn|isbn)"/,
  "no-brand": /^Missing field "brand"/,
  "no-availability": /"availability"/,
  "article-no-image": /^Missing field "image"/,
  "article-no-author": /"author"/,
  "article-no-date": /"datePublished"/,
  "local-business-no-address": /"address"/,
  "invalid-breadcrumbs": /"(item|name|position|itemListElement)"/
}

/** Whether Google has a message for a rule, so its verdict can be shown beside Merchant Kit's. */
export const googleChecks = (rule: RuleId) => googleMessages[rule] !== undefined

/** Whether Google found a rule's problem on a page: one of its messages, under one of the rule's rich results. */
export function googleFound(rule: RuleId, kind: PageKind, issues: readonly GoogleIssue[]) {
  const message = googleMessages[rule]
  const types = ruleFeatures(rule, [kind]).map((feature) => featureTypes[feature])
  return (
    message !== undefined &&
    issues.some((issue) => message.test(issue.message) && types.some((type) => type.test(issue.type)))
  )
}

/**
 * What Google says about one finding's page: it found the same problem, it crawled the page after the problem started
 * and didn't, or it last crawled the page before the problem started. Null when Google can't say: the rule is one
 * Google doesn't check, or the page isn't in its index.
 */
export type GoogleFinding = "found" | "notFound" | "notCrawled"

export function googleFinding(
  finding: { rule: RuleId; kind: PageKind; openedAt: number },
  inspection: Inspection | undefined
): GoogleFinding | null {
  if (!inspection || inspection.indexVerdict !== "PASS" || !googleChecks(finding.rule)) {
    return null
  }
  if (googleFound(finding.rule, finding.kind, inspection.issues)) {
    return "found"
  }
  return inspection.lastCrawlAt !== null && inspection.lastCrawlAt < finding.openedAt ? "notCrawled" : "notFound"
}

/** An issue's pages by what Google says about each, for the line under the issue. */
export type GoogleTally = Record<GoogleFinding, number>

export function googleTally(results: readonly (GoogleFinding | undefined)[]): GoogleTally {
  const tally: GoogleTally = { found: 0, notFound: 0, notCrawled: 0 }
  for (const result of results) {
    if (result) {
      tally[result] += 1
    }
  }
  return tally
}

/** Where a shop's Search Console connection stands, and what Google says when it's connected. */
export type SearchConsoleView =
  | { status: "off" }
  /** Connected, but the account has no property for the store's address, which `host` is. */
  | { status: "missing"; host: string }
  /** Google stopped taking the connection, such as when staff removed Merchant Kit's access. */
  | { status: "lost"; lostAt: number }
  | {
      status: "connected"
      siteUrl: string
      scope?: string
      impressionsAt?: number | null
      /** When Google last answered about the store. */
      updatedAt: number | null
      /** Times the store's products showed as rich results in the last 30 days, or null before Google answers. */
      impressions: number | null
      byAppearance?: { snippets: number; listings: number }
      /** The store's pages by Google's verdict, from each page's latest inspection. */
      pages: GooglePages
      /** URL Inspection links for pages with closed findings, keyed by page ID. */
      inspectionLinks?: Record<number, string>
      /** What Google says about each open finding's page, when it can say. */
      findings: { findingId: number; result: GoogleFinding }[]
    }
