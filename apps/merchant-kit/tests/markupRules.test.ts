import { describe, expect, it } from "vitest"
import { findingKey, pageFindings, ruleFeatures } from "../shared/markupRules"
import type { JsonLdNode, PageScript, ScriptSource } from "../shared/pageMarkup"

const theme: ScriptSource = { kind: "theme" }
const reviews: ScriptSource = { kind: "app", app: "judge-me-reviews" }
const embed: ScriptSource = { kind: "embed" }

const scriptOf = (source: ScriptSource, ...nodes: JsonLdNode[]): PageScript => ({ source, body: "", nodes })

/** A product with everything Google asks for, which tests take away from. */
const complete = (overrides: JsonLdNode = {}, offer: JsonLdNode = {}): JsonLdNode => ({
  "@type": "Product",
  name: "Practice foil blade",
  image: "https://cdn.example/foil.jpg",
  brand: { "@type": "Brand", name: "Leon Paul" },
  gtin13: "5012345678900",
  offers: {
    "@type": "Offer",
    price: "45.00",
    priceCurrency: "USD",
    availability: "https://schema.org/InStock",
    ...offer
  },
  ...overrides
})

const rules = (kind: Parameters<typeof pageFindings>[0], ...scripts: PageScript[]) =>
  pageFindings(kind, scripts).map(({ rule }) => rule)

