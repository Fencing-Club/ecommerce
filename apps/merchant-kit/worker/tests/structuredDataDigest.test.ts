import { expect, it } from "vitest"
import { isRuleId, markupRules } from "../../shared/markupRules"
import { issueDigest } from "../src/structuredDataDigest"

const link = "https://shop.example/admin/apps/demo/structured-data/issues"
const date = "Dec 16, 2026"
const single = [{ rule: "no-price", pages: 1, total: 1, findingId: 195 }]
const access = { connected: true, current: true, approvedForRecipientAndAccount: true }
const merchantCenter = {
  ...access,
  counts: { disapprovedPrice: 3, price: 8, availability: 4, barcode: 2 },
  freeListingsCountry: "US"
}
const searchConsole = { ...access, counts: { productSnippets: 2 } }

it.each(["daily", "weekly", "monthly"] as const)(
  "links the %s report to its finding and settings separately",
  (frequency) => {
    const report = issueDigest(single, "Shop", link, date, frequency)
    const manage = link + "?section=email-reports"
    const review = link + "?finding=195"
    expect(report?.subject.toLowerCase()).toContain(frequency + " issue summary")
    expect(report?.html).toContain('href="' + manage + '"')
    expect(report?.html).toContain('href="' + review + '"')
    expect(report?.html.match(/<a /g)).toHaveLength(2)
    for (const body of [report?.html, report?.text]) {
      expect(body?.toLowerCase()).toContain(frequency + " reports")
      expect(body).toContain("Sent only when there are open issues.")
      expect(body).toContain("Email preferences")
    }
    expect(report?.text).toContain("Review affected page\n" + review)
    expect(report?.text).toContain("Email preferences\n" + manage)
  }
)

