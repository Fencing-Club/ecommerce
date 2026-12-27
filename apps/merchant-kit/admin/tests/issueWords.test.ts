import { describe, expect, it } from "vitest"
import type { IssuePage, SourceRow } from "../../shared/issueReport"
import type { GoogleFinding } from "../../shared/searchConsole"
import messages from "../locales/en.default.json"
import { createI18n } from "../src/adminApi"
import {
  googleLine,
  issueAction,
  issueBody,
  issueMeta,
  issueTitle,
  onDayPhrase,
  pagesPhrase,
  recheckPrompt,
  rowAction,
  sourceLine,
  whenPhrase
} from "../src/structured-data/issues/issueWords"

const i18n = createI18n("en-US", messages)
const t = (name: string, options?: Record<string, string | number>) =>
  i18n.translate(`structuredData.issues.${name}`, options)

const timeZone = "America/Los_Angeles"
const now = Date.parse("2026-12-12T18:00:00Z")

const theme: SourceRow = { kind: "theme", app: null, value: null, currency: null }
const reviews: SourceRow = { kind: "app", app: "judge-me-reviews", value: null, currency: null }

const page = (id: number, kind: IssuePage["kind"] = "product"): IssuePage => ({
  pageId: id,
  findingId: id,
  kind,
  path: `/products/item-${id}`,
  title: `Item ${id}`,
  image: null,
  resourceId: `gid://shopify/Product/${id}`,
  sources: [theme]
})

const pages = (count: number, kind: IssuePage["kind"] = "product") =>
  Array.from({ length: count }, (_, index) => page(index + 1, kind))

describe("an issue's words", () => {
  it("directs a partial image gap to code without blaming an unconfirmed source", () => {
    const issue = { rule: "listing-image-gap" as const, sources: [theme], files: [], pages: pages(1) }
    expect(issueBody(t, i18n, issue)).toContain("product records")
    expect(sourceLine(t, i18n, issue)).toContain("no confirmed source")
    expect(issueAction(t, issue, "123")).toMatchObject({ kind: "code" })
    expect(rowAction(t, issue.rule, page(1))).toBeUndefined()
  })
  it("names conflicting fields and distinguishes unmarked storefront code from identified app blocks", () => {
    const sources = [theme, reviews].map((source) => ({ ...source, value: "aggregateRating.ratingValue" }))
    const issue = { rule: "conflicting-properties" as const, sources, files: [], pages: [{ ...page(1), sources }] }
    expect(issueBody(t, i18n, issue)).toContain("aggregateRating.ratingValue")
    expect(sourceLine(t, i18n, issue)).toContain("no confirmed source")
    expect(sourceLine(t, i18n, issue)).toContain("Judge Me Reviews")
  })
  it("names the price a zero-price issue is about, in its currency", () => {
    const zero: SourceRow = { kind: "theme", app: null, value: "0.00", currency: "USD" }
    expect(issueTitle(t, i18n, { rule: "price-zero", sources: [zero], pages: pages(2) })).toContain("$0.00")
  })

  it("names the sources an issue comes from, each once", () => {
    const issue = { rule: "two-prices" as const, sources: [theme, reviews, theme], files: [] }
    expect(sourceLine(t, i18n, issue)).toBe(
      t("sources.from", {
        sources: i18n.formatList([t("sources.theme"), t("sources.app", { app: "Judge Me Reviews" })])
      })
    )
  })

  it("does not attribute an unmarked store description to the theme alone", () => {
    const issue = { rule: "store-described-twice" as const, sources: [theme], files: [], pages: pages(1, "home") }
    expect(sourceLine(t, i18n, issue)).toContain("your theme or another app")
    expect(issueBody(t, i18n, issue)).not.toContain("your theme")
  })

  it("names the theme files behind an issue", () => {
    const files = ["sections/main-product.liquid", "sections/featured-product.liquid"]
    expect(sourceLine(t, i18n, { rule: "unreadable-script", sources: [theme], files })).toBe(
      t("sources.from", { sources: t("sources.themeFiles", { files: i18n.formatList(files) }) })
    )
  })

  it("leaves out the source when the fix is in the store's own data", () => {
    expect(sourceLine(t, i18n, { rule: "no-barcode", sources: [theme], files: [] })).toBeUndefined()
  })

  it("words a script that isn't JSON by the pages it's on", () => {
    const onProducts = issueTitle(t, i18n, { rule: "unreadable-script", sources: [theme], pages: pages(2) })
    const elsewhere = issueTitle(t, i18n, { rule: "unreadable-script", sources: [theme], pages: pages(2, "page") })
    expect(onProducts).not.toBe(elsewhere)
    expect(issueBody(t, i18n, { rule: "unreadable-script", sources: [theme], pages: pages(1, "page") })).toBe(
      t("rules.unreadable-script.bodyOther")
    )
  })

  it("has words for every rule", () => {
    for (const rule of Object.keys(messages.structuredData.issues.rules)) {
      expect(t(`rules.${rule}.title`)).not.toContain("structuredData.")
    }
  })
})

