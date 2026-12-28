import { expect, it, vi } from "vitest"
import { pageFindings } from "../shared/markupRules"
import { storefrontGraph, propertyCoverage } from "../worker/src/structuredDataGraph"

const url = "https://shop.example/products/shirt"
const schema = "https://schema.org/"
const productHtml =
  '<div itemscope itemtype="http://schema.org/Product"><meta itemprop="image" content="/shirt.jpg"><h1 itemprop="name">Shirt</h1><div itemprop="offers" itemscope itemtype="http://schema.org/Offer"><meta itemprop="priceCurrency" content="USD"><link itemprop="availability" href="https://schema.org/InStock"><span itemprop="price" content="30">$30</span></div></div>'
it("checks store references once per target and only in an identified, complete store graph", async () => {
  const script = (value: object, extra = "") =>
    `<script type="application/ld+json" ${extra}>${JSON.stringify({ "@context": "https://schema.org", ...value })}</script>`
  const meta = '<meta name="store-schema-facts" content="v1">'
  const ref = (name: string) => ({ "@id": "/#" + name })
  const offer = {
    "@type": "Offer",
    seller: ref("organization"),
    hasMerchantReturnPolicy: ref("return-policy"),
    shippingDetails: { "@type": "OfferShippingDetails", hasShippingService: ref("shipping") }
  }
  const item = { "@type": "Product", offers: [offer, offer] }
  const rules = async (html: string) => {
    const graph = await storefrontGraph(html, url)
    return pageFindings("product", graph.scripts)
      .filter((f) => f.rule.startsWith("unresolved-"))
      .map((f) => f.rule)
  }
  const unresolved = ["unresolved-organization", "unresolved-return-policy", "unresolved-shipping"]
  expect(await rules(script(item))).toEqual([])
  expect(await rules(meta + script(item))).toEqual(unresolved)
  expect(await rules(script(item, 'data-store-schema-references="v1"'))).toEqual(unresolved)
  expect(await rules(meta + script(item) + '<script type="application/ld+json">{</script>')).toEqual([])
  expect(await rules(meta + script({ seller: { "@id": "https://seller.example/#organization" } }))).toEqual([])
  const store = {
    "@type": "OnlineStore",
    ...ref("organization"),
    name: "Shop",
    hasMerchantReturnPolicy: { ...ref("return-policy"), "@type": "MerchantReturnPolicy", merchantReturnDays: 30 }
  }
  expect(await rules(meta + script(store) + script(item))).toEqual(["unresolved-shipping"])
  expect(
    await rules(
      meta + script(store) + script(item) + script({ ...ref("shipping"), "@type": "ShippingService", name: "Delivery" })
    )
  ).toEqual([])
})

it("validates nested product microdata without inventing script evidence", async () => {
  const graph = await storefrontGraph(productHtml, url)
  expect(graph.inlineProduct).toMatchObject({ name: "Shirt", offers: { price: "30", priceCurrency: "USD" } })
  expect(graph.scripts).toEqual([])
  const findings = pageFindings("product", graph.scripts, graph.inlineProduct)
  expect(findings.map((f) => f.rule)).toEqual(["no-brand", "no-barcode"])
  expect(findings.flatMap((f) => f.scripts)).toEqual([])
})
it.each([
  productHtml + productHtml,
  productHtml.replace("itemscope", 'itemscope itemref="extra"'),
  productHtml.replace('itemprop="offers"', 'itemprop="other"')
])("withholds incomplete microdata %s", async (html) => {
  expect((await storefrontGraph(html, url)).inlineProduct).toBeUndefined()
})
it("checks split roots once while keeping evidence for each property", async () => {
  const graph = await storefrontGraph(
    script({ "@id": "#p", name: "Shirt" }) +
      script({ "@id": "#p", "@type": "Product", offers: { "@type": "Offer", price: 12 } }),
    url
  )
  expect(graph.scripts.flatMap((s) => s.nodes)).toHaveLength(1)
  expect(graph.scripts[1]?.nodes?.[0]).toMatchObject({ name: "Shirt", "@type": "Product" })
  expect(graph.observations.find((o) => o.property === schema + "name")?.script).toBe(0)
  expect(pageFindings("product", graph.scripts).map((f) => f.rule)).not.toContain("no-name")
})
it("applies property-scoped contexts to nested aliases and inherits direction", async () => {
  const graph = await storefrontGraph(
    script({
      "@id": "#shirt",
      "@type": "Product",
      "@context": { "@direction": "rtl", group: { "@id": "@nest", "@context": { title: "schema:name" } } },
      group: { title: "Shirt" }
    }),
    url
  )
  expect(graph.complete).toBe(true)
  expect(graph.observations).toContainEqual(
    expect.objectContaining({
      entity: url + "#shirt",
      property: schema + "name",
      value: [{ "@value": "Shirt", "@direction": "rtl" }]
    })
  )
})

