import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { Liquid, type TagToken, type TopLevelToken } from "liquidjs"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { pageScripts, readMarkup } from "../shared/pageMarkup"
import type { StoreFacts } from "../shared/storeFacts"
import { publicIdentity } from "../shared/storeFactsSync"
import { shopifyParsing } from "./shopifyLiquid"

const source = readFileSync(
  resolve(import.meta.dirname, "../extensions/storefront/blocks/structured-data.liquid"),
  "utf8"
)
  .replace(/{% schema %}[\s\S]*{% endschema %}/, "")
  // Shopify wraps rendered app snippets even when the snippet returns no content.
  .replace(/({%- render '([^']+)' [^%]+%})/g, "<!-- BEGIN app snippet: $2 -->$1<!-- END app snippet -->")

const engine = new Liquid({
  timezoneOffset: "America/Los_Angeles",
  root: resolve(import.meta.dirname, "../extensions/storefront/snippets"),
  extname: ".liquid"
})
shopifyParsing(engine)
engine.registerTag("doc", {
  parse(_token: TagToken, remainTokens: TopLevelToken[]) {
    const stream = this.liquid.parser.parseStream(remainTokens)
    stream.on("tag:enddoc", () => stream.stop())
    stream.start()
  },
  render: () => ""
})
engine.registerFilter("structured_data", (item: unknown) => JSON.stringify(item))
engine.registerFilter("asset_url", (asset: string) => "/assets/" + asset)
engine.registerFilter("image_url", (image: { src: string }) => `//cdn.shopify.com/${image.src}`)

const facts: StoreFacts = {
  version: 1,
  publication: {
    identity: {
      name: 'The "Fencing" Store',
      url: "https://shop.example",
      currency: "USD",
      timeZone: "America/Los_Angeles",
      email: "help@shop.example",
      phone: "+14255550100",
      address: ["1 Main St", "", "Woodinville", "WA", "98072", "US"]
    },
    checkedOn: "2026-12-12"
  },
  returns: {
    window: "days",
    days: 30,
    countries: ["US", "CA"],
    methods: ["mail", "inStore"],
    fee: "flat",
    flatFee: { amount: "7.50", currencyCode: "USD" },
    defectsFree: true,
    restockingPercent: 10,
    label: "print",
    conditions: ["new"],
    refunds: ["full", "exchange"]
  },
  shipping: {
    cutoff: "13:00",
    days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    fulfillmentDays: 2,
    zones: [
      {
        id: "zone-1",
        name: "Domestic",
        countries: ["US"],
        rates: [
          { amount: "8.0", currencyCode: "USD" },
          { amount: "0.0", currencyCode: "USD", minOrder: { amount: "75.0", currencyCode: "USD" } }
        ],
        checkoutRates: false,
        transit: { min: 2, max: 5 }
      },
      { id: "zone-2", name: "Canada", countries: ["CA"], rates: [], checkoutRates: true }
    ]
  },
  closures: [
    { name: "Inventory", startsOn: "2026-11-02", endsOn: "2026-11-03" },
    { name: "Winter break", startsOn: "2026-12-24", endsOn: "2027-01-02" }
  ],
  supportHours: [{ day: "Monday", opens: "09:00", closes: "17:00" }],
  contacts: [{ type: "sales", name: "Club orders", email: "clubs@example.com" }],
  hours: [{ day: "Saturday", opens: "10:00", closes: "16:00" }],
  location: { latitude: 47.75, longitude: -122.16 }
}

type Shop = Record<string, unknown>

const shop = (storeFacts: unknown, changes: Shop = {}, vacation: unknown = null): Shop => ({
  name: 'The "Fencing" Store',
  url: "https://shop.example",
  email: "help@shop.example",
  phone: "(425) 555-0100",
  description: "",
  address: { country_code: "US", street: "1 Main St", city: "Woodinville", province_code: "WA", zip: "98072" },
  brand: {
    logo: { src: "logo.png" },
    short_description: "Fencing gear for clubs",
    metafields: { social_links: { instagram: { value: "https://instagram.com/shop" } } }
  },
  refund_policy: { url: "/policies/refund-policy" },
  metafields: { $app: { store_facts: { value: storeFacts }, vacation: { value: vacation } } },
  ...changes
})

/** The store node the embed writes for a shop. */
function storeNode(liquidShop: Shop) {
  const html = engine.parseAndRenderSync(source, { shop: liquidShop })
  const json = html.match(
    /<script type="application\/ld\+json" id="store-schema-publisher" data-store-schema="store-facts-v1">([\s\S]*?)<\/script>/
  )?.[1]
  return JSON.parse(json ?? "{}")
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-12T20:00:00Z"), toFake: ["Date"] })
})