describe("product pages", () => {
  it("does not borrow the featured product's image or report its missing prices against the current item", () => {
    const url = new URL("https://shop.example/fr/products/club-jacket?variant=12")
    const featured = complete({ url: "/products/featured", gtin13: "4006381333931", offers: [] })
    const current = complete({ url: "/collections/club/products/club-jacket/", image: undefined })
    const scripts = [scriptOf(theme, featured), scriptOf(theme, current)]
    expect(pageFindings("product", scripts, undefined, url)).toEqual([
      expect.objectContaining({ rule: "no-image", scripts: [1] })
    ])
    const other = new URL("https://shop.example/products/unknown")
    expect(pageFindings("product", scripts, undefined, other).map(({ rule }) => rule)).toContain("no-price")
  })

  it("keeps the main product's variant when it has its own URL, including split review data", () => {
    const page = new URL("https://shop.example/products/shirt")
    const variant = complete({ "@id": "#blue", url: "/products/blue" })
    const group = { "@type": "ProductGroup", name: "Shirt", url: page.href, hasVariant: [variant] }
    const rating = {
      "@type": "Product",
      "@id": "#blue",
      url: variant.url,
      name: "Blue",
      aggregateRating: { ratingValue: 7, ratingCount: 1 }
    }
    const findings = pageFindings("product", [scriptOf(theme, group), scriptOf(reviews, rating)], undefined, page)
    expect(findings.some((finding) => finding.rule === "invalid-rating")).toBe(true)
  })

  it("finds a missing variant offer even if a sibling has a price", () => {
    const group = { "@type": "ProductGroup", name: "Socks", hasVariant: [complete(), complete({ offers: [] })] }
    expect(rules("product", scriptOf(theme, group))).toContain("no-price")
  })
  it("recognizes GTINs attached to every offer and rejects nonnumeric prices", () => {
    const item = complete({ gtin13: undefined }, { gtin13: "5012345678900", price: "unknown" })
    expect(rules("product", scriptOf(theme, item))).toEqual(["no-price"])
  })
  it("only counts existing barcodes across matching variant links and SKUs", () => {
    const url = "https://shop.example/products/shirt?variant=12"
    const item = (link: string, sku: string) => complete({ gtin13: undefined }, { url: link, sku })
    const recorded = scriptOf(theme, complete({ sku: "blue" }, { url }))
    const missing = (link: string, sku: string) =>
      rules("product", scriptOf(theme, item(link, sku)), recorded).includes("no-barcode")
    expect(missing(url, "blue")).toBe(false)
    expect(missing(url, "red")).toBe(true)
    expect(missing(url, "")).toBe(true)
    expect(missing(url.replace("12", "13"), "blue")).toBe(true)
    expect(missing(url + "&variant=12", "blue")).toBe(true)
    expect(missing(url.replace("shirt", "pants"), "blue")).toBe(true)
    const unknown = url.split("?")[0] ?? ""
    expect(
      rules("product", scriptOf(theme, item(unknown, "blue"), complete({ sku: "blue" }, { url: unknown })))
    ).toContain("no-barcode")
  })
  it("finds nothing wrong with a complete product", () => {
    expect(rules("product", scriptOf(theme, complete()))).toEqual([])
  })

  it("finds a product page without product markup, unless a script that isn't JSON may hold it", () => {
    expect(rules("product", scriptOf(theme, { "@type": "BreadcrumbList", itemListElement: [] }))).toContain(
      "no-product-markup"
    )
    const broken: PageScript = {
      source: theme,
      body: "{",
      error: { problem: "unexpected-end", offset: 1, line: 1, column: 2 }
    }
    expect(rules("product", broken)).toEqual(["unreadable-script"])
  })

  it("finds a price of zero, with the price as written", () => {
    const [finding] = pageFindings("product", [scriptOf(theme, complete({}, { price: "0.00" }))])
    expect(finding).toEqual({
      rule: "price-zero",
      sources: [{ source: theme, value: "0.00", currency: "USD" }],
      scripts: [0]
    })
  })

  it("finds missing prices, currencies and stock status", () => {
    expect(rules("product", scriptOf(theme, complete({}, { price: undefined })))).toContain("no-price")
    expect(rules("product", scriptOf(theme, complete({ offers: [] })))).toContain("no-price")
    expect(rules("product", scriptOf(theme, complete({}, { priceCurrency: undefined })))).toEqual(["no-currency"])
    expect(rules("product", scriptOf(theme, complete({}, { availability: undefined })))).toEqual(["no-availability"])
  })

  it("reads a price from a price specification", () => {
    const offer = {
      price: undefined,
      priceCurrency: undefined,
      priceSpecification: { price: 12, priceCurrency: "USD" }
    }
    expect(rules("product", scriptOf(theme, complete({}, offer)))).toEqual([])
  })

  it("finds a missing name, image, brand and barcode", () => {
    const bare = complete({ name: undefined, image: undefined, brand: undefined, gtin13: undefined })
    expect(rules("product", scriptOf(theme, bare))).toEqual(["no-name", "no-image", "no-brand", "no-barcode"])
  })

  it("accepts companion image and brand fields without a second offer", () => {
    const fromTheme = complete({ image: undefined, brand: undefined })
    const fromApp = { "@type": "Product", name: "Practice foil blade", image: "https://cdn.example/a.jpg", brand: "LP" }
    expect(rules("product", scriptOf(theme, fromTheme), scriptOf(reviews, fromApp))).toEqual([])
  })

  it("points to each listing missing an image even when a complete listing uses the same URL and name", () => {
    const url = "https://example.com/products/blade"
    const incomplete = complete({ url, image: undefined })
    const scripts = [scriptOf(theme, incomplete), scriptOf(theme, complete({ url })), scriptOf(reviews, incomplete)]
    expect(pageFindings("product", scripts).filter(({ rule }) => rule === "listing-image-gap")).toEqual([
      { rule: "listing-image-gap", sources: [{ source: theme }, { source: reviews }], scripts: [0, 2] }
    ])
  })

  it("keeps one image for a shared ID but never joins separate listings without IDs", () => {
    const first = scriptOf(theme, complete({ "@id": "#item" }))
    const split = scriptOf(reviews, complete({ "@id": "#item", image: undefined }))
    expect(rules("product", first, split)).not.toContain("listing-image-gap")
    const group = {
      "@type": "ProductGroup",
      name: "Socks",
      hasVariant: [complete(), complete({ image: undefined }), complete({ image: undefined })]
    }
    expect(pageFindings("product", [scriptOf(theme, group)])).toContainEqual({
      rule: "listing-image-gap",
      sources: [{ source: theme }],
      scripts: [0]
    })
    expect(rules("product", scriptOf(theme, { ...group, image: "/socks.jpg" }))).not.toContain("listing-image-gap")
  })

  it("checks each variant of a product group, which takes the group's name, image and brand", () => {
    const group = {
      "@type": "ProductGroup",
      name: "Foil blade",
      image: "https://cdn.example/foil.jpg",
      brand: "Leon Paul",
      hasVariant: [
        complete({ name: undefined, image: undefined, brand: undefined }),
        complete({ name: undefined, image: undefined, brand: undefined, gtin13: undefined })
      ]
    }
    expect(rules("product", scriptOf(theme, group))).toEqual(["no-barcode"])
  })

  it("finds a rating without a count, with a count of zero, or off its scale", () => {
    const rated = (aggregateRating: JsonLdNode) => rules("product", scriptOf(theme, complete({ aggregateRating })))
    expect(rated({ ratingValue: 4.8, reviewCount: 31 })).toEqual([])
    expect(rated({ ratingValue: 4.8 })).toEqual(["invalid-rating"])
    expect(rated({ ratingValue: 4.8, reviewCount: 0 })).toEqual(["invalid-rating"])
    expect(rated({ ratingValue: 6, ratingCount: 3 })).toEqual(["invalid-rating"])
    expect(rated({ ratingValue: 8, ratingCount: 3, bestRating: 10 })).toEqual([])
    expect(rated({ ratingValue: "85.5%", reviewCount: "4" })).toEqual([])
    expect(rated({ ratingValue: "6 / 10", ratingCount: 17 })).toEqual([])
    expect(rated({ ratingValue: "6 / 10", bestRating: 5, ratingCount: 17 })).toEqual(["invalid-rating"])
    for (const ratingValue of ["1/0", "101%", "6/5", "0x4", "4e0", "4/5 stars"]) {
      expect(rated({ ratingValue, reviewCount: 3 })).toEqual(["invalid-rating"])
    }
    for (const reviewCount of ["", "1e2", "0x10", 1.5, -1, Number.MAX_SAFE_INTEGER + 1]) {
      expect(rated({ ratingValue: 4, ratingCount: 18, reviewCount })).toEqual(["invalid-rating"])
    }
  })

  it("finds two sources whose prices don't match, giving each one's", () => {
    const fromApp = { "@type": "Product", name: "Épée blade", offers: { price: 39, priceCurrency: "USD" } }
    const findings = pageFindings("product", [scriptOf(theme, complete()), scriptOf(reviews, fromApp)])
    expect(findings.find(({ rule }) => rule === "two-prices")).toEqual({
      rule: "two-prices",
      sources: [
        { source: theme, value: "45.00", currency: "USD" },
        { source: reviews, value: "39.00", currency: "USD" }
      ],
      scripts: [0, 1]
    })
  })

  it("lets a source match any of a product's variant prices", () => {
    const group = {
      "@type": "ProductGroup",
      name: "Foil blade",
      hasVariant: [complete({}, { price: "45.00" }), complete({}, { price: "50.00" })]
    }
    const fromApp = { "@type": "Product", name: "Foil blade", offers: { price: "50.0", priceCurrency: "USD" } }
    expect(rules("product", scriptOf(theme, group), scriptOf(reviews, fromApp))).not.toContain("two-prices")
  })

  it("finds a product's own return policy or shipping, but not a pointer to the store's", () => {
    const own = complete({}, { hasMerchantReturnPolicy: { merchantReturnDays: 14 } })
    expect(rules("product", scriptOf(theme, own))).toEqual(["product-return-policy"])
    const pointer = complete(
      {},
      { shippingDetails: { "@type": "OfferShippingDetails", hasShippingService: { "@id": "#shipping" } } }
    )
    expect(rules("product", scriptOf(theme, pointer))).toEqual([])
    const shipping = complete({}, { shippingDetails: { shippingRate: { value: 8, currency: "USD" } } })
    expect(rules("product", scriptOf(theme, shipping))).toEqual(["product-shipping"])
  })
})

