import { expect, it, vi } from "vitest"
import { renderedMarkup } from "../worker/src/structuredDataBrowser"
import { coverageReport } from "../worker/src/structuredDataCoverage"
const url = new URL("https://shop.example/products/cap")
const shop = "shop.myshopify.com"
const meta =
  '<meta name="store-schema-facts" content="v1" data-template="product" data-country="US" data-locale="en"><link rel="canonical" href="' +
  url.href +
  '">'
const theme =
  '<script>Shopify.shop = "' +
  shop +
  '"; Shopify.theme = {"name":"Sample","id":123,"role":"main"};ShopifyAnalytics.meta={"page":{"resourceType":"product","resourceId":42}};</script>'
const ld = (value: object, attrs = "") =>
  '<script type="application/ld+json" ' + attrs + ">" + JSON.stringify(value) + "</script>"
const product = ld({ "@type": "Product", "@id": "#cap", name: "Cap" })
const extra = ld(
  { "@id": url.href + "#cap", image: "cap.jpg" },
  'id="store-schema-supplement" data-store-schema="coverage-v1"'
)
const source = theme + meta + product
const markup = meta + product + extra
const result = {
  shop,
  url: url.href,
  status: 200,
  resource: ["product", "42"],
  theme: "123",
  inline: false,
  source: meta + product,
  markup
}
it("withholds review author details and non-web identifiers", async () => {
  const review = ld({
    "@type": "Review",
    "@id": "mailto:private@example.com",
    author: { "@type": "Person", name: "Private reviewer", url: "tel:555-0100" }
  })
  const report = await coverageReport(product + review, url, "product")
  expect(JSON.stringify(report)).not.toMatch(/private|555-0100/i)
  expect(report.entities.map((e) => e.types)).toContainEqual(["Person"])
  const linked = ld({
    "@id": "#cap",
    review: {
      "@type": "Review",
      "@id": "https://shop.example/reviews/private-reviewer",
      author: { "@type": "Person", "@id": "#private-reviewer", name: "Private reviewer" }
    }
  })
  const withLinks = await coverageReport(product + linked, url, "product")
  expect(JSON.stringify(withLinks)).not.toContain("private-reviewer")
  expect(withLinks.entities.find((entity) => entity.types.includes("Product"))?.id).toBe(url.href + "#cap")
})
function bindings(change: object = {}, success = true) {
  const script = vi.fn<() => Promise<Response>>(async () =>
    Response.json({ success: true, result: { ...result, ...change } })
  )
  return { COVERAGE_BROWSER: { script }, COVERAGE_LIMIT: { limit: async () => ({ success }) } }
}
it("treats Shopify's app comments as optional without dropping Merchant Kit ownership", async () => {
  const wrapped =
    theme +
    meta +
    "<!-- BEGIN app block: shopify://apps/reviews/blocks/widget/123 -->" +
    product +
    "<!-- END app block -->"
  expect(await renderedMarkup(bindings(), shop, url, wrapped)).toBeDefined()
  const claimed = wrapped.replace(
    "<script type=",
    '<script data-store-schema="store-facts-v1" id="store-schema-publisher" type='
  )
  expect(await renderedMarkup(bindings(), shop, url, claimed)).toBeUndefined()
})
it("marks a verified new field on one subject and keeps previous fields independent", async () => {
  const observation = await renderedMarkup(bindings(), shop, url, source)
  expect(observation).toBeDefined()
  const report = await coverageReport(source, url, "product", observation)
  expect(report.rendered).toBe(true)
  const fields = report.entities[0]?.fields
  expect(fields).toContainEqual(expect.objectContaining({ property: "image", status: "filled", scripts: [2] }))
  expect(fields).toContainEqual(expect.objectContaining({ property: "name", status: "provided", scripts: [1] }))
  expect(JSON.stringify(report)).not.toContain("Shopify.shop")
})
it("keeps Liquid policy references in the original evidence alongside a later browser supplement", async () => {
  const links = ld(
    { "@id": "#offer", hasMerchantReturnPolicy: { "@id": "/#return-policy" } },
    'id="store-schema-offer-links" data-store-schema-references="v1"'
  )
  const report = await coverageReport(source + links, url, "product", {
    source: meta + product + links,
    markup: meta + product + links + extra
  })
  expect(report.rendered).toBe(true)
  expect(report.sources).toEqual([
    { owner: "external", stage: "original" },
    { owner: "merchant", stage: "original" },
    { owner: "merchant", stage: "added" }
  ])
  expect(report.entities.flatMap((item) => item.fields)).toContainEqual(
    expect.objectContaining({ property: "image", status: "filled" })
  )
})
it("keeps concurrent publishers visible without claiming a fill", async () => {
  const report = await coverageReport(source, url, "product", {
    source,
    markup: markup + ld({ "@id": "#cap", image: "cap.jpg" })
  })
  expect(report.entities[0]?.fields).toContainEqual(
    expect.objectContaining({ property: "image", status: "provided", overlap: true })
  )
})
it.each([
  { shop: "other.myshopify.com" },
  { theme: "456" },
  { url: url.href + "?variant=12" },
  { status: 206 },
  { resource: ["product", "77"] },
  { resource: ["article", "42"] },
  { resource: null },
  { inline: true },
  { markup: markup.replace("US", "CA") },
  { source: source.replace("Cap", "Bag") },
  { source: result.source.replace("US", "CA") },
  { markup: markup.replace(url.href, "https://other.example/") },
  { markup: markup + meta }
])("rejects a mismatched browser result %#", async (change) => {
  expect(await renderedMarkup(bindings(change), shop, url, source)).toBeUndefined()
})
it("never opens a browser on an exhausted budget or another shop", async () => {
  for (const [env, target] of [
    [bindings({}, false), shop],
    [bindings(), "other.myshopify.com"]
  ] as const) {
    expect(await renderedMarkup(env, target, url, source)).toBeUndefined()
    expect(env.COVERAGE_BROWSER.script).not.toHaveBeenCalled()
  }
})
it.each([meta + extra, markup + extra, markup + ld({ "@context": "https://unsupported.example" })])(
  "withholds a fill for replaced, duplicate or incomplete evidence %#",
  async (html) => {
    const report = await coverageReport(source, url, "product", { source, markup: html })
    expect(report.rendered).toBe(false)
    expect(JSON.stringify(report)).not.toContain('"filled"')
  }
)
it("does not infer fills from an anonymous ID or from an owned field without a baseline", async () => {
  const anonymous = extra.replace('"@id":"' + url.href + '#cap",', "")
  const first = await coverageReport(markup, url, "product")
  const second = await coverageReport(source, url, "product", { source, markup: meta + product + anonymous })
  for (const report of [first, second]) {
    expect(report.entities.flatMap((entity) => entity.fields).some((field) => field.status === "filled")).toBe(false)
  }
})