describe("native offer references", () => {
  const url = "https://shop.example/fr/products/maillot"
  const settings = { structured_data_enabled: true, merchant_kit_offer_links: true }
  const product = {
    id: 7,
    variants: [{ id: 4 }, { id: 6, requires_shipping: false }, { id: 7, requires_selling_plan: true }]
  }
  const render = (overrides: Shop = {}) =>
    engine.parseAndRenderSync(
      source,
      {},
      {
        globals: {
          shop: shop(facts),
          request: { page_type: "product" },
          canonical_url: url,
          cart: { currency: { iso_code: "USD" } },
          settings,
          product,
          ...overrides
        }
      }
    )
  const links = (html: string) => pageScripts(html).find((script) => script.nodes?.some((node) => node.seller))

  it("uses the approved policy IDs in the initial response, including on localized paths", () => {
    const html = render()
    expect(html).not.toContain('"inspectOffers":true')
    expect(links(html)?.supplement).toBeUndefined()
    expect(links(html)).toMatchObject({
      source: { kind: "embed" },
      nodes: [
        {
          "@id": url + "?variant=4#offer",
          seller: { "@id": "https://shop.example/#organization" },
          hasMerchantReturnPolicy: { "@id": "https://shop.example/#return-policy" },
          shippingDetails: { hasShippingService: { "@id": "https://shop.example/#shipping" } }
        },
        { "@id": url + "?variant=6#offer", hasMerchantReturnPolicy: { "@id": "https://shop.example/#return-policy" } }
      ]
    })
    expect(links(html)?.nodes?.[1]).not.toHaveProperty("shippingDetails")
  })

  it.each([
    { settings: { ...settings, structured_data_enabled: false } },
    { settings: { ...settings, merchant_kit_offer_links: false } },
    { shop: shop({ ...facts, publication: undefined }) },
    { customer: { "b2b?": true } },
    { product: { ...product, requires_selling_plan: true } },
    { product: { ...product, variants: [] } },
    { request: { page_type: "page" } }
  ])("honors disabled or ineligible sources %# without a browser override", (changes) => {
    const html = render(changes)
    expect(links(html)).toBeUndefined()
    expect(html).not.toContain('"inspectOffers":true')
  })

  it("leaves unknown offer IDs to the browser", () => {
    const html = render({ settings: {} })
    expect(links(html)).toBeUndefined()
    expect(html).toContain('"inspectOffers":true')
  })

  it.each([51, 68, 100, 201, 250])("links every verified native offer in bounded Liquid loops (%i)", (count) => {
    const variants = Array.from({ length: count }, (_, index) => ({ id: index + 1, requires_shipping: index !== 50 }))
    const large = { ...product, title: "Large shirt", variants, variants_count: count }
    const records = links(render({ product: large }))?.nodes ?? []
    expect(records.map((item) => item["@id"])).toEqual(variants.map(({ id }) => url + "?variant=" + id + "#offer"))
    expect(records[50]).not.toHaveProperty("shippingDetails")
    const other = render({ product: large, settings: {} })
    const data = JSON.parse(other.match(/id="store-schema-candidates">([\s\S]*?)<\/script>/)?.[1] ?? "null")
    expect(data.variantCount).toBe(count)
    expect(data.variants.map((item: { id: string }) => item.id)).toEqual(variants.map(({ id }) => String(id)))
    expect(data.variants[50]).toEqual({ id: "51", digital: true })
    expect(links(other)).toBeUndefined()
    expect(other).not.toContain('"hasVariant"')
  })

  it.each([50, 250])("withholds truncated Liquid collections (%i)", (count) => {
    const variants = Array.from({ length: count }, (_, index) => ({ id: index + 1 }))
    const truncated = { ...product, variants, variants_count: count + 1 }
    expect(links(render({ product: truncated }))).toBeUndefined()
    expect(render({ product: truncated, settings: {} })).not.toContain('"inspectOffers":true')
  })

  it("does not serialize a second set of offers for a compatible theme", () => {
    const variants = Array.from({ length: 68 }, (_, index) => ({ id: index + 1, price: 4000 }))
    const html = render({ product: { ...product, title: "Other catalog", variants } })
    expect(links(html)?.nodes).toHaveLength(variants.length)
    expect(html).not.toContain('"price":4000')
    expect(html).toContain('"variants":[]')
    expect(html).toContain('"name":"Other catalog"')
  })

  it.each([
    { ...facts, publication: { ...facts.publication, checkedOn: "2021-01-01" } },
    {
      ...facts,
      shipping: {
        zones: [
          {
            countries: ["US"],
            rates: [{ amount: "8", currencyCode: "USD", minOrder: { amount: "10", currencyCode: "USD" } }]
          }
        ]
      }
    },
    { ...facts, shipping: { zones: [] } }
  ])("keeps stale or ineligible shipping out of definitions and links %#", (saved) => {
    const html = render({ shop: shop(saved) })
    expect(html).not.toContain("#shipping")
    expect(links(html)?.nodes?.[0]).toHaveProperty("hasMerchantReturnPolicy")
  })

  it("keeps valid return links when Shopify wraps an empty shipping result in comments", () => {
    const zones = [{ id: "domestic", countries: ["US"], withheld: true, rates: [] }]
    const html = render({ shop: shop({ ...facts, shipping: { ...facts.shipping, zones } }) })
    const scripts = pageScripts(html)
    expect(scripts.every((script) => !script.error)).toBe(true)
    const store = scripts.find((script) => script.source.kind === "embed")?.nodes?.[0]
    expect(store).toHaveProperty("hasMerchantReturnPolicy.merchantReturnDays", 30)
    expect(store).not.toHaveProperty("hasShippingService")
    expect(links(html)?.nodes?.[0]).toHaveProperty("hasMerchantReturnPolicy")
    expect(html).not.toContain("#shipping")
  })

  it("withholds shipping for location-specific reward rates and destinations without a country", () => {
    const withRewards = shop(facts, {
      metafields: {
        $app: { store_facts: { value: facts }, "storefront-rewards": { value: { shippingModel: { version: 1 } } } }
      }
    })
    const noCountries = shop({
      ...facts,
      shipping: { zones: [{ countries: [], rates: [{ amount: "8", currencyCode: "USD" }] }] }
    })
    for (const store of [withRewards, noCountries]) {
      const html = render({ shop: store })
      expect(html).not.toContain("#shipping")
      expect(links(html)?.nodes?.[0]).toHaveProperty("hasMerchantReturnPolicy")
    }
  })

  it("inlines only a confirmed physical variant's flat profile price in the current destination", () => {
    const productRates = {
      byVariant: { "4": "11", "6": "11" },
      profiles: { "11": { name: "Heavy", countries: { US: { amount: "12", currencyCode: "USD" } } } }
    }
    const store = shop({ ...facts, shipping: { zones: [], productRates } })
    const show = (country = "US", currency = "USD") =>
      render({
        shop: store,
        localization: { country: { iso_code: country } },
        cart: { currency: { iso_code: currency } },
        product: {
          variants: [
            { id: 4, requires_shipping: true },
            { id: 5, requires_shipping: true },
            { id: 6, requires_shipping: false }
          ]
        }
      })
    const html = show()
    expect(html).not.toContain("hasShippingService")
    expect(links(html)?.nodes?.[0]?.shippingDetails).toMatchObject({
      shippingRate: { value: 12, currency: "USD" },
      shippingDestination: { addressCountry: "US" }
    })
    for (const node of links(html)?.nodes?.slice(1) ?? []) {
      expect(node).not.toHaveProperty("shippingDetails")
    }
    expect(show("CA")).not.toContain("shippingDetails")
    expect(show("US", "EUR")).not.toContain("shippingDetails")
  })

  it("links price and weight bands only for the current market, destination and currency", () => {
    const approved = {
      ...facts,
      shipping: {
        zones: [
          {
            id: "m",
            name: "Region",
            marketId: "123",
            verified: true,
            countries: ["FR", "BE"],
            checkoutRates: false,
            rates: [
              { amount: "0", currencyCode: "EUR", minOrder: { amount: "50", currencyCode: "EUR" } },
              {
                amount: "6",
                currencyCode: "EUR",
                weight: { unitCode: "KGM", minValue: 0, maxValue: 2.5 },
                maxOrder: { amount: "49.99", currencyCode: "EUR" },
                transit: { min: 1, max: 2 }
              }
            ]
          }
        ]
      }
    }
    const local = (id = 123, country = "FR", currency = "EUR") =>
      render({
        shop: shop(approved),
        localization: { market: { id }, country: { iso_code: country } },
        cart: { currency: { iso_code: currency } }
      })
    const html = local()
    expect(links(html)?.nodes?.[0]).toHaveProperty("shippingDetails")
    expect(links(html)?.nodes?.[1]).not.toHaveProperty("shippingDetails")
    const store = pageScripts(html).find((s) => s.source.kind === "embed")?.nodes?.[0]
    expect(store?.hasShippingService).toMatchObject({
      shippingConditions: [
        {
          shippingDestination: [{ addressCountry: "FR" }],
          shippingRate: { value: 0, currency: "EUR" },
          orderValue: { minValue: 50, currency: "EUR" }
        },
        {
          weight: { minValue: 0, maxValue: 2.5, unitCode: "KGM" },
          orderValue: { maxValue: 49.99 },
          transitTime: { duration: { minValue: 1, maxValue: 2 } }
        }
      ]
    })
    for (const other of [local(124), local(123, "CA"), local(123, "FR", "USD")]) {
      expect(other).not.toContain("#shipping")
    }
  })

  it("never expands a regional profile to the whole country", () => {
    const html = render({
      shop: shop({
        ...facts,
        shipping: {
          zones: [
            {
              verified: true,
              countries: ["AU"],
              regions: ["AU-NSW", "AU-VIC"],
              rates: [{ amount: "8", currencyCode: "USD" }]
            }
          ]
        }
      })
    })
    expect(pageScripts(html).find((s) => s.source.kind === "embed")?.nodes?.[0]?.hasShippingService).toMatchObject({
      shippingConditions: [{ shippingDestination: [{ addressCountry: "AU", addressRegion: ["NSW", "VIC"] }] }]
    })
  })

  it("omits shipping for a different presentment currency", () => {
    const link = links(render({ cart: { currency: { iso_code: "EUR" } } }))?.nodes?.[0]
    expect(link).toHaveProperty("hasMerchantReturnPolicy")
    expect(link).not.toHaveProperty("shippingDetails")
  })
})

