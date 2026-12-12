import { describe, expect, it } from "vitest"
import { jsonError } from "../shared/jsonSyntax"
import { liveTheme, pageKind, pageResource, pageScripts, pageSummary } from "../shared/pageMarkup"

const script = (body: unknown, attributes = "") =>
  `<script type="application/ld+json"${attributes}>${typeof body === "string" ? body : JSON.stringify(body)}</script>`

describe("finding where a script stops being JSON", () => {
  it("accepts valid JSON", () => {
    expect(jsonError('{ "a": [1, -2.5e3, "x\\n", true, null], "b": {} }')).toBeUndefined()
  })

  it("points at a comma with nothing after it", () => {
    const text = '{\n  "price": 18.0,\n  "priceCurrency": "USD",\n}'
    expect(jsonError(text)).toEqual({ problem: "trailing-comma", offset: text.indexOf('",') + 1, line: 3, column: 25 })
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

  it("finds anything else out of place", () => {
    expect(jsonError("{'name': 'Foil'}")).toMatchObject({ problem: "unexpected", line: 1, column: 2 })
    expect(jsonError('{"a": 1} x')).toMatchObject({ problem: "unexpected" })
  })
})

describe("reading a page's scripts", () => {
  it("tells the theme's, another app's and the embed's scripts apart", () => {
    const html = [
      script({ "@type": "Product", name: "Foil" }),
      "<!-- BEGIN app block: shopify://apps/judge-me-reviews/blocks/review_widget/61cc -->",
      "<div><!-- BEGIN app snippet: widget -->",
      script({ "@type": "Product", name: "Foil", aggregateRating: {} }),
      "<!-- END app snippet --></div><!-- END app block -->",
      script({ "@type": "OnlineStore" }, ' id="merchant-kit-structured-data"'),
      script({ "@context": "https://schema.org", "@graph": [{ "@type": "WebSite" }, { "@type": "BreadcrumbList" }] })
    ].join("\n")
    expect(pageScripts(html).map(({ source, nodes }) => [source, nodes?.map((node) => node["@type"])])).toEqual([
      [{ kind: "theme" }, ["Product"]],
      [{ kind: "app", app: "judge-me-reviews" }, ["Product"]],
      [{ kind: "embed" }, ["OnlineStore"]],
      [{ kind: "theme" }, ["WebSite", "BreadcrumbList"]]
    ])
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