it("keeps anonymous and separately linked reviewer details out of coverage", async () => {
  const body =
    ld({
      "@type": "Product",
      "@id": "#cap",
      review: [
        { author: { url: "https://shop.example/private", image: "private.jpg" } },
        { "@type": "CriticReview", author: { "@id": "#private" } }
      ]
    }) + ld({ "@id": "#private", url: "https://shop.example/private", image: "private.jpg" })
  expect(JSON.stringify(await coverageReport(body, url, "product"))).not.toContain("private")
})

it("checks visible commerce content and loyalty terms independently", async () => {
  const report = await coverageReport(
    ld([
      { "@type": "MemberProgram", name: "Store points", hasTiers: { "@type": "MemberProgramTier", name: "Gold" } },
      { "@type": "FAQPage", mainEntity: { "@type": "Question", name: "When?" } },
      { "@type": "VideoObject", name: "Help" }
    ]),
    url,
    "page"
  )
  const missing = report.entities.flatMap((entity) =>
    entity.fields.filter((f) => f.status === "missing").map((f) => f.property)
  )
  expect(missing).toEqual(expect.arrayContaining(["hasTierBenefit", "acceptedAnswer", "thumbnailUrl", "uploadDate"]))
})

it("keeps the verified store visible when an article credits it and avoids demanding accepted answers on a Q&A page", async () => {
  const id = url.origin + "/#organization"
  const data = ld([
    { "@type": "OnlineStore", "@id": id, name: "Example store" },
    { "@type": "BlogPosting", author: { "@id": id } },
    {
      "@type": "QAPage",
      mainEntity: { "@type": "Question", name: "When?", suggestedAnswer: { "@type": "Answer", text: "Soon" } }
    }
  ])
  const report = await coverageReport(data, url, "article")
  expect(report.entities.find((e) => e.id === id)?.fields).toContainEqual(
    expect.objectContaining({ property: "name", values: ["Example store"] })
  )
  expect(JSON.stringify(report)).not.toContain("acceptedAnswer")
})

