import { describe, expect, it } from "vitest"
import { jsonError } from "../shared/jsonSyntax"
import {
  liquidScripts,
  scriptMatch,
  sectionNames,
  sectionTypes,
  writingLines,
  writingScript
} from "../shared/themeScripts"

const productLiquid = [
  '<div class="product">{{ product.title }}</div>', // 1
  '<script type="application/ld+json">', // 2
  "  {", // 3
  '    "@context": "http://schema.org/",', // 4
  '    "@type": "Product",', // 5
  '    "name": {{ product.title | json }},', // 6
  '    "brand": { "@type": "Brand", "name": {{ product.vendor | json }} },', // 7
  '    "offers": [', // 8
  "      {%- for variant in product.variants -%}", // 9
  "        {", // 10
  '          "@type": "Offer",', // 11
  "          {%- if variant.barcode.size == 14 -%}", // 12
  '            "gtin14": {{ variant.barcode }},', // 13
  "          {%- endif -%}", // 14
  '          "price": {{ variant.price | divided_by: 100.0 | json }},', // 15
  '          "priceCurrency": {{ cart.currency.iso_code | json }}', // 16
  "        }{% unless forloop.last %},{% endunless %}", // 17
  "      {%- endfor -%}", // 18
  "    ]", // 19
  "  }", // 20
  "</script>" // 21
].join("\n")

const headerLiquid = [
  '<script type="application/ld+json">',
  '  { "@context": "http://schema.org", "@type": "Organization", "name": {{ shop.name | json }} }',
  "</script>",
  "{% comment %}",
  '<script type="application/ld+json">{ "@type": "WebSite", "name": {{ shop.name | json }} }</script>',
  "{% endcomment %}"
].join("\n")

const product = { filename: "sections/main-product.liquid", content: productLiquid }
const featured = { filename: "sections/featured-product.liquid", content: productLiquid }
const header = { filename: "sections/header.liquid", content: headerLiquid }

/** What the product Liquid renders, all on one line as whitespace control leaves the offers. */
const sentProduct = (barcode: string) =>
  `{
    "@context": "http://schema.org/",
    "@type": "Product",
    "name": "Club glove",
    "brand": { "@type": "Brand", "name": "Leon Paul" },
    "offers": [{"@type": "Offer","gtin14": ${barcode},"price": 45.0,"priceCurrency": "USD"}]
  }`

describe("a theme file's JSON-LD", () => {
  it("finds each script with the line its body starts on, leaving out commented-out ones", () => {
    expect(liquidScripts(product).map(({ file, line, lines }) => [file, line, lines.length])).toEqual([
      ["sections/main-product.liquid", 3, 18]
    ])
    expect(liquidScripts(header).map(({ line, body }) => [line, body.includes("Organization")])).toEqual([[2, true]])
  })
})

describe("which file wrote a script", () => {
  const scripts = [product, header].flatMap(liquidScripts)

  it("picks the Liquid whose own text the page sent", () => {
    expect(writingScript(sentProduct('"00850058146294"'), scripts)?.file).toBe("sections/main-product.liquid")
    expect(writingScript('{"@context":"http://schema.org","@type":"Organization","name":"Club"}', scripts)?.file).toBe(
      "sections/header.liquid"
    )
  })

  it("finds no file for a script the theme's Liquid doesn't write", () => {
    expect(
      writingScript('{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[]}', scripts)
    ).toBeUndefined()
  })

  it("tells the same Liquid in two sections apart by the section the script was in", () => {
    const both = [featured, product].flatMap(liquidScripts)
    const types = sectionTypes([
      {
        filename: "templates/product.json",
        content: '/* Made by Shopify */ {"sections":{"main":{"type":"main-product"}}}'
      },
      { filename: "templates/index.json", content: '{"sections":{"featured_1":{"type":"featured-product"}}}' }
    ])
    const sent = sentProduct('"00850058146294"')
    expect(writingScript(sent, both, sectionNames("template--123__main", types))?.file).toBe(
      "sections/main-product.liquid"
    )
    expect(writingScript(sent, both, sectionNames("template--456__featured_1", types))?.file).toBe(
      "sections/featured-product.liquid"
    )
    expect(sectionNames("header", types)).toEqual(new Set(["header"]))
  })

  it("matches Shopify's structured_data filter only weakly, to what it outputs for its object", () => {
    const filter = { body: "{{ product | structured_data }}" }
    expect(scriptMatch('{"@type":"ProductGroup","name":"Club glove"}', filter)).toBeGreaterThan(0)
    expect(
      writingScript(
        sentProduct('"1"'),
        liquidScripts({
          filename: "sections/main-product.liquid",
          content: '<script type="application/ld+json">{{ product | structured_data }}</script>'
        })
      )
    ).toBeUndefined()
    expect(scriptMatch('{"@type":"Article","headline":"News"}', filter)).toBe(0)
    expect(scriptMatch(sentProduct('"1"'), filter)).toBeLessThan(
      scriptMatch(sentProduct('"1"'), liquidScripts(product)[0] ?? filter)
    )
  })
})

describe("which lines wrote a line the page sent", () => {
  const [script] = liquidScripts(product)
  if (!script) {
    throw new Error("The product Liquid has no script")
  }

  it("finds the line that wrote where JSON stops, on a line whitespace control joined", () => {
    const sent = sentProduct("00850058146294")
    const error = jsonError(sent)
    expect(error).toMatchObject({ problem: "leading-zero", key: "gtin14" })
    const line = sent.split("\n")[(error?.line ?? 0) - 1] ?? ""
    expect(writingLines(script, line, error?.column)).toEqual([13])
  })

  it("finds the lines behind a line of readable JSON laid out a key a line", () => {
    expect(writingLines(script, '      "price": 45,')).toEqual([15])
    expect(writingLines(script, '      "priceCurrency": "USD"')).toEqual([16])
    expect(writingLines(script, '  "name": "Club glove",')).toEqual([6])
  })

  it("gives the line just before a spot no line wrote, such as a missing comma", () => {
    const [missing] = liquidScripts({
      filename: "snippets/product-schema.liquid",
      content: [
        '<script type="application/ld+json">',
        '{ "@type": "Product",',
        '  "name": {{ product.title | json }}',
        '  "brand": {{ product.vendor | json }} }',
        "</script>"
      ].join("\n")
    })
    const sent = '{ "@type": "Product", "name": "Club glove" "brand": "Leon Paul" }'
    const error = jsonError(sent)
    expect(error?.problem).toBe("missing-comma")
    expect(missing && writingLines(missing, sent, error?.column)).toEqual([3])
  })
})