describe("blog posts", () => {
  it("finds a post without an image, author or date", () => {
    expect(rules("article", scriptOf(theme, { "@type": "BlogPosting", headline: "New blades" }))).toEqual([
      "article-no-image",
      "article-no-author",
      "article-no-date"
    ])
    const post = { "@type": "Article", image: "a.jpg", author: { name: "Alex" }, datePublished: "2026-12-01" }
    expect(rules("article", scriptOf(theme, post))).toEqual([])
  })

  it("leaves a post without article markup alone", () => {
    expect(rules("article", scriptOf(theme, { "@type": "WebPage" }))).toEqual([])
  })
})

describe("the home page", () => {
  const store = {
    "@type": "OnlineStore",
    "@id": "https://shop.example/#organization",
    name: "Fencing Club",
    telephone: "+14255550100",
    email: "help@fencing.club"
  }

  it("finds another description of the store that gives a different phone number, email or name", () => {
    const theirs = {
      "@type": "Organization",
      name: "Fencing club",
      telephone: "(425) 555-0199",
      email: "Help@Fencing.Club"
    }
    const [finding, ...rest] = pageFindings("home", [scriptOf(theme, theirs), scriptOf(embed, store)])
    expect(rest).toEqual([])
    expect(finding).toEqual({
      rule: "store-two-phones",
      sources: [
        { source: theme, value: "(425) 555-0199" },
        { source: embed, value: "+14255550100" }
      ],
      scripts: [0, 1]
    })
  })

  it("treats a number with or without its country code as the same", () => {
    const theirs = { "@type": "Organization", name: "Fencing Club", telephone: "425-555-0100" }
    expect(rules("home", scriptOf(theme, theirs), scriptOf(embed, store))).toEqual(["store-described-twice"])
  })

  it("leaves alone a node that only points at the store, and any store description while the embed is off", () => {
    const pointer = { "@type": "Organization", "@id": "https://shop.example/#organization" }
    expect(rules("home", scriptOf(theme, pointer), scriptOf(embed, store))).toEqual([])
    expect(rules("home", scriptOf(theme, { "@type": "Organization", name: "Other" }))).toEqual([])
  })

  it("finds a local business without an address", () => {
    expect(rules("home", scriptOf(theme, { "@type": "SportingGoodsStore", name: "Fencing Club" }))).toEqual([
      "local-business-no-address"
    ])
  })
})