it.each([
  { "@context": { "@context": { title: "schema:name" } } },
  { name: { "@value": "Shirt", "@type": ["ex:x", "ex:y"] } }
])("rejects invalid JSON-LD syntax %j", async (data) => {
  expect((await storefrontGraph(script(data), url)).complete).toBe(false)
})
const script = (data: unknown, attrs = "") =>
  `<script type="application/ld+json; charset=utf-8" ${attrs}>${JSON.stringify(data)}</script>`

it("isolates an anonymous listing without an image beside a complete variant graph", async () => {
  const item = {
    "@type": "Product",
    name: "Shirt",
    url,
    offers: { "@type": "Offer", price: 10, priceCurrency: "USD" }
  }
  const extra = script({ "@context": "http://schema.org/", ...item })
  const group = script({
    "@context": schema,
    "@graph": [
      {
        "@type": "ProductGroup",
        name: "Shirt",
        url,
        hasVariant: Array.from({ length: 68 }, (_, index) => ({
          ...item,
          "@id": `#item-${index}`,
          image: `https://example.org/${index}.jpg`
        }))
      }
    ]
  })
  for (const html of [extra + group, group + extra, group]) {
    const graph = await storefrontGraph(html, url, true)
    expect(graph.complete).toBe(true)
    const gaps = pageFindings("product", graph.scripts, undefined, new URL(url)).filter(
      (finding) => finding.rule === "listing-image-gap"
    )
    expect(gaps.map(({ scripts }) => scripts)).toEqual(html === group ? [] : [[html.startsWith(extra) ? 0 : 1]])
  }
})

it("preserves JSON literals as data without interpreting their contents as linked nodes", async () => {
  const literal = { "@id": "#offer", "@type": "Offer", price: 12 }
  const graph = await storefrontGraph(
    script({
      "@context": { payload: { "@id": "https://example.org/payload", "@type": "@json" } },
      "@id": "#product",
      "@type": "Product",
      payload: literal,
      offers: { "@type": "@json", "@value": literal }
    }),
    url
  )
  expect(graph.complete).toBe(true)
  expect(graph.observations.find((o) => o.property === "https://example.org/payload")?.value).toEqual([
    { "@type": "@json", "@value": literal }
  ])
  expect(graph.observations.some((o) => o.entity === url + "#offer")).toBe(false)
  expect(graph.scripts[0]?.nodes?.[0]?.offers).toEqual([])
  expect(pageFindings("product", graph.scripts).map((f) => f.rule)).toContain("no-price")
})

it("resolves reverse offer links against the HTML base and preserves their direction", async () => {
  const html =
    '<base href="/catalog/">' +
    script({
      "@type": "Offer",
      "@id": "#offer",
      price: 20,
      priceCurrency: "USD",
      "@reverse": { offers: { "@id": "#item", "@type": "Product", name: "Shirt" } }
    })
  const graph = await storefrontGraph(html, url)
  expect(graph.complete).toBe(true)
  expect(graph.scripts[0]?.nodes).toMatchObject([{ "@type": "Product", offers: { price: 20 } }])
  expect(propertyCoverage(graph, "https://shop.example/catalog/#item", "http://schema.org/offers")).toBe("provided")
})

it("withholds conflicting scopes rather than borrowing a price from a different graph", async () => {
  const graph = await storefrontGraph(
    script([
      { "@id": "#a", "@graph": [{ "@id": "#product", "@type": "Product", offers: { "@id": "#offer" } }] },
      { "@id": "#b", "@graph": [{ "@id": "#offer", "@type": "Offer", price: 50 }] }
    ]),
    url
  )
  expect(graph.complete).toBe(false)
  expect(graph.observations.find((o) => o.property === schema + "price")?.graph).toBe(url + "#b")
  expect(propertyCoverage(graph, url + "#offer", schema + "price")).toBe("unverified")
})

it("does not count a separate review fragment as a variant missing its price", async () => {
  const review = script({
    "@id": "#product",
    "@type": "Product",
    aggregateRating: { ratingValue: 4.5, reviewCount: 10 }
  })
  const group = script({
    "@id": "#product",
    "@type": "ProductGroup",
    name: "Shirt",
    hasVariant: [{ "@type": "Product", offers: { price: 15, priceCurrency: "USD", availability: "InStock" } }]
  })
  for (const html of [review + group, group + review]) {
    const graph = await storefrontGraph(html, url)
    expect(graph.complete).toBe(true)
    const rules = pageFindings("product", graph.scripts).map((f) => f.rule)
    expect(rules).not.toContain("no-price")
    expect(rules).not.toContain("no-name")
  }
})

