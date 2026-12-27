import { describe, expect, it } from "vitest"
import {
  checkChanges,
  type FindingRow,
  fixedIssues,
  type IgnoreRow,
  ignoredIssues,
  lastDates,
  openIssues,
  type PageCheckRow,
  type PageRow,
  pageResults,
  pagesByResult,
  summary
} from "../shared/issueReport"

const day = 24 * 60 * 60 * 1000
/** Noon UTC on a December day, so dates read the same in UTC. */
const on = (date: number) => Date.UTC(2026, 11, date, 12)

const page = (id: number, kind: PageRow["kind"] = "product", removedAt: number | null = null): PageRow => ({
  id,
  kind,
  path: `/products/p${id}`,
  title: `Product ${id}`,
  image: null,
  resourceId: String(id),
  removedAt
})

let nextFinding = 1
const finding = (
  pageId: number,
  rule: FindingRow["rule"],
  openedAt: number,
  closedAt: number | null = null
): FindingRow => ({
  id: nextFinding++,
  pageId,
  rule,
  key: "theme",
  openedAt,
  closedAt,
  sources: [{ kind: "theme", app: null, value: null, currency: null }],
  files: []
})

const check = (pageId: number, checkedAt: number, outcome: PageCheckRow["outcome"] = "checked"): PageCheckRow => ({
  pageId,
  checkedAt,
  outcome
})

it("shows matching markup without inflating warnings, alerts or fixes", () => {
  const pages = [page(1)]
  const rows = [finding(1, "matching-properties", on(1))]
  const issues = openIssues(pages, rows, [])
  expect(issues[0]?.severity).toBe("info")
  expect(summary(pageResults(pages, [check(1, on(2))], rows, []), issues)).toMatchObject({
    clean: 1,
    warnings: { pages: 0, issues: 0 }
  })
  expect(checkChanges(pages, rows, [], on(1))).toEqual({ newWarnings: [], newErrors: [], fixed: 0 })
  const closed = [finding(1, "matching-properties", on(1), on(3))]
  expect(checkChanges(pages, closed, [], on(2)).fixed).toBe(0)
  expect(fixedIssues(pages, closed, [], [], on(4))).toEqual([])
})

const ignore = (rule: IgnoreRow["rule"], pageId: number | null): IgnoreRow => ({
  id: 1,
  rule,
  key: "theme",
  pageId,
  ignoredBy: "Alex",
  ignoredAt: on(10)
})

describe("open issues", () => {
  const pages = [page(1), page(2), page(3), page(4, "product", on(9))]

  it("groups open findings by rule and source, errors first, then by how many pages", () => {
    const issues = openIssues(
      pages,
      [
        finding(1, "no-barcode", on(1)),
        finding(2, "no-barcode", on(2)),
        finding(3, "price-zero", on(10)),
        finding(1, "price-zero", on(8)),
        finding(2, "no-brand", on(3), on(5))
      ],
      []
    )
    expect(issues.map(({ rule, pages: on }) => [rule, on.map(({ pageId }) => pageId)])).toEqual([
      ["price-zero", [3, 1]],
      ["no-barcode", [1, 2]]
    ])
    expect(issues[0]?.firstFoundAt).toBe(on(8))
  })

  it("leaves out pages that are gone and what staff ignored, for one page or every page", () => {
    const findings = [
      finding(1, "no-barcode", on(1)),
      finding(2, "no-barcode", on(1)),
      finding(4, "no-barcode", on(1)),
      finding(1, "no-brand", on(1))
    ]
    const issues = openIssues(pages, findings, [ignore("no-barcode", 1), ignore("no-brand", null)])
    expect(issues.map(({ rule, pages: on }) => [rule, on.map(({ pageId }) => pageId)])).toEqual([["no-barcode", [2]]])
  })

  it("names the theme published within a day before an issue was first found", () => {
    const publishes = [
      { themeName: "Fencing Club 2.4", publishedAt: on(1) },
      { themeName: "Fencing Club 2.5", publishedAt: on(10) - 6 * 60 * 60 * 1000 }
    ]
    const [issue] = openIssues(pages, [finding(1, "no-product-markup", on(10))], [], publishes)
    expect(issue?.since?.themeName).toBe("Fencing Club 2.5")
    expect(openIssues(pages, [finding(1, "no-product-markup", on(5))], [], publishes)[0]?.since).toBeUndefined()
  })
})