it("keeps Shopify candidates inert and script-safe with separate product rating sources", () => {
  const globals = {
    shop: shop(facts),
    canonical_url: "https://shop.example/products/shirt",
    request: { page_type: "product" },
    cart: { currency: { iso_code: "USD" } },
    product: {
      id: 3,
      title: "Shirt",
      name: "</script>",
      variants: [
        {
          id: 44,
          quantity_rule: { min: 3, max: 8, increment: 1 },
          metafields: { structured_data: { condition: { value: "Used" } } }
        },
        { id: 45 }
      ],
      metafields: {
        structured_data: { condition: { value: "New" }, lifecycle_status: { value: "Preorder" } },
        reviews: { rating: { value: { rating: 4.5, scale_min: 1, scale_max: 5 } }, rating_count: { value: 17 } },
        loox: { avg_rating: "4.5", num_reviews: { value: 17 } },
        ryviu: { product_reviews_info: { value: "17;4.50;ignored-private-suffix" } },
        air_reviews_product: { review_avg: "4.5", review_count: { value: 17 } },
        reviewscouk: { rating: { value: "4.50" }, total: 17, static_product_widget: "private-widget-content" },
        "app--1576377--reviews": {
          average_rating: { value: { rating: 4.5, scale_min: 1, scale_max: 5 } },
          review_count: { value: 17 }
        },
        "app--2519111--reviews": { review_average_rating: { value: 4.5 }, review_count: { value: 17 } }
      }
    }
  }
  const html = engine.parseAndRenderSync(source, {}, { globals })
  expect(html).toContain("/assets/structured-data.js")
  expect(html.split('"ratings":[').at(-1)).not.toContain("ignored-private-suffix")
  expect(html.split('"ratings":[').at(-1)).not.toContain("private-widget-content")
  const candidate = (metafields: object) => {
    const content = engine.parseAndRenderSync(
      source,
      {},
      {
        globals: { ...globals, product: { ...globals.product, metafields } }
      }
    )
    return JSON.parse(content.match(/id="store-schema-candidates">([\s\S]*?)<\/script>/)?.[1] ?? "null")
  }
  const standalone = (metafields: object) => candidate(metafields).ratings
  expect(candidate({})).not.toHaveProperty("reviewsIo")
  expect(candidate({ reviewscouk: { rating: 4.5, total: { value: "17" } } }).reviewsIo).toEqual([4.5, "17", 1, 5])
  expect(candidate({ reviewscouk: { total: 17 } }).reviewsIo).toEqual([null, 17, 1, 5])
  expect(candidate({ reviewscouk: { rating: 4.5 } }).reviewsIo).toEqual([4.5, null, 1, 5])
  expect(standalone({ ryviu: { product_reviews_info: "17;4.5;extra" } })).toContainEqual(["4.5", "17", 1, 5])
  expect(standalone({ ryviu: { product_reviews_info: "17" } })).toContainEqual([null, "17", 1, 5])
  expect(candidate({})).not.toHaveProperty("airReviews")
  expect(candidate({ air_reviews_product: { review_avg: { value: 4.5 }, review_count: "17" } }).airReviews).toEqual([
    4.5,
    "17",
    1,
    5
  ])
  expect(candidate({ air_reviews_product: { review_count: 17 } }).airReviews).toEqual([null, 17, 1, 5])
  expect(standalone({ reviews: globals.product.metafields.reviews })).toHaveLength(5)
  for (const context of [
    { customer: { "b2b?": true } },
    { product: { ...globals.product, requires_selling_plan: true } },
    { product: { ...globals.product, variants: [{ id: 44 }, { id: 45, requires_selling_plan: true }] } },
    { product: { ...globals.product, variants_count: 251, variants: Array.from({ length: 250 }, (_, id) => ({ id })) } }
  ]) {
    const restricted = engine.parseAndRenderSync(source, {}, { globals: { ...globals, ...context } })
    expect(
      JSON.parse(restricted.match(/id="store-schema-candidates">([\s\S]*?)<\/script>/)?.[1] ?? "null")
    ).toMatchObject({ variants: [] })
  }
  const oversized = { ...globals.product, name: "a".repeat(65536) }
  expect(engine.parseAndRenderSync(source, {}, { globals: { ...globals, product: oversized } })).not.toContain(
    "store-schema-candidates"
  )
  const stale = { ...facts, publication: { ...facts.publication, checkedOn: "2026-12-01" } }
  const expired = engine.parseAndRenderSync(source, {}, { globals: { ...globals, shop: shop(stale) } })
  expect(expired).toContain('"productOnly":true')
  expect(expired).not.toContain('"inspectOffers":true')
  expect(JSON.parse(html.match(/id="store-schema-candidates">([\s\S]*?)<\/script>/)?.[1] ?? "null")).toMatchObject({
    node: { name: "</script>" },
    reviewsIo: ["4.50", 17, 1, 5],
    airReviews: ["4.5", 17, 1, 5],
    variants: [
      { id: "44", min: 3, max: 8, condition: "used", status: "preorder" },
      { id: "45", min: 1, max: null, condition: "new", increment: 1, breaks: 0 }
    ],
    ratings: [
      [4.5, 17, 1, 5],
      ["4.5", 17, 1, 5],
      [null, null, 1, 5],
      [4.5, 17, 1, 5],
      [4.5, 17, 1, 5],
      ["4.50", "17", 1, 5]
    ]
  })
})

