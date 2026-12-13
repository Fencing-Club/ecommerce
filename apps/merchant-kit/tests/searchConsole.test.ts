import { describe, expect, it } from "vitest"
import {
  googleFinding,
  googlePages,
  googleTally,
  type Inspection,
  readImpressions,
  readInspection,
  readSites,
  storeProperty
} from "../shared/searchConsole"

const crawled = Date.parse("2026-12-10T08:00:00Z")

/** A URL Inspection answer for an indexed page, with its rich results' problems. */
const answer = (detectedItems: unknown[] | null, verdict = "PASS") => ({
  inspectionResult: {
    inspectionResultLink: "https://search.google.com/search-console/inspect?resource_id=sc-domain:fencing.club",
    indexStatusResult: { verdict, coverageState: "Submitted and indexed", lastCrawlTime: "2026-12-10T08:00:00Z" },
    ...(detectedItems ? { richResultsResult: { verdict: "FAIL", detectedItems } } : {})
  }
})

const merchantListing = (...messages: string[]) => ({
  richResultType: "Merchant listings",
  items: [{ name: "Club glove", issues: messages.map((issueMessage) => ({ issueMessage, severity: "ERROR" })) }]
})

const inspection = (changes: Partial<Inspection> = {}): Inspection => ({
  indexVerdict: "PASS",
  lastCrawlAt: crawled,
  richVerdict: "PASS",
  issues: [],
  ...changes
})

describe("reading Google's answers", () => {
  it("reads whether a page is indexed, when Google crawled it, and each rich result problem", () => {
    expect(readInspection(answer([merchantListing('Missing field "price" (in "offers")')]))).toEqual({
      indexVerdict: "PASS",
      lastCrawlAt: crawled,
      richVerdict: "FAIL",
      issues: [{ type: "Merchant listings", severity: "error", message: 'Missing field "price" (in "offers")' }]
    })
  })

  it("gives no rich results verdict when Google found no rich result markup", () => {
    expect(readInspection(answer(null))?.richVerdict).toBeNull()
  })

  it("refuses an answer that isn't an inspection", () => {
    expect(readInspection({ error: { message: "Quota exceeded" } })).toBeNull()
  })

  it("reads the account's properties and leaves out malformed ones", () => {
    expect(
      readSites({
        siteEntry: [{ siteUrl: "sc-domain:fencing.club", permissionLevel: "siteOwner" }, { siteUrl: 4 }]
      })
    ).toEqual([{ siteUrl: "sc-domain:fencing.club", permissionLevel: "siteOwner" }])
    expect(readSites({})).toEqual([])
  })

  it("reads impressions day by day", () => {
    expect(
      readImpressions({
        rows: [
          { keys: ["2026-12-09"], impressions: 40, clicks: 2 },
          { keys: ["not a date"], impressions: 4 }
        ]
      })
    ).toEqual([{ date: "2026-12-09", impressions: 40 }])
  })
})

describe("finding the store's property", () => {
  const owner = (siteUrl: string) => ({ siteUrl, permissionLevel: "siteOwner" })

  it("prefers a domain property, which covers every address of the domain", () => {
    expect(
      storeProperty("https://www.fencing.club", [owner("https://www.fencing.club/"), owner("sc-domain:fencing.club")])
    ).toBe("sc-domain:fencing.club")
  })

  it("takes the URL-prefix property for the storefront's address", () => {
    expect(
      storeProperty("https://fencing.club", [owner("https://fencing.club/"), owner("https://shop.example/")])
    ).toBe("https://fencing.club/")
  })

  it("finds none for another domain, another address, or a property the account hasn't verified", () => {
    expect(storeProperty("https://fencing.club", [owner("sc-domain:notfencing.club")])).toBeNull()
    expect(storeProperty("https://fencing.club", [owner("https://www.fencing.club/")])).toBeNull()
    expect(
      storeProperty("https://fencing.club", [
        { siteUrl: "sc-domain:fencing.club", permissionLevel: "siteUnverifiedUser" }
      ])
    ).toBeNull()
  })
})

describe("counting pages by Google's verdict", () => {
  it("counts each page once: not indexed, then errors, valid, or no rich result markup", () => {
    expect(
      googlePages([
        inspection(),
        inspection({ richVerdict: "FAIL" }),
        inspection({ indexVerdict: "NEUTRAL", richVerdict: null }),
        inspection({ indexVerdict: "FAIL", richVerdict: "FAIL" }),
        inspection({ richVerdict: null })
      ])
    ).toEqual({ valid: 1, errors: 1, notIndexed: 2, noMarkup: 1 })
  })
})

describe("Google's verdict on a finding", () => {
  const opened = Date.parse("2026-12-05T08:00:00Z")
  const noPrice = { rule: "no-price" as const, kind: "product" as const, openedAt: opened }
  const missingPrice = {
    type: "Merchant listings",
    severity: "error" as const,
    message: 'Missing field "price" (in "offers")'
  }

  it("agrees when Google reports the same problem under one of the rule's rich results", () => {
    expect(googleFinding(noPrice, inspection({ issues: [missingPrice] }))).toBe("found")
  })

  it("doesn't count Google's problem under a rich result the rule isn't about", () => {
    const inBreadcrumbs = { ...missingPrice, type: "Breadcrumbs" }
    expect(googleFinding(noPrice, inspection({ issues: [inBreadcrumbs] }))).toBe("notFound")
  })

  it("tells a page Google crawled before the problem started from one where Google didn't find it", () => {
    expect(googleFinding(noPrice, inspection({ lastCrawlAt: opened - 1 }))).toBe("notCrawled")
    expect(googleFinding(noPrice, inspection({ lastCrawlAt: opened + 1 }))).toBe("notFound")
  })

  it("says nothing for a page Google hasn't indexed, one never inspected, or a rule Google doesn't check", () => {
    expect(googleFinding(noPrice, inspection({ indexVerdict: "NEUTRAL" }))).toBeNull()
    expect(googleFinding(noPrice, undefined)).toBeNull()
    expect(googleFinding({ ...noPrice, rule: "two-prices" }, inspection({ issues: [missingPrice] }))).toBeNull()
  })

  it("matches Google's words for each kind of problem", () => {
    const product = (rule: Parameters<typeof googleFinding>[0]["rule"], message: string, type = "Merchant listings") =>
      googleFinding(
        { rule, kind: "product", openedAt: opened },
        inspection({ issues: [{ type, severity: "warning", message }] })
      )
    expect(product("no-barcode", "No global identifier provided (e.g., gtin, mpn, isbn)")).toBe("found")
    expect(product("no-currency", 'Missing field "priceCurrency" (in "offers")')).toBe("found")
    expect(product("no-price", 'Either "offers", "review", or "aggregateRating" should be specified')).toBe("found")
    expect(product("invalid-rating", 'Either "offers", "review", or "aggregateRating" should be specified')).toBe(
      "notFound"
    )
    expect(product("invalid-rating", 'Invalid value in field "ratingCount"', "Review snippets")).toBe("found")
    expect(
      googleFinding(
        { rule: "invalid-breadcrumbs", kind: "collection", openedAt: opened },
        inspection({ issues: [{ type: "Breadcrumbs", severity: "error", message: 'Missing field "item"' }] })
      )
    ).toBe("found")
  })

  it("tallies an issue's pages by verdict", () => {
    expect(googleTally(["found", "notCrawled", undefined, "found"])).toEqual({ found: 2, notFound: 0, notCrawled: 1 })
  })
})