it("expands aliases, included definitions, nested main entities and offers in separate scripts", async () => {
  const html =
    script({
      "@context": ["https://schema.org", { cost: "schema:price", title: "schema:name" }],
      "@type": "WebPage",
      mainEntity: { "@id": "#p", "@type": "Product", title: "Shirt", offers: { "@id": "#o" } },
      "@included": [{ "@type": "Thing", name: "Extra" }]
    }) +
    script({
      "@graph": [
        { "@id": "#o", "@type": "Offer", "schema:price": "9.00", availability: "InStock", priceCurrency: "USD" }
      ]
    })
  const graph = await storefrontGraph(html, url)
  expect(graph.complete).toBe(true)
  expect(graph.scripts[0]?.nodes).toContainEqual(
    expect.objectContaining({ name: "Shirt", offers: expect.objectContaining({ price: "9.00" }) })
  )
  expect(pageFindings("product", graph.scripts).map((f) => f.rule)).not.toContain("no-price")
  expect(propertyCoverage(graph, url + "#p", schema + "name")).toBe("provided")
  expect(propertyCoverage(graph, url + "#p", schema + "price")).toBe("missing")
  expect(propertyCoverage(graph, url + "#o", schema + "price")).toBe("provided")
})

it("retains arbitrary predicates, language maps and lists without treating script-like text as evidence", async () => {
  const data = {
    "@context": { ex: "https://example.org/", label: { "@id": "ex:title", "@container": "@language" } },
    "@id": "#p",
    label: { en: "Red", fr: "Rouge" },
    "ex:options": { "@list": [1, 2] }
  }
  const graph = await storefrontGraph(
    `<template>${script(data)}</template><!--${script(data)}-->` +
      script(data, 'id="store-schema-supplement" data-store-schema="coverage-v1"'),
    url
  )
  expect(graph.scripts).toHaveLength(1)
  expect(graph.observations).toContainEqual(
    expect.objectContaining({
      property: "https://example.org/title",
      value: expect.arrayContaining([{ "@language": "fr", "@value": "Rouge" }])
    })
  )
  expect(propertyCoverage(graph, url + "#p", "https://example.org/options")).toBe("merchant-kit")
})

it("does not fetch external contexts or trust ambiguous or oversized reads", async () => {
  const fetch = vi.spyOn(globalThis, "fetch")
  try {
    for (const data of [
      { "@context": "https://example.org/context", "@type": "Product" },
      { "@type": "Product", offers: { "@id": "#p" }, "@id": "#p" },
      { name: "x".repeat(512001) }
    ]) {
      const graph = await storefrontGraph(script(data), url)
      expect(graph.complete).toBe(false)
      expect(propertyCoverage(graph, url + "#p", schema + "offers")).toBe("unverified")
    }
    expect(fetch).not.toHaveBeenCalled()
  } finally {
    fetch.mockRestore()
  }
})
it("recognizes inline evidence and retains duplicate-key diagnostics", async () => {
  const graph = await storefrontGraph(
    '<div itemscope itemtype="https://schema.org/Product"><span property="schema:sku"></span></div><script type="application/ld+json">{"name":"a","name":"b"}</script>',
    url
  )
  expect([...graph.inline]).toEqual(["Product", "sku"])
  expect(pageFindings("product", graph.scripts).map((f) => f.rule)).toEqual(["duplicate-key"])
})
it("keeps embed policy links distinct from a product override", async () => {
  const policy = { "@id": "#returns", "@type": "MerchantReturnPolicy", merchantReturnDays: 30 }
  const html =
    script(
      { "@type": "OnlineStore", hasMerchantReturnPolicy: policy },
      'id="store-schema-publisher" data-store-schema="store-facts-v1"'
    ) +
    script({
      "@type": "Product",
      name: "Shirt",
      offers: { "@type": "Offer", hasMerchantReturnPolicy: { "@id": "#returns" } }
    })
  const graph = await storefrontGraph(html, url)
  expect(graph.complete).toBe(true)
  expect(graph.scripts[1]?.nodes?.[0]?.offers).toEqual({
    "@type": "Offer",
    hasMerchantReturnPolicy: { "@id": url + "#returns" }
  })
})

it("joins split offers and rejects inconsistent prices and excessive reference expansion", async () => {
  const product = script({ "@type": "Product", name: "Shirt", offers: { "@id": "#offer" } })
  const first = script({ "@id": "#offer", "@type": "Offer", price: "15" })
  const second = script({ "@id": "#offer", priceCurrency: "USD", availability: "InStock" })
  const graph = await storefrontGraph(product + first + second, url)
  expect(graph.complete).toBe(true)
  expect(graph.scripts[0]?.nodes?.[0]?.offers).toMatchObject({ price: "15", priceCurrency: "USD" })
  expect((await storefrontGraph(product + first + script({ "@id": "#offer", price: "12" }), url)).complete).toBe(false)
  const shared = Array.from({ length: 10 }, (_, i) => ({
    "@id": "#" + i,
    offers: Array.from({ length: 5 }, () => ({ "@id": "#" + (i + 1) }))
  }))
  expect((await storefrontGraph(script(shared), url)).complete).toBe(false)
})

it("does not parse beyond the JSON-LD collection budget or certify partial evidence", async () => {
  const graph = await storefrontGraph(script({ name: "item" }).repeat(81), url)
  expect(graph.scripts).toHaveLength(80)
  expect(graph.complete).toBe(false)
  const huge = await storefrontGraph(script({ name: "x".repeat(512001) }), url)
  expect(huge.scripts).toEqual([])
  expect(huge.complete).toBe(false)
})
