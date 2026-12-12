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

  it("counts an image or brand any source gives", () => {
    const fromTheme = complete({ image: undefined, brand: undefined })
    const fromApp = { "@type": "Product", name: "Practice foil blade", image: "https://cdn.example/a.jpg", brand: "LP" }
    expect(rules("product", scriptOf(theme, fromTheme), scriptOf(reviews, fromApp))).toEqual([])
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