describe("how many pages an issue is on", () => {
  it("counts the pages by their kind, or as pages when they're of several kinds", () => {
    expect(pagesPhrase(t, pages(3))).toBe("3 products")
    expect(pagesPhrase(t, [page(1), page(2, "article")])).toBe(t("counts.mixed", { count: 2 }))
    expect(pagesPhrase(t, [page(1, "home")])).toBe(t("counts.home"))
  })

  it("gives the total once the list is too long to show whole", () => {
    const meta = (count: number) => issueMeta(t, i18n, { pages: pages(count), firstFoundAt: now }, 96, now, timeZone)
    expect(meta(3)).toContain(pagesPhrase(t, pages(3)))
    expect(meta(12)).toContain(pagesPhrase(t, pages(12), 96))
    expect(
      issueMeta(
        t,
        i18n,
        { pages: [{ ...page(1), title: "Training socks" }], firstFoundAt: now, rule: "conflicting-properties" },
        96,
        now,
        timeZone
      )
    ).toContain("Training socks")
  })
})

describe("dates", () => {
  const at = (iso: string) => whenPhrase(t, i18n, Date.parse(iso), now, timeZone)

  it("says today, yesterday or tomorrow in the shop's time zone", () => {
    expect(at("2026-12-12T14:00:00Z")).toBe(t("when.today", { time: "6:00 AM" }))
    expect(at("2026-12-11T14:00:00Z")).toBe(t("when.yesterday", { time: "6:00 AM" }))
    expect(at("2026-12-13T14:00:00Z")).toBe(t("when.tomorrow", { time: "6:00 AM" }))
  })

  it("gives the date further back", () => {
    expect(at("2026-12-09T14:00:00Z")).toBe(t("when.date", { date: "Dec 9", time: "6:00 AM" }))
  })
})

describe("the fix for an issue", () => {
  it("opens one product, or the bulk editor for several", () => {
    const one = issueAction(t, { rule: "no-barcode", pages: [page(7)] }, null)
    expect(one).toMatchObject({ kind: "link", href: "shopify://admin/products/7" })

    const several = issueAction(t, { rule: "no-barcode", pages: pages(3) }, null)
    expect(several).toMatchObject({
      kind: "link",
      href: "shopify://admin/bulk?resource_name=Product&edit=variants.barcode&ids=1,2,3"
    })
  })

  it("opens the bulk editor at the issue's products for a variant field", () => {
    expect(issueAction(t, { rule: "price-zero", pages: pages(2) }, null)).toMatchObject({
      href: "shopify://admin/bulk?resource_name=Product&edit=variants.price&ids=1,2"
    })
    expect(issueAction(t, { rule: "no-brand", pages: pages(2) }, null)).toMatchObject({
      href: "shopify://admin/bulk?resource_name=Product&edit=vendor&ids=1,2"
    })
  })

  it("opens the code editor at the live theme for missing product markup", () => {
    expect(issueAction(t, { rule: "no-product-markup", pages: pages(1) }, "123")).toMatchObject({
      kind: "editor",
      href: "shopify://admin/themes/123?key=layout/theme.liquid"
    })
  })

  it("shows the code for a fix in the theme or an app", () => {
    expect(issueAction(t, { rule: "two-prices", pages: pages(1) }, "123")).toMatchObject({ kind: "code" })
  })

  it("links a page's row to its product only when the fix is in the store's data", () => {
    expect(rowAction(t, "price-zero", page(4))).toMatchObject({ href: "shopify://admin/products/4" })
    expect(rowAction(t, "two-prices", page(4))).toBeUndefined()
  })

  it("asks about the change the fix needed before checking again", () => {
    expect(recheckPrompt(t, "no-barcode")).toBe(t("recheck.no-barcode"))
    expect(recheckPrompt(t, "invalid-rating")).toBe(t("recheck.default"))
  })
})

describe("Google's line under an issue", () => {
  const results = (...each: (GoogleFinding | undefined)[]) =>
    new Map(each.flatMap((result, index) => (result ? [[index + 1, result] as const] : [])))

  it("agrees when Google found the problem on every page it can say about", () => {
    expect(googleLine(t, pages(4), results("found", "found", "found"))).toEqual({
      found: true,
      text: "Google found this too, on 3 products."
    })
  })

  it("says how many Google found, and why it missed the rest when it hasn't crawled them since", () => {
    expect(googleLine(t, pages(2), results("found", "notCrawled"))?.text).toBe(
      "Google found this on 1 of 2 products. It last crawled the other before the problem started."
    )
    expect(googleLine(t, pages(3), results("found", "notCrawled", "notFound"))?.text).toBe(
      "Google found this on 1 of 3 products."
    )
  })

  it("says when Google hasn't crawled the pages since, or didn't find the problem", () => {
    expect(googleLine(t, pages(2), results("notCrawled", "notCrawled"))).toEqual({
      found: false,
      text: "Google hasn't crawled these 2 products since the problem started."
    })
    expect(googleLine(t, pages(3), results("notFound", "notCrawled"))?.text).toBe(
      "Google didn't find this on 1 of 2 products."
    )
  })

  it("speaks of the home page by name", () => {
    expect(googleLine(t, [page(1, "home")], results("found"))?.text).toBe("Google found this too.")
  })

  it("says nothing when Google can't say about any of the pages", () => {
    expect(googleLine(t, pages(2), results())).toBeNull()
  })

  it("says the day Google last answered", () => {
    expect(onDayPhrase(t, i18n, now, now, timeZone)).toBe("today")
    expect(onDayPhrase(t, i18n, Date.parse("2026-12-09T18:00:00Z"), now, timeZone)).toBe("on Dec 9")
  })
})