it("escapes shop names, keeps the heading neutral and gives next steps for one issue", () => {
  const digest = issueDigest(single, "Store <script>\r\nName", link, date)
  expect(digest?.subject).toBe("Weekly issue summary for Store <script> Name | Structured data")
  expect(digest?.html).toContain("Store &lt;script&gt; Name")
  expect(digest?.html).toContain(date)
  expect(digest?.html).not.toMatch(/<script>|{{|{%|>Warnings<|Merchant Center|Search Console|Google|\bundefined\b/)
  expect(digest?.html.split("<h1")[1]?.split("<thead>")[0]).not.toMatch(/Missing price|error|warning/i)
  for (const body of [digest?.text, digest?.html]) {
    expect(body).toContain("1 open issue type in product markup")
    expect(body).toContain("What to check")
    expect(body).toContain("Compare the variant price")
  }
  expect(digest?.text).toContain("Missing price (1 page)")
})

it("sorts within severity, keeps overlapping counts distinct and opens Issues for multiple results", () => {
  const digest = issueDigest(
    [
      { rule: "no-price", pages: 1, total: 3, findingId: 12 },
      { rule: "no-barcode", pages: 3, total: 3 },
      { rule: "no-image", pages: 2, total: 3 }
    ],
    "Shop",
    link,
    date
  )
  expect(digest?.html).toContain("3 pages affected.")
  expect(digest?.html).toContain("3 open issue types in product markup")
  expect(digest?.text).toMatch(
    /Missing product image \(2 pages\)[\s\S]+Missing price \(1 page\)[\s\S]+Missing barcode \(3 pages\)/
  )
  expect(digest?.html).toMatch(
    />Errors<[\s\S]+Missing product image[\s\S]+Missing price[\s\S]+>Warnings<[\s\S]+Missing barcode/
  )
  expect(digest?.text).toContain("Review issues\n" + link)
  expect(digest?.html).not.toMatch(/finding=|What to check|6 pages/)
})

it("limits large reports to six rows, reserving a warning and counting remaining types in each group", () => {
  const counts = Object.keys(markupRules)
    .filter(isRuleId)
    .filter((rule) => markupRules[rule].severity !== "info")
    .map((rule) => ({ rule, pages: 25024, total: 25024 }))
  const digest = issueDigest(counts, "Shop", link, date)
  expect(digest?.html.match(/scope="row"/g)).toHaveLength(6)
  expect(digest?.html.match(/>25,024 pages</g)).toHaveLength(6)
  expect(new TextEncoder().encode(digest?.html).length).toBeLessThan(60000)
  const errors = counts.filter((row) => markupRules[row.rule].severity === "error").length
  for (const body of [digest?.html, digest?.text]) {
    expect(body).toContain(errors - 5 + " more error types in Structured Data")
    expect(body).toContain(counts.length - errors - 1 + " more warning types in Structured Data")
    expect(body).toContain("Review all " + counts.length + " issue types")
    expect(body).toContain("in storefront markup")
  }
})

it("keeps the last row for an error when there are no warnings", () => {
  const counts = Object.keys(markupRules)
    .filter(isRuleId)
    .filter((rule) => markupRules[rule].severity === "error")
    .slice(0, 7)
    .map((rule) => ({ rule, pages: 1, total: 1 }))
  const digest = issueDigest(counts, "Shop", link, date)
  expect(digest?.html.match(/scope="row"/g)).toHaveLength(6)
  expect(digest?.html).toContain("1 more error type in Structured Data")
  expect(digest?.html).not.toContain("Warnings")
})

it("shows a relevant tip for short warnings and suppresses empty, invalid and informational reports", () => {
  const summary = issueDigest(
    [
      { rule: "no-barcode", pages: 9, total: 9 },
      { rule: "no-brand", pages: 4, total: 9 }
    ],
    "Shop",
    link,
    date
  )
  expect(summary?.html).toContain("Check missing barcodes")
  expect(summary?.html).not.toContain(">Errors<")
  expect(summary?.text).toContain("Only use a barcode the manufacturer assigned.")
  expect(issueDigest([{ rule: "unresolved-organization", pages: 1, total: 1 }], "Shop", link, date)?.html).toContain(
    "in storefront markup"
  )
  expect(
    issueDigest(
      [
        { rule: "matching-properties", pages: 1, total: 1 },
        { rule: "unknown", pages: 3, total: 3 },
        { rule: "no-price", pages: 2, total: 0 },
        { rule: "no-brand", pages: -1, total: 2 }
      ],
      "Shop",
      link,
      date
    )
  ).toBeNull()
  expect(issueDigest([], "Shop", link, date)).toBeNull()
})

it("keeps disapprovals first, distinguishes units and labels each source in mixed reports", () => {
  const digest = issueDigest(
    [
      { rule: "no-image", pages: 5, total: 27 },
      { rule: "no-barcode", pages: 27, total: 27 },
      { rule: "no-brand", pages: 7, total: 27 }
    ],
    "Shop",
    link,
    date,
    "daily",
    {
      merchantCenter: { ...merchantCenter, counts: { ...merchantCenter.counts, price: 1 } },
      searchConsole
    }
  )
  for (const body of [digest?.html, digest?.text]) {
    expect(body).toContain("8 open issue types across 3 sources")
    expect(body).toMatch(/Disapproved for a price mismatch[\s\S]+Missing product image[\s\S]+Product snippet errors/)
    expect(body).toContain("3 variants")
    expect(body).toContain("Merchant Center / US free listings")
    expect(body).toContain("Product markup")
    expect(body).toContain("Search Console")
    expect(body).toContain("2 more warning types in Structured Data")
  }
})

it.each(["connected", "current", "approvedForRecipientAndAccount"])(
  "omits unauthorized service names, rows and totals when %s is false",
  (key) => {
    const services = {
      merchantCenter: { ...merchantCenter, [key]: false },
      searchConsole: { ...searchConsole, [key]: false }
    }
    expect(issueDigest(single, "Shop", link, date, "daily", services)).toEqual(
      issueDigest(single, "Shop", link, date, "daily")
    )
    expect(issueDigest([], "Shop", link, date, "daily", services)).toBeNull()
    const search = issueDigest(single, "Shop", link, date, "weekly", { ...services, searchConsole })
    expect(search?.html).toContain("2 open issue types across 2 sources")
    expect(search?.html).not.toContain("Merchant Center")
    const merchant = issueDigest([], "Shop", link, date, "weekly", { ...services, merchantCenter })
    expect(merchant?.html).toContain("4 open issue types in Merchant Center")
    expect(merchant?.html).not.toContain("Search Console")
  }
)

it("does not print private scope text, empty service counts or invalid units", () => {
  const digest = issueDigest([], "Shop", link, date, "monthly", {
    merchantCenter: {
      ...merchantCenter,
      freeListingsCountry: "private@example.test",
      counts: { disapprovedPrice: 1, price: -1 }
    },
    searchConsole: { ...searchConsole, counts: { richResults: 0, productSnippets: NaN } }
  })
  expect(digest?.html).toContain("1 variant")
  expect(digest?.html).not.toMatch(/private|Search Console|Review affected page/)
})