describe("breadcrumbs", () => {
  const step = (position: number, name?: string, item?: unknown) => ({ "@type": "ListItem", position, name, item })

  it("accepts a trail whose last step leaves out its link", () => {
    const trail = {
      "@type": "BreadcrumbList",
      itemListElement: [step(1, "Home", "https://shop.example/"), step(2, "Blades")]
    }
    expect(rules("collection", scriptOf(theme, trail))).toEqual([])
  })

  it("finds a trail with one step, or a step missing its position, name or link", () => {
    const trail = (...steps: unknown[]) =>
      rules("page", scriptOf(theme, { "@type": "BreadcrumbList", itemListElement: steps }))
    expect(trail(step(1, "Home", "/"))).toEqual(["invalid-breadcrumbs"])
    expect(trail(step(1, "Home"), step(2, "Blades"))).toEqual(["invalid-breadcrumbs"])
    expect(trail({ name: "Home", item: "/" }, step(2, "Blades"))).toEqual(["invalid-breadcrumbs"])
    expect(trail(step(1, undefined, { "@id": "/", name: "Home" }), step(2, "Blades"))).toEqual([])
  })
})

describe("grouping findings", () => {
  it("keys an issue by its sources, whatever their order", () => {
    expect(findingKey([{ source: theme }, { source: reviews }])).toBe("app:judge-me-reviews+theme")
    expect(findingKey([{ source: reviews }, { source: theme }, { source: theme }])).toBe("app:judge-me-reviews+theme")
  })

  it("gives a script that isn't JSON the features of the pages it's on", () => {
    expect(ruleFeatures("unreadable-script", ["product", "product"])).toEqual(["merchantListings", "productSnippets"])
    expect(ruleFeatures("unreadable-script", ["article", "home", "page"])).toEqual(["articles", "organization"])
    expect(ruleFeatures("no-barcode", [])).toEqual(["merchantListings"])
  })
})