it.each([{ success: false, result }, result, { success: true, result: null }])(
  "rejects unsuccessful or incomplete Browser Run envelopes %#",
  async (body) => {
    const env = bindings()
    env.COVERAGE_BROWSER.script.mockResolvedValueOnce(Response.json(body))
    expect(await renderedMarkup(env, shop, url, source)).toBeUndefined()
  }
)

it("does not invoke the browser on password pages or when the product identity is missing", async () => {
  const env = bindings()
  const password = new URL("/password", url)
  expect(await renderedMarkup(env, shop, password, source.replace(url.href, password.href))).toBeUndefined()
  expect(await renderedMarkup(env, shop, url, source.replace("resourceType", "unknown"))).toBeUndefined()
  expect(env.COVERAGE_BROWSER.script).not.toHaveBeenCalled()
})
it("rejects a response that outlives the observation window", async () => {
  const env = bindings()
  vi.useFakeTimers()
  try {
    env.COVERAGE_BROWSER.script.mockImplementationOnce(async () => {
      vi.setSystemTime(Date.now() + 31_000)
      return Response.json({ success: true, result })
    })
    expect(await renderedMarkup(env, shop, url, source)).toBeUndefined()
  } finally {
    vi.useRealTimers()
  }
})

it("limits each code excerpt to the selected block and keeps the observed price format", async () => {
  const offer = (price: string) =>
    ld({
      "@type": "Product",
      "@id": "#item",
      offers: {
        "@type": "Offer",
        sku: "GEAR-M",
        url: url.href + "?variant=42",
        price,
        priceCurrency: "USD",
        description: "Never expose private notes",
        seller: { "@type": "Organization", name: "Sample" }
      }
    })
  const report = await coverageReport(offer("129.00") + offer("149.00"), url, "product")
  expect(report.comparisons?.[0]?.[1].excerpt).toEqual({
    type: "Offer",
    sku: "GEAR-M",
    currency: "USD",
    value: "149.00"
  })
  expect(JSON.stringify(report.comparisons)).not.toContain("private notes")
})

it("pairs conflicting values with their own script and keeps variants and markets separate", async () => {
  const entry = (id: string, price: number, availability: string, rating: number, currency = "USD") =>
    ld({
      "@type": "Product",
      "@id": "#cap",
      url: url.href + "?variant=" + id,
      aggregateRating: { "@type": "AggregateRating", ratingValue: rating },
      offers: { "@type": "Offer", url: url.href + "?variant=" + id, price, priceCurrency: currency, availability }
    })
  const first = entry("42", 12, "InStock", 4)
  const report = await coverageReport(first + entry("42", 14, "OutOfStock", 5), url, "product")
  expect(report.comparisons?.map((pair) => pair.map((v) => [v.property, v.script, v.value, v.variant]))).toEqual([
    [
      ["price", 1, "12", "42"],
      ["price", 2, "14", "42"]
    ],
    [
      ["availability", 1, "InStock", "42"],
      ["availability", 2, "OutOfStock", "42"]
    ],
    [
      ["aggregateRating.ratingValue", 1, "4", "42"],
      ["aggregateRating.ratingValue", 2, "5", "42"]
    ]
  ])
  for (const next of [entry("43", 14, "OutOfStock", 5), entry("42", 15, "OutOfStock", 4, "CAD"), first]) {
    expect((await coverageReport(first + next, url, "product")).comparisons).toBeUndefined()
  }
})
it("shows a GTIN difference only for an independently identified product", async () => {
  const item = (id: string, gtin: string) => ld({ "@type": "Product", "@id": id, url: url.href, gtin13: gtin })
  const first = item("#cap", "4006381333931")
  const report = await coverageReport(first + item("#cap", "5012345678900"), url, "product")
  expect(report.comparisons?.[0]?.map((v) => v.value)).toEqual(["4006381333931", "5012345678900"])
  expect((await coverageReport(first + item("#other", "5012345678900"), url, "product")).comparisons).toBeUndefined()
})
it("locates referenced offer prices without publishing query strings", async () => {
  const part = (id: string, price: number) =>
    ld({ "@type": "Product", url: url.href, offers: { "@id": id } }) +
    ld({ "@type": "Offer", "@id": id, url: url.href + "?variant=42&token=hidden", price, priceCurrency: "USD" })
  const body =
    part("#one", 12) +
    ld({
      "@type": "Product",
      url: url.href,
      offers: { "@type": "Offer", price: 14, priceCurrency: "USD", url: url.href + "?variant=42" }
    })
  const report = await coverageReport(body, url, "product")
  expect(report.comparisons?.[0]?.map((v) => v.script)).toEqual([2, 3])
  expect(JSON.stringify(report)).not.toContain("hidden")
})

