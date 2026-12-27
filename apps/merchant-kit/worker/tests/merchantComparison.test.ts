import { expect, it } from "vitest"
import { readMarkup } from "../../shared/pageMarkup"
import { listing, readMarket } from "../src/merchantApi"
import { compareListing } from "../src/merchantComparison"

const scope = "https://shop.example/"
const market = { country: "US", label: "US", language: "en", destination: "FREE_LISTINGS" } as const
const attrs = {
  price: { amountMicros: "24990000", currencyCode: "USD" },
  availability: "IN_STOCK",
  gtins: ["012345678905"],
  link: scope + "products/shirt?variant=42"
}
const product = {
  feedLabel: "US",
  contentLanguage: "en",
  offerId: "arbitrary",
  productAttributes: attrs,
  productStatus: {
    destinationStatuses: [
      { reportingContext: "FREE_LISTINGS", approvedCountries: ["US"], disapprovedCountries: ["CA"] }
    ]
  }
}
const variant = {
  id: "gid://shopify/ProductVariant/42",
  title: "Large",
  sku: "SKU",
  barcodes: { nodes: [{ value: "012345678905", type: "UPC" }], pageInfo: { hasNextPage: false } },
  availableForSale: true,
  product: { id: "gid://shopify/Product/54", title: "Shirt", handle: "shirt", featuredMedia: null },
  contextualPricing: { price: { amount: "24.99", currencyCode: "USD" } }
}
const offer = {
  variant: "42",
  price: "24.990",
  availability: "InStock",
  currency: "USD",
  condition: "",
  gtin: "012345678905"
}
const feed = { country: "US", locale: "en-US", url: scope + "products/shirt", offers: [offer] }
const row = listing(product, scope, market)
it("identifies market-qualified Shopify URLs without persisting the tracking query", () => {
  const parse = (link: string) => listing({ ...product, productAttributes: { ...attrs, link } }, scope, market)
  const tracked =
    attrs.link +
    "&currency=USD&country=US&utm_source=google&utm_medium=product_sync&utm_content=sag_organic&utm_campaign=sag"
  expect(parse(tracked)).toEqual(row)
  for (const suffix of [
    "&country=US",
    "&variant=43",
    "&selling_plan=9",
    "&discount=VIP",
    "&%76ariant=42",
    "#override"
  ]) {
    expect(parse(tracked + suffix)?.variant).toBeUndefined()
  }
  for (const invalid of [
    tracked.replace("US&", "CA&"),
    tracked.replace("USD", "CAD"),
    tracked.replace("shirt", "%2Fshirt")
  ]) {
    expect(parse(invalid)?.path).toBeUndefined()
  }
  const escaped = parse(tracked.replace("shirt", "shirt%c2%ae"))
  if (!escaped) {
    throw new Error("Expected listing")
  }
  const selected = { ...variant, product: { ...variant.product, handle: "shirt®" } }
  expect(compareListing(escaped, market, selected, { ...feed, url: feed.url + "%c2%ae" }, 0).reason).toBeUndefined()
})

it("selects the sale only in its effective window and withholds invalid terms", () => {
  const salePrice = { amountMicros: "16990000", currencyCode: "USD" }
  const during = { startTime: "2026-01-01T00:00:00Z", endTime: "2026-01-02T00:00:00Z" }
  const read = (extra: object, now = 0) =>
    listing({ ...product, productAttributes: { ...attrs, salePrice, ...extra } }, scope, market, now)
  expect(read({})?.google.price).toBe("16.99")
  const terms = { salePriceEffectiveDate: during }
  expect(read(terms, Date.parse(during.startTime) - 1)?.google.price).toBe("24.99")
  expect(read(terms, Date.parse(during.startTime))?.google.price).toBe("16.99")
  expect(read(terms, Date.parse(during.endTime))?.google.price).toBe("24.99")
  for (const extra of [
    { salePrice: { ...salePrice, currencyCode: "CAD" } },
    { salePriceEffectiveDate: { endTime: "yesterday" } },
    { loyaltyPrograms: [{}] },
    { salePrice: attrs.price }
  ]) {
    expect(read(extra)?.conditional).toBe(true)
  }
})