it("compares two unknown scripts while respecting separate organization and product identifiers", () => {
  const other: ScriptSource = { kind: "unknown" }
  const ids = (id: string) => scriptOf(other, complete({ "@id": id }, { price: id === "a" ? "12" : "24" }))
  expect(pageFindings("product", [ids("a"), ids("b")]).map((f) => f.rule)).not.toContain("two-prices")
  expect(
    pageFindings("product", [ids("a"), scriptOf(other, complete({ "@id": "a" }, { price: "11" }))]).map((f) => f.rule)
  ).toContain("two-prices")
  const org = (id: string) => ({ "@type": "Organization", "@id": id, name: id })
  expect(pageFindings("home", [scriptOf(embed, org("ours")), scriptOf(other, org("someone"))])).toEqual([])
})

it("keeps member and former prices out of the public offer and pairs each price with its own currency", () => {
  const priceSpecification = [
    { price: 25, priceCurrency: "USD", validForMemberTier: { "@id": "#gold" } },
    { price: 90, priceCurrency: "USD", priceType: "https://schema.org/StrikethroughPrice" }
  ]
  const item = (specs: JsonLdNode[]) =>
    scriptOf(reviews, complete({}, { price: undefined, priceCurrency: undefined, priceSpecification: specs }))
  expect(rules("product", item(priceSpecification))).toContain("no-price")
  expect(rules("product", item([...priceSpecification, { price: 9 }]))).toContain("no-currency")
  expect(
    rules("product", scriptOf(theme, complete()), item([...priceSpecification, { price: 39, priceCurrency: "CAD" }]))
  ).not.toContain("two-prices")
  expect(
    rules(
      "product",
      scriptOf(theme, complete()),
      scriptOf(reviews, complete({}, { price: 20, validForMemberTier: { "@id": "#gold" } }))
    )
  ).not.toContain("two-prices")
})

it("checks the same variant even when another price agrees", () => {
  const item = (id: number, price: number) => complete({}, { url: "/products/blade?variant=" + id, price })
  expect(rules("product", scriptOf(theme, item(1, 10)), scriptOf(reviews, item(2, 20)))).not.toContain("two-prices")
  expect(
    rules("product", scriptOf(theme, item(1, 10), item(2, 20)), scriptOf(reviews, item(1, 10), item(2, 30)))
  ).toContain("two-prices")
})

it("recognizes scoped price specifications without comparing them against a public offer", () => {
  for (const restriction of [
    { validFrom: "2026-01-01", validThrough: "2030-01-01" },
    { eligibleQuantity: { minValue: 5 } },
    { eligibleRegion: "FR" }
  ]) {
    const item = complete(
      {},
      {
        price: undefined,
        priceCurrency: undefined,
        priceSpecification: { "@type": "UnitPriceSpecification", price: 35, priceCurrency: "USD", ...restriction }
      }
    )
    const result = rules("product", scriptOf(theme, item), scriptOf(reviews, complete()))
    expect(result).not.toContain("no-price")
    expect(result).not.toContain("two-prices")
  }
})