it("includes each anchored variant and avoids confusing ranges with specific prices", async () => {
  const group = (offset: number) =>
    ld({
      "@type": "ProductGroup",
      hasVariant: [1, 2].map((id) => ({
        "@type": "Product",
        offers: { "@type": "Offer", url: url.href + "?variant=" + id, priceCurrency: "USD", price: id * 10 + offset }
      }))
    })
  const pairs = await coverageReport(group(0) + group(1), url, "product")
  expect(pairs.comparisons?.map(([a]) => a.variant)).toEqual(["1", "2"])
  const single = (offers: object) => ld({ "@type": "Product", offers: { priceCurrency: "USD", ...offers } })
  const price = single({ "@type": "Offer", price: 15 })
  for (const set of [group(0), single({ "@type": "AggregateOffer", lowPrice: 10, highPrice: 30 })]) {
    expect((await coverageReport(set + price, url, "product")).notices.some((n) => n.rule === "two-prices")).toBe(false)
  }
  const spec = single({ "@type": "Offer", priceSpecification: { "@type": "UnitPriceSpecification", price: 20 } })
  const report = await coverageReport(spec + price, url, "product")
  expect(report.comparisons?.[0]?.map((a) => a.currency)).toEqual(["USD", "USD"])
  expect(report.notices.find((n) => n.rule === "two-prices")).toMatchObject({ scripts: [], fields: [] })
})

it("withholds contradictory or repeated variant selections across the product and offer", async () => {
  const item = (parent: string, child: string, price: number) =>
    ld({
      "@type": "Product",
      url: url.href + parent,
      offers: {
        "@type": "Offer",
        price,
        priceCurrency: "USD",
        availability: price === 10 ? "InStock" : "OutOfStock",
        url: url.href + child
      }
    })
  const valid = item("", "?variant=43", 10)
  for (const other of [item("?variant=42", "?variant=43", 11), item("", "?variant=42&variant=43", 12)]) {
    const report = await coverageReport(valid + other, url, "product")
    expect(report.feed?.offers.map((item) => item.price)).toEqual(["10"])
    expect(report.comparisons).toBeUndefined()
    expect(report.notices.some((n) => n.rule === "two-prices" || n.rule === "conflicting-properties")).toBe(false)
  }
})