it.each([
  ["index", "WebSite"],
  ["page", "WebPage"],
  ["blog", "Blog"],
  ["collection", "CollectionPage"],
  ["article", "Article"]
])("renders a %s candidate from current Shopify globals", (kind, type) => {
  const globals = {
    shop: shop(facts),
    request: { page_type: kind },
    canonical_url: "https://shop.example/",
    [kind]: { title: "Guide", "@type": type }
  }
  const html = engine.parseAndRenderSync(source, {}, { globals })
  expect(JSON.parse(html.match(/id="store-schema-candidates">([\s\S]*?)<\/script>/)?.[1] ?? "null")).toMatchObject({
    node: { "@type": type }
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("the structured data embed", () => {
  it("publishes nothing until the merchant confirms the current identity", () => {
    expect(storeNode(shop(undefined))).toEqual({})
    expect(storeNode(shop({ ...facts, publication: undefined }))).toEqual({})
    expect(storeNode(shop(facts, { url: "https://alternate.example" }))).toEqual({})
    expect(storeNode(shop(facts, { name: "Renamed" }))).toEqual({})
    expect(storeNode(shop(facts))).toMatchObject({
      "@id": "https://shop.example/#organization",
      name: 'The "Fencing" Store',
      telephone: "+14255550100",
      sameAs: ["https://instagram.com/shop"]
    })
  })

  it("withholds a stale shipping service and keeps dispatch vacations out of visiting hours", () => {
    expect(
      storeNode(shop({ ...facts, publication: { ...facts.publication, checkedOn: "2026-12-09" } })).hasShippingService
    ).toBeUndefined()
    const vacation = { version: 1, startsOn: "2026-12-25", endsOn: "2026-12-30" }
    expect(storeNode(shop(facts, {}, vacation)).openingHoursSpecification).toEqual(
      storeNode(shop(facts)).openingHoursSpecification
    )
  })

  it("writes the return policy in Google's terms", () => {
    expect(storeNode(shop(facts)).hasMerchantReturnPolicy).toEqual({
      "@type": "MerchantReturnPolicy",
      "@id": "https://shop.example/#return-policy",
      applicableCountry: ["US", "CA"],
      returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
      merchantReturnDays: 30,
      returnMethod: ["https://schema.org/ReturnByMail", "https://schema.org/ReturnInStore"],
      returnFees: "https://schema.org/ReturnShippingFees",
      returnShippingFeesAmount: { "@type": "MonetaryAmount", value: 7.5, currency: "USD" },
      itemDefectReturnFees: "https://schema.org/FreeReturn",
      restockingFee: 10,
      returnLabelSource: "https://schema.org/ReturnLabelDownloadAndPrint",
      itemCondition: ["https://schema.org/NewCondition"],
      refundType: ["https://schema.org/FullRefund", "https://schema.org/ExchangeRefund"],
      merchantReturnLink: "https://shop.example/policies/refund-policy"
    })
  })

  it("says only that returns aren't accepted when they aren't", () => {
    const noReturns = {
      ...facts,
      returns: { window: "none", countries: ["US"], methods: [], fee: "customer", refunds: [] }
    }
    expect(storeNode(shop(noReturns)).hasMerchantReturnPolicy).toEqual({
      "@type": "MerchantReturnPolicy",
      "@id": "https://shop.example/#return-policy",
      applicableCountry: ["US"],
      returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
      merchantReturnLink: "https://shop.example/policies/refund-policy"
    })
  })

  it("publishes unconditional rates with handling and transit, excluding unsupported offers", () => {
    const { hasShippingService } = storeNode(shop(facts))
    const us = [{ "@type": "DefinedRegion", addressCountry: "US" }]
    const transitTime = {
      "@type": "ServicePeriod",
      duration: { "@type": "QuantitativeValue", minValue: 2, maxValue: 5, unitCode: "DAY" }
    }
    expect(hasShippingService).toEqual({
      "@type": "ShippingService",
      "@id": "https://shop.example/#shipping",
      handlingTime: {
        "@type": "ServicePeriod",
        businessDays: { "@type": "OpeningHoursSpecification", dayOfWeek: facts.shipping?.days },
        cutoffTime: "13:00:00-08:00",
        duration: { "@type": "QuantitativeValue", value: 2, unitCode: "DAY" }
      },
      shippingConditions: [
        {
          "@type": "ShippingConditions",
          shippingDestination: us,
          shippingRate: { "@type": "MonetaryAmount", value: 8, currency: "USD" },
          transitTime
        }
      ]
    })
  })

  it("lists the address, hours and coming closures when customers can visit", () => {
    const store = storeNode(shop(facts))
    expect(store["@type"]).toEqual(["OnlineStore", "Store"])
    expect(store.image).toBe("https://cdn.shopify.com/logo.png")
    expect(store.address).toEqual({
      "@type": "PostalAddress",
      streetAddress: "1 Main St",
      addressLocality: "Woodinville",
      addressRegion: "WA",
      postalCode: "98072",
      addressCountry: "US"
    })
    expect(store.geo).toEqual({ "@type": "GeoCoordinates", latitude: 47.75, longitude: -122.16 })
    expect(store.openingHoursSpecification).toEqual([
      { "@type": "OpeningHoursSpecification", dayOfWeek: "Saturday", opens: "10:00", closes: "16:00" },
      {
        "@type": "OpeningHoursSpecification",
        opens: "00:00",
        closes: "00:00",
        validFrom: "2026-12-24",
        validThrough: "2027-01-02"
      }
    ])
  })

  it("keeps the address private when there's nowhere to visit", () => {
    const store = storeNode(shop({ ...facts, hours: [] }))
    expect(store["@type"]).toBe("OnlineStore")
    expect(store.image).toBe("https://cdn.shopify.com/logo.png")
    expect(store.address).toBeUndefined()
    expect(store.openingHoursSpecification).toBeUndefined()
  })

  it("lists support hours and other contacts", () => {
    expect(storeNode(shop(facts)).contactPoint).toEqual([
      {
        "@type": "ContactPoint",
        contactType: "customer service",
        email: "help@shop.example",
        telephone: "+14255550100",
        hoursAvailable: [{ "@type": "OpeningHoursSpecification", dayOfWeek: "Monday", opens: "09:00", closes: "17:00" }]
      },
      { "@type": "ContactPoint", contactType: "sales", name: "Club orders", email: "clubs@example.com" }
    ])
  })

  it.each([
    ["an international number", "+44 20 7946 0958", "GB", "+442079460958"],
    ["a US number with its country code", "1-425-555-0100", "US", "+14255550100"],
    ["a local number outside North America", "020 7946 0958", "GB", undefined],
    ["text", "Call us", "US", undefined]
  ])("writes %s only in international form", (_, phone, country, expected) => {
    const identity = publicIdentity(
      {
        name: "Shop",
        url: "https://shop.example",
        email: "",
        timeZone: "UTC",
        currencyCode: "USD",
        address: { phone, countryCode: country, lines: [] }
      },
      false
    )
    expect(identity.phone || undefined).toBe(expected)
  })

  it("counts the handling time to the day orders ship after a vacation", () => {
    const vacation = { version: 1, startsOn: "2026-12-10", endsOn: "2026-12-15", shipsOn: "2026-12-16" }
    expect(storeNode(shop(facts, {}, vacation)).hasShippingService.handlingTime.duration.value).toBe(3)
  })

  it("adds the shipping days a closure takes to the usual handling time", () => {
    const closures = [{ name: "Stocktake", startsOn: "2026-12-11", endsOn: "2026-12-15" }]
    expect(storeNode(shop({ ...facts, closures })).hasShippingService.handlingTime.duration.value).toBe(4)
  })

  it("ignores facts of a version it doesn't know", () => {
    const store = storeNode(shop({ ...facts, version: 2 }))
    expect(store.hasMerchantReturnPolicy).toBeUndefined()
    expect(store.hasShippingService).toBeUndefined()
  })
})

it("allows catalog gaps without publishing an unapproved store or linking its policies", () => {
  const globals = {
    canonical_url: "https://shop.example/products/shirt",
    request: { page_type: "product" },
    template: { name: "product" },
    localization: { country: { iso_code: "US" } },
    product: { id: 3, "@type": "Product", name: "Shirt", variants: [{ id: 44 }] }
  }
  for (const store of [shop(undefined), shop({ ...facts, publication: undefined }), shop(facts, { name: "Renamed" })]) {
    const html = engine.parseAndRenderSync(
      source,
      {},
      {
        globals: { ...globals, shop: store, request: { ...globals.request, locale: { iso_code: "en" } } }
      }
    )
    expect(readMarkup(html).productMarkup).toBe(true)
    expect(readMarkup(html + html).productMarkup).toBe(false)
    expect(readMarkup(html.replace('data-product-markup="v1"', "")).productMarkup).toBe(false)
    expect(html).not.toContain("application/ld+json")
    expect(html).not.toContain("help@shop.example")
    expect(html).not.toContain('"inspectOffers"')
    expect(html).toContain('"productOnly":true')
    expect(html).toContain("/assets/structured-data.js")
    const home = engine.parseAndRenderSync(
      source,
      {},
      {
        globals: { ...globals, shop: store, request: { page_type: "index" } }
      }
    )
    expect(home).not.toContain("store-schema-candidates")
  }
})

it("keeps the detection marker without reading brand assets for unpublished facts", () => {
  const draft = shop({ ...facts, publication: undefined })
  Object.defineProperty(draft, "brand", {
    get() {
      throw new Error("Unexpected brand lookup")
    }
  })
  const html = engine.parseAndRenderSync(source, { shop: draft })
  expect(html).toContain('name="store-schema-facts"')
  expect(html).not.toContain("application/ld+json")
})