it("keeps orderability separate from stock and compares only genuine GTINs and known conditions", () => {
  if (!row) {
    throw new Error("Expected listing")
  }
  const preorder = { ...row, google: { ...row.google, availability: "PreOrder" } }
  const html = {
    ...feed,
    offers: [{ ...offer, gtin: "00" + offer.gtin, availability: "PreOrder", condition: "NewCondition" }]
  }
  const result = compareListing(preorder, market, variant, html, 0)
  expect(result.differences).toEqual([])
  expect(result.shopify.availability).toBeUndefined()
  expect(compareListing(row, market, variant, html, 0).differences).toEqual(["availability"])
  expect(compareListing({ ...row, uncertainGtin: true }, market, variant, feed, 0).reason).toBe("unknown")
})
it("compares only one distinct complete Shopify GTIN and uses the media preview when available", () => {
  if (!row) {
    throw new Error("Expected listing")
  }
  const compare = (nodes: { value: string; type: string | null }[], hasNextPage = false) =>
    compareListing(
      row,
      market,
      {
        ...variant,
        barcodes: { nodes, pageInfo: { hasNextPage } },
        product: { ...variant.product, featuredMedia: { preview: { image: { url: scope + "shirt.png" } } } }
      },
      feed,
      0
    )
  const upc = variant.barcodes.nodes
  const equivalent = { type: null, value: "00" + offer.gtin }
  const other = { type: "EAN", value: "4006381333931" }
  expect(compare([...upc, equivalent, { type: "ASIN", value: other.value }])).toMatchObject({
    differences: [],
    image: scope + "shirt.png",
    shopify: { gtin: offer.gtin }
  })
  expect(compare([equivalent]).differences).toEqual([])
  expect(compare([other]).differences).toEqual(["gtin"])
  expect(compare([{ value: "shop-internal-label", type: null }]).shopify.gtin).toBeUndefined()
  expect(compare([...upc, other])).toMatchObject({ reason: "unknown", differences: [] })
  expect(compare(upc, true).reason).toBe("unknown")
})

it("uses the shop's active bootstrap for comparisons without treating it as an embed", () => {
  const shop = "merchant.myshopify.com"
  const script = `<script>var Shopify = Shopify || {};
Shopify.shop = "${shop}";
Shopify.locale = "fr-CA";
Shopify.currency = {"active":"CAD","rate":"1.0"};
Shopify.country = "CA";
Shopify.theme = {"id":42,"name":"Example","role":"main"};</script>`
  const marker =
    '<meta name="store-schema-facts" content="v1" data-country="CA" data-locale="fr-CA" data-template="product">'
  const expected = { country: "CA", locale: "fr-CA" }
  const payments = "<script>var Shopify=Shopify||{};Shopify.PaymentButton=Shopify.PaymentButton||{};</script>"
  expect(readMarkup(script + payments, shop).listingMarket).toEqual(expected)
  expect(readMarkup(script, shop)).toMatchObject({
    listingMarket: expected,
    productMarkup: false,
    expectsStoreLinks: false
  })
  expect(readMarkup(script, shop).market).toBeUndefined()
  for (const html of [marker, script + marker, marker + script]) {
    expect(readMarkup(html, shop).listingMarket).toEqual(expected)
  }
  for (const html of [
    script + script,
    script + '<script>Shopify.country="GB";</script>',
    script.replace("</script>", " ".repeat(8200) + "</script>"),
    marker + marker,
    script + marker.replace('country="CA"', 'country="US"'),
    marker.replace('locale="fr-CA"', 'locale="es"') + script,
    script.replace(shop, "other.myshopify.com"),
    script.replace('"main"', '"unpublished"'),
    script.replace("Shopify.country", "ignored"),
    script.replace("Shopify.locale", "ignored"),
    script.replace("</script>", 'Shopify.country="GB";</script>'),
    "<!--" + script + "-->",
    "<template>" + script + "</template>",
    "<noscript>" + script + "</noscript>",
    script.replace("<script>", '<script type="application/json">'),
    script.replace("<script>", '<script src="/example.js">'),
    '<script>Shopify.country="CA"; Shopify.locale="fr-CA";</script>'
  ]) {
    expect(readMarkup(html, shop).listingMarket).toBeUndefined()
  }
})
it("keeps approval independent from the compared values and matches a unique market and variant", () => {
  if (!row) {
    throw new Error("Expected listing")
  }
  expect(row.google.price).toBe("24.99")
  expect(compareListing(row, market, variant, feed, 0)).toMatchObject({ approval: "approved", differences: [] })
  expect(
    compareListing(row, market, variant, { ...feed, offers: [offer, { ...offer, price: "25", gtin: "" }] }, 0)
      .differences
  ).toEqual(["price", "gtin"])
  expect(listing(product, scope, { ...market, country: "CA" })?.approval).toBe("disapproved")
  expect(listing(product, scope, { ...market, country: "MX" })).toBeNull()
  expect(listing(product, scope, { ...market, label: "UK" })).toBeNull()
  expect(readMarket({ ...market, destination: "anything" })).toBeNull()
})
it("withholds comparisons for ambiguous identities, conditional pricing and a different country, language or currency", () => {
  if (!row) {
    throw new Error("Expected listing")
  }
  for (const link of [
    "https://other.example/products/shirt?variant=42",
    attrs.link + "&variant=42",
    scope + "products/shirt"
  ]) {
    expect(listing({ ...product, productAttributes: { ...attrs, link } }, scope, market)?.variant).toBeUndefined()
  }
  for (const candidate of [
    { ...feed, country: "CA" },
    { ...feed, locale: "fr" },
    { ...feed, offers: [{ ...offer, currency: "CAD", price: "9" }] },
    undefined
  ]) {
    expect(compareListing(row, market, variant, candidate, 0)).toMatchObject({
      differences: [],
      reason: expect.any(String)
    })
  }
  expect(compareListing({ ...row, conditional: true }, market, variant, feed, 0).reason).toBe("conditional")
  expect(compareListing({ ...row, variant: "7" }, market, variant, feed, 0).reason).toBe("link")
})