it("distinguishes a store policy link from a finite or offer-level return policy", async () => {
  const policy = { "@type": "MerchantReturnPolicy", merchantReturnLink: "https://shop.example/returns" }
  const gaps = async (parent: string, details: object) => {
    const report = await coverageReport(
      ld({ "@type": parent, hasMerchantReturnPolicy: { ...policy, ...details } }),
      url,
      "home"
    )
    return report.entities
      .find((e) => e.types.includes("MerchantReturnPolicy"))
      ?.fields.filter((f) => f.status === "missing")
      .map((f) => f.property)
  }
  expect(await gaps("OnlineStore", {})).toEqual([])
  expect(await gaps("Offer", {})).toEqual(["applicableCountry", "returnPolicyCategory"])
  expect(
    await gaps("Organization", {
      applicableCountry: "US",
      returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow"
    })
  ).toEqual(["merchantReturnDays"])
  expect(
    await gaps("Organization", { applicableCountry: "US", returnPolicyCategory: "MerchantReturnUnlimitedWindow" })
  ).toEqual([])
})
it("resolves shipping roles, including referenced regions, without requiring delivery for exclusions", async () => {
  const service = {
    "@type": "ShippingService",
    shippingConditions: {
      "@type": "ShippingConditions",
      shippingDestination: { "@id": "#us" },
      shippingRate: { "@type": "MonetaryAmount", value: 0, currency: "USD" }
    }
  }
  const report = await coverageReport(
    ld([
      service,
      { "@type": "DefinedRegion", "@id": "#us", addressCountry: "US" },
      { "@type": "MonetaryAmount", value: 100 },
      { "@type": "OfferShippingDetails", hasShippingService: { "@id": "#standard" } },
      {
        "@type": "OfferShippingDetails",
        doesNotShip: true,
        shippingDestination: { "@type": "DefinedRegion", addressCountry: "CA" }
      }
    ]),
    url,
    "home"
  )
  expect(report.entities.flatMap((e) => e.fields.filter((f) => f.status === "missing"))).toEqual([])
  const amounts = report.entities
    .filter((e) => e.types.includes("MonetaryAmount"))
    .map((e) => e.fields.find((f) => f.property === "value")?.values)
  expect(amounts).toEqual([["0"], []])
  const broken = await coverageReport(
    ld({
      "@type": "OfferShippingDetails",
      shippingDestination: { "@type": "DefinedRegion" },
      shippingRate: { "@type": "MonetaryAmount", maxValue: 5 }
    }),
    url,
    "home"
  )
  expect(
    broken.entities.flatMap((e) => e.fields.filter((f) => f.status === "missing").map((f) => f.property)).sort()
  ).toEqual(["addressCountry", "currency", "deliveryTime"])
})
it("accepts linked variants without requiring the inverse hasVariant as well", async () => {
  const report = await coverageReport(
    ld([
      { "@type": "ProductGroup", "@id": "#parent", name: "Jacket" },
      { "@type": "Product", isVariantOf: { "@id": "#parent" } }
    ]),
    url,
    "product"
  )
  expect(report.entities.flatMap((e) => e.fields.filter((f) => f.status === "missing"))).toEqual([])
})

it("finds missing variant barcodes but accepts a product ISBN or a GTIN on its linked offer", async () => {
  const offer = { "@type": "Offer", price: 20, priceCurrency: "USD", availability: "InStock" }
  const product = { "@type": "Product", offers: offer }
  const body = ld([
    {
      "@type": "ProductGroup",
      hasVariant: [
        { ...product, "@id": "#missing" },
        { ...product, "@id": "#book", isbn: "1234567890" },
        { ...product, "@id": "#linked", offers: { "@id": "#offer" } }
      ]
    },
    { ...offer, "@id": "#offer", gtin13: "4006381333931" }
  ])
  const report = await coverageReport(body, url, "product")
  expect(
    report.entities
      .filter((e) => e.fields.some((f) => f.property === "gtin" && f.status === "missing"))
      .map((e) => e.id)
  ).toEqual([url.href + "#missing"])
})

it("keeps blank, boolean and unresolved barcodes distinct from supplied identifiers", async () => {
  for (const gtin of ["  ", false, ""]) {
    for (const offers of [{ price: 1 }, { "@type": "AggregateOffer", lowPrice: 1 }, { "@id": "#external" }]) {
      const report = await coverageReport(ld({ "@type": "Product", gtin, offers }), url, "product")
      const item = report.entities.find((e) => e.types.includes("Product"))
      expect(item?.fields.find((f) => f.property === "gtin")?.status).toBe("@id" in offers ? "unverified" : "missing")
    }
  }
})

it("distinguishes variant rows without revealing arbitrary entity query data", async () => {
  const ids = [
    "?variant=42#product",
    "?variant=43#offer",
    "?variant=44&token=hidden",
    "?variant=45#hidden",
    "?variant=46?hidden",
    "?variant=47&variant=48"
  ]
  const markup = ld([
    ...ids.map((id) => ({ "@type": "Product", "@id": url.href + id, name: "Cap" })),
    { "@type": "Product", "@id": "https://other.example/products/cap?variant=49", name: "Cap" },
    { "@type": "Person", "@id": url.href + "?variant=50#product", name: "Hidden" }
  ])
  const report = await coverageReport(markup, url, "product")
  expect(report.entities.map((e) => e.id).filter((id) => id.includes("?"))).toEqual([
    url.href + "?variant=42#product",
    url.href + "?variant=43#offer"
  ])
  expect(JSON.stringify(report)).not.toMatch(/hidden/i)
})