describe("fixed and ignored issues", () => {
  it("lists issues fixed on every page in the last 30 days, with the theme that likely fixed them", () => {
    const pages = [page(1), page(2)]
    const findings = [
      finding(1, "unreadable-script", on(1), on(4)),
      finding(2, "unreadable-script", on(2), on(4)),
      finding(1, "no-brand", on(1), on(3)),
      finding(2, "no-brand", on(1)),
      finding(1, "no-image", Date.UTC(2026, 9, 1), Date.UTC(2026, 9, 5))
    ]
    const fixed = fixedIssues(pages, findings, [], [{ themeName: "Fencing Club 2.4.1", publishedAt: on(3) }], on(12))
    expect(fixed).toHaveLength(1)
    expect(fixed[0]).toMatchObject({ rule: "unreadable-script", foundAt: on(1), fixedAt: on(4) })
    expect(fixed[0]?.pages.map(({ pageId }) => pageId)).toEqual([1, 2])
    expect(fixed[0]?.fixedWith?.themeName).toBe("Fencing Club 2.4.1")
  })

  it("lists what staff ignored with the page each ignore is for, newest first", () => {
    const ignores = [ignore("no-brand", null), { ...ignore("price-zero", 2), id: 2, ignoredAt: on(11) }]
    expect(ignoredIssues([page(2)], ignores).map(({ rule, page: on }) => [rule, on?.title])).toEqual([
      ["price-zero", "Product 2"],
      ["no-brand", undefined]
    ])
  })
})

describe("page results", () => {
  const pages = [page(1), page(2), page(3), page(4), page(5, "product", on(6))]
  const findings = [
    finding(1, "price-zero", on(1)),
    finding(1, "no-barcode", on(1)),
    finding(2, "no-barcode", on(1)),
    finding(3, "no-brand", on(1), on(5))
  ]
  const checks = [
    ...[1, 2, 3, 5].map((id) => check(id, on(1))),
    ...[1, 2, 3].map((id) => check(id, on(5))),
    check(2, on(6), "unreachable")
  ]

  it("counts each page by its worst result in its latest check, leaving out pages never read or gone", () => {
    const results = pageResults(pages, checks, findings, [])
    expect([...results]).toEqual([
      [1, "error"],
      [2, "warning"],
      [3, "clean"]
    ])
    const issues = openIssues(pages, findings, [])
    expect(summary(results, issues)).toEqual({
      errors: { pages: 1, issues: 1 },
      warnings: { pages: 1, issues: 1 },
      clean: 1,
      checked: 3
    })
  })

  it("leaves ignored findings out of a page's result", () => {
    expect(pageResults(pages, checks, findings, [ignore("price-zero", 1)]).get(1)).toBe("warning")
  })
})

describe("pages by result over time", () => {
  it("carries each page's latest result forward and counts each page once", () => {
    const findings = [finding(1, "price-zero", on(2), on(4)), finding(2, "no-barcode", on(2))]
    const checks = [
      check(1, on(2)),
      check(2, on(2)),
      check(1, on(4)),
      check(3, on(4)),
      check(2, on(5), "unreachable"),
      check(3, on(5), "gone")
    ]
    const dates = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]
    expect(pagesByResult(dates, "UTC", checks, findings, [])).toEqual([
      { date: "2026-12-01", error: 0, warning: 0, clean: 0, fixed: 0 },
      { date: "2026-12-02", error: 1, warning: 1, clean: 0, fixed: 0 },
      { date: "2026-12-03", error: 1, warning: 1, clean: 0, fixed: 0 },
      { date: "2026-12-04", error: 0, warning: 1, clean: 2, fixed: 1 },
      { date: "2026-12-05", error: 0, warning: 1, clean: 1, fixed: 0 }
    ])
  })

  it("puts a check on its day in the shop's time zone", () => {
    const late = Date.UTC(2026, 11, 3, 6)
    expect(pagesByResult(["2026-12-02", "2026-12-03"], "America/Los_Angeles", [check(1, late)], [], [])).toEqual([
      { date: "2026-12-02", error: 0, warning: 0, clean: 1, fixed: 0 },
      { date: "2026-12-03", error: 0, warning: 0, clean: 1, fixed: 0 }
    ])
  })

  it("lists the last days in the shop's time zone, ending today", () => {
    expect(lastDates(Date.UTC(2026, 11, 1, 3), 3, "America/Los_Angeles")).toEqual([
      "2026-11-28",
      "2026-11-29",
      "2026-11-30"
    ])
    expect(lastDates(on(12), 2, "UTC")).toEqual(["2026-12-11", "2026-12-12"])
  })
})

describe("what a check changed", () => {
  it("finds issues new since the check started, and issues it fixed", () => {
    const pages = [page(1), page(2)]
    const started = on(10)
    const findings = [
      finding(1, "price-zero", started + 1000),
      finding(2, "no-barcode", started + 1000),
      finding(1, "no-brand", on(1), started + 2000),
      finding(2, "no-image", on(1)),
      finding(1, "no-image", started + 3000)
    ]
    const changes = checkChanges(pages, findings, [], started)
    expect(changes.newErrors.map(({ rule }) => rule)).toEqual(["price-zero"])
    expect(changes.newWarnings.map(({ rule }) => rule)).toEqual(["no-barcode"])
    expect(changes.fixed).toBe(1)
  })

  it("doesn't count an ignored issue as new", () => {
    const changes = checkChanges(
      [page(1)],
      [finding(1, "price-zero", on(10) + 1)],
      [ignore("price-zero", null)],
      on(10)
    )
    expect(changes.newErrors).toEqual([])
  })

  it("isn't thrown by a finding opened long before", () => {
    expect(checkChanges([page(1)], [finding(1, "price-zero", on(10) - 40 * day)], [], on(10)).newErrors).toEqual([])
  })
})
