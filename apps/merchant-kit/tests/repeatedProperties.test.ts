import { describe, expect, it } from "vitest"
import { pageFindings } from "../shared/markupRules"
import { pageScripts } from "../shared/pageMarkup"
import { googleChecks } from "../shared/searchConsole"

const script = (value: unknown, app?: string) => {
  const tag =
    '<script type="application/ld+json">' + (typeof value === "string" ? value : JSON.stringify(value)) + "</script>"
  return app
    ? "<!-- BEGIN app block: shopify://apps/" + app + "/blocks/ratings/1 -->" + tag + "<!-- END app block -->"
    : tag
}
const product = { "@type": "Product", "@id": "#socks", name: "Socks", sku: "S", image: "/s.jpg" }
const rating = (value: string | number) => ({ ratingValue: value, reviewCount: 38 })
const duplicates = (html: string) =>
  pageFindings("product", pageScripts(html)).filter(({ rule }) =>
    ["matching-properties", "conflicting-properties", "duplicate-key"].includes(rule)
  )

describe("overlapping JSON-LD", () => {
  it("keeps the original evidence, including escaped keys, before JSON parsing can replace a value", () => {
    const body = '{\n"offers": {\n"price": 29,\n"\\u0070rice": 39\n}}'
    const scripts = pageScripts(script(body, "reviews"))
    expect(scripts[0]?.error).toMatchObject({ problem: "duplicate-key", key: "price", line: 4, firstOffset: 14 })
    expect(scripts[0]?.body).toBe(body)
    expect(pageFindings("product", scripts)).toEqual([
      { rule: "duplicate-key", sources: [{ source: { kind: "app", app: "reviews" }, value: "price" }], scripts: [0] }
    ])
  })
  it("distinguishes separate objects, escaped text, arrays, blank nodes and references", () => {
    expect(
      duplicates(
        script({
          "@graph": [
            { "@id": "#socks" },
            { ...product, review: [{ name: "One" }, { name: "Two" }], description: '"name": "text"' }
          ]
        })
      )
    ).toEqual([])
    expect(
      duplicates(
        script({ "@type": "Product", "@id": "_:x", brand: "A" }) +
          script({ "@type": "Product", "@id": "_:x", brand: "B" })
      )
    ).toEqual([])
  })
  it("compares a rating written by two apps without counting agreeing fields as a second issue", () => {
    const a = script({ "@graph": [{ ...product, aggregateRating: rating(4.8) }] }, "reviews")
    const b = script({ ...product, aggregateRating: rating(4.2) }, "seo")
    expect(duplicates(a + b)).toEqual([
      {
        rule: "conflicting-properties",
        scripts: [0, 1],
        sources: [
          { source: { kind: "app", app: "reviews" }, value: "aggregateRating.ratingValue" },
          { source: { kind: "app", app: "seo" }, value: "aggregateRating.ratingValue" }
        ]
      }
    ])
    expect(googleChecks("conflicting-properties")).toBe(false)
    expect(googleChecks("duplicate-key")).toBe(false)
  })
  it("recognizes equivalent numeric ratings, retains both script references and skips a distinct variant", () => {
    const a = script({ ...product, aggregateRating: rating("4.80") })
    expect(duplicates(a + script({ ...product, aggregateRating: rating(4.8) }, "reviews"))).toMatchObject([
      { rule: "matching-properties", scripts: [0, 1] }
    ])
    expect(duplicates(a + script({ ...product, sku: "L", aggregateRating: rating(3.9) }, "reviews"))).toEqual([])
  })
  it("finds competing ratings when a theme already wrote the product without a rating", () => {
    const a = script({ ...product, aggregateRating: rating(4) }, "reviews")
    const b = script({ ...product, aggregateRating: rating(5) }, "seo")
    expect(duplicates(script(product) + a + b)).toMatchObject([{ rule: "conflicting-properties", scripts: [1, 2] }])
  })
  it("keeps price comparisons scoped to the same variant, market and seller", () => {
    const offer = { priceCurrency: "USD", price: 25, availability: "InStock" }
    const a = script({ ...product, offers: offer })
    const b = (changes: object, extra: object = {}) =>
      script({ ...product, ...extra, offers: { ...offer, ...changes, price: 45 } }, "seo")
    for (const other of [
      b({ seller: "Another" }),
      b({ priceCurrency: "CAD" }),
      b({ eligibleRegion: "US" }),
      b({}, { sku: "M" })
    ]) {
      const rules = pageFindings("product", pageScripts(a + other)).map(({ rule }) => rule)
      expect(rules).not.toContain("two-prices")
      expect(duplicates(a + other)).toEqual([])
    }
    expect(pageFindings("product", pageScripts(a + b({}))).filter(({ rule }) => rule === "two-prices")).toHaveLength(1)
    expect(duplicates(a + b({}))).toEqual([])
    const third = script({ ...product, offers: { ...offer, price: 55 } }, "another")
    expect(duplicates(a + b({}) + third)).toMatchObject([{ rule: "conflicting-properties", scripts: [0, 2] }])
  })
  it("respects markets, sellers and separate offers and detects a change in availability", () => {
    const offer = { priceCurrency: "USD", price: "25.00", availability: "https://schema.org/InStock" }
    const a = script({ ...product, offers: offer })
    for (const other of [{ priceCurrency: "CAD" }, { seller: "Other" }, { eligibleRegion: "FR" }]) {
      expect(duplicates(a + script({ ...product, offers: { ...offer, ...other } }, "seo"))).toEqual([])
    }
    expect(
      duplicates(a + script({ ...product, offers: { ...offer, availability: "OutOfStock" } }, "seo"))
    ).toMatchObject([
      { rule: "conflicting-properties", sources: [{ value: "offers.availability" }, { value: "offers.availability" }] }
    ])
    expect(duplicates(script({ ...product, offers: [offer, { ...offer, price: "40" }] }))).toEqual([])
  })
  it("does not count repeated names by themselves or two sources that add different facts", () => {
    expect(duplicates(script(product) + script({ ...product, aggregateRating: rating(4) }, "reviews"))).toEqual([])
    expect(
      duplicates(
        script({ name: "Socks", "@type": "Product", brand: "A" }) +
          script({ name: "Socks", "@type": "Product", brand: "B" })
      )
    ).toEqual([])
  })
})
