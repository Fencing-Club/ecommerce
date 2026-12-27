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

const property = "sc-domain:store.example"
const inspectionUrl =
  "https://search.google.com/search-console/inspect?resource_id=sc-domain%3Astore.example&id=Abcd_1234-test"
const crawled = Date.parse("2026-12-10T08:00:00Z")

/** A URL Inspection answer for an indexed page, with its rich results' problems. */
const answer = (detectedItems: unknown[] | null, verdict = "PASS") => ({
  inspectionResult: {
    inspectionResultLink: inspectionUrl,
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
    expect(readInspection(answer([merchantListing('Missing field "price" (in "offers")')]), property)).toEqual({
      inspectionLink: inspectionUrl,
      indexVerdict: "PASS",
      lastCrawlAt: crawled,
      richVerdict: "FAIL",
      issues: [{ type: "Merchant listings", severity: "error", message: 'Missing field "price" (in "offers")' }]
    })
  })

  it("preserves only Google’s inspection ID for the connected property", () => {
    const body = answer(null)
    for (const link of [
      inspectionUrl.replace("search.google.com", "search.google.com.example"),
      inspectionUrl.replace("https:", "http:"),
      inspectionUrl.replace("/inspect?", "/redirect?"),
      inspectionUrl.replace("store.example", "other.example"),
      inspectionUrl.replace("Abcd_1234-test", "https%3A%2F%2Fstore.example"),
      inspectionUrl + "&id=second",
      inspectionUrl + "&resource_id=other",
      ""
    ]) {
      body.inspectionResult.inspectionResultLink = link
      expect(readInspection(body, property)?.inspectionLink).toBeNull()
    }
    body.inspectionResult.inspectionResultLink = inspectionUrl + "&utm_source=api"
    expect(readInspection(body, property)?.inspectionLink).toBe(inspectionUrl)
  })

  it("shows each page warning once even for 22 variants, keeping errors first", () => {
    const body = answer([
      {
        richResultType: "Merchant listings",
        items: Array.from({ length: 22 }, () => ({
          issues: [
            { severity: "WARNING", issueMessage: 'Missing field "shippingDetails"' },
            { severity: "WARNING", issueMessage: 'Missing field "hasMerchantReturnPolicy"' }
          ]
        }))
      },
      merchantListing('Missing field "price"')
    ])
    const result = readInspection(body, property)
    expect(result?.issues).toHaveLength(3)
    expect(result?.issues[0]?.severity).toBe("error")
  })

  it("gives no rich results verdict when Google found no rich result markup", () => {
    expect(readInspection(answer(null), property)?.richVerdict).toBeNull()
  })

  it("refuses an answer that isn't an inspection", () => {
    expect(readInspection({ error: { message: "Quota exceeded" } }, property)).toBeNull()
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

  it("prefers the verified storefront prefix to its parent domain", () => {
    expect(
      storeProperty("https://www.fencing.club", [owner("https://www.fencing.club/"), owner("sc-domain:fencing.club")])
    ).toBe("https://www.fencing.club/")
  })

  it("requires the same host, protocol and directory boundary, preferring the closest match", () => {
    const sites = [
      "https://shop.example/fr/",
      "https://shop.example/",
      "https://sibling.example/",
      "sc-domain:example"
    ].map(owner)
    expect(storeProperty("https://shop.example/fr/products/", sites)).toBe("https://shop.example/fr/")
    expect(storeProperty("https://shop.example/friday", sites)).toBe("https://shop.example/")
    expect(storeProperty("https://shop.example.test", sites)).toBeNull()
    expect(storeProperty("http://shop.example/", sites)).toBe("sc-domain:example")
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
