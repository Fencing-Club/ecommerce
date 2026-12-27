import { describe, expect, it } from "vitest"
import { jsonError } from "../shared/jsonSyntax"
import { safeEvidence, scriptEvidence } from "../shared/pageMarkup"
import { liveTheme, pageKind, pageResource, pageScripts, pageSummary } from "../shared/pageMarkup"

const script = (body: unknown, attributes = "") =>
  `<script type="application/ld+json"${attributes}>${typeof body === "string" ? body : JSON.stringify(body)}</script>`

describe("finding where a script stops being JSON", () => {
  it("accepts valid JSON", () => {
    expect(jsonError('{ "a": [1, -2.5e3, "x\\n", true, null], "b": {} }')).toBeUndefined()
  })

  it("points at a comma with nothing after it", () => {
    const text = '{\n  "price": 18.0,\n  "priceCurrency": "USD",\n}'
    expect(jsonError(text)).toEqual({
      problem: "trailing-comma",
      offset: text.indexOf('",') + 1,
      line: 3,
      column: 25,
      key: "priceCurrency"
    })
  })

  it("points at the end of a value a comma should follow", () => {
    const text = '{\n  "name": "Foil"\n  "sku": "F1"\n}'
    expect(jsonError(text)).toMatchObject({ problem: "missing-comma", line: 2 })
  })

  it("finds a line break inside a quoted value", () => {
    expect(jsonError('{"description": "Two\nlines"}')).toMatchObject({ problem: "control-character", line: 1 })
  })

  it("says when a script ends too soon", () => {
    expect(jsonError('{"name": "Foil"')).toMatchObject({ problem: "unexpected-end" })
  })

  it("names a barcode written as a number that starts with 0, by its key", () => {
    expect(jsonError('{"offers": [{"gtin14": 00850058146294}]}')).toMatchObject({
      problem: "leading-zero",
      key: "gtin14",
      column: 24
    })
  })

  it("names a key with nothing after it, such as Liquid that output nothing", () => {
    expect(jsonError('{"sku": , "price": 1}')).toMatchObject({ problem: "empty-value", key: "sku" })
    expect(jsonError('{"sameAs": ["a", , "b"]}')).toMatchObject({ problem: "empty-value", key: "sameAs" })
  })

  it("names text without quotes, and a quote mark that ends a value too soon", () => {
    expect(jsonError('{"name": Club glove}')).toMatchObject({ problem: "unquoted-text", key: "name" })
    expect(jsonError('{"name": truest}')).toMatchObject({ problem: "unquoted-text", key: "name" })
    expect(jsonError('{"name": "12" foil", "sku": "F1"}')).toMatchObject({
      problem: "unescaped-quote",
      key: "name",
      column: 13
    })
  })

  it("finds single quotes and anything else out of place", () => {
    expect(jsonError("{'name': 'Foil'}")).toMatchObject({ problem: "single-quotes", line: 1, column: 2 })
    expect(jsonError('{"a": 1} x')).toMatchObject({ problem: "unexpected" })
    expect(jsonError("Foil")).toMatchObject({ problem: "unexpected" })
  })
})

describe("reading a page's scripts", () => {
  it("distinguishes unconfirmed scripts, marked app blocks and the embed", () => {
    const html = [
      script({ "@type": "Product", name: "Foil" }),
      "<!-- BEGIN app block: shopify://apps/judge-me-reviews/blocks/review_widget/61cc -->",
      "<div><!-- BEGIN app snippet: widget -->",
      script({ "@type": "Product", name: "Foil", aggregateRating: {} }),
      "<!-- END app snippet --></div><!-- END app block -->",
      script({ "@type": "OnlineStore" }, ' id="store-schema-publisher" data-store-schema="store-facts-v1"'),
      script({ "@context": "https://schema.org", "@graph": [{ "@type": "WebSite" }, { "@type": "BreadcrumbList" }] })
    ].join("\n")
    expect(pageScripts(html).map(({ source, nodes }) => [source, nodes?.map((node) => node["@type"])])).toEqual([
      [{ kind: "unknown" }, ["Product"]],
      [{ kind: "app", app: "judge-me-reviews" }, ["Product"]],
      [{ kind: "embed" }, ["OnlineStore"]],
      [{ kind: "unknown" }, ["WebSite", "BreadcrumbList"]]
    ])
  })

  it("names the Shopify section each script came in", () => {
    const html = [
      '<div id="shopify-section-header" class="shopify-section">',
      script({ "@type": "Organization" }),
      '</div><section id="shopify-section-template--123__main" class="shopify-section section">',
      script({ "@type": "Product" }),
      "</section>"
    ].join("\n")
    expect(pageScripts(html).map(({ section }) => section)).toEqual(["header", "template--123__main"])
    expect(pageScripts(script({ "@type": "WebSite" }))[0]?.section).toBeUndefined()
  })

  it("keeps a script that isn't JSON, with where it breaks", () => {
    const [found] = pageScripts(script('{"@type": "Product",}'))
    expect(found?.nodes).toBeUndefined()
    expect(found?.error).toMatchObject({ problem: "trailing-comma" })
  })

  it("reads the live theme, the resource the page shows, and its title and image", () => {
    const html = [
      '<script>Shopify.theme = {"name":"Fencing Club 2.4","id":1234,"role":"main"};</script>',
      '<script>var meta = {"page":{"pageType":"product","resourceType":"product","resourceId":8012}};</script>',
      '<meta property="og:title" content="Body cord, 3-prong &amp; clip">',
      '<meta property="og:image" content="http://cdn.example/cord.jpg">',
      '<meta property="og:image:secure_url" content="https://cdn.example/cord.jpg">',
      "<title>Body cord – Fencing Club</title>"
    ].join("\n")
    expect(liveTheme(html)).toEqual({ name: "Fencing Club 2.4", id: "1234" })
    expect(pageResource(html)).toEqual({ type: "product", id: "8012" })
    expect(pageSummary(html)).toEqual({ title: "Body cord, 3-prong & clip", image: "https://cdn.example/cord.jpg" })
    expect(pageSummary("<title>\n  About us &#8211; Shop\n</title>")).toEqual({
      title: "About us – Shop",
      image: undefined
    })
  })
})

describe("telling kinds of page apart", () => {
  it("knows the home page, products, collections, pages and blog posts", () => {
    expect(pageKind("/")).toBe("home")
    expect(pageKind("/products/foil")).toBe("product")
    expect(pageKind("/collections/blades")).toBe("collection")
    expect(pageKind("/pages/about")).toBe("page")
    expect(pageKind("/blogs/news/new-blades")).toBe("article")
    expect(pageKind("/fr/products/foil")).toBe("product")
  })

  it("skips pages the checks don't read", () => {
    expect(pageKind("/blogs/news")).toBeUndefined()
    expect(pageKind("/collections/blades/products/foil")).toBeUndefined()
    expect(pageKind("/cart")).toBeUndefined()
  })
})

it("removes URL secrets and access credentials from copied page evidence", () => {
  expect(
    safeEvidence('{"url":"https://user:hidden@test.example/path?secret=private","access_token":"sensitive"}')
  ).toBe('{"url":"https://test.example/path","access_token":"[redacted]"}')
})

it("withholds review evidence and strips credentials from JSON escaped links", () => {
  expect(scriptEvidence('{"reviewBody":"Private content"}')).toBe("[redacted]")
  const input = JSON.stringify({ url: "https://user:private@shop.example/path?token=private" }).replaceAll("/", "\\/")
  expect(JSON.parse(scriptEvidence(input))).toEqual({ url: "https://shop.example/path" })
})
