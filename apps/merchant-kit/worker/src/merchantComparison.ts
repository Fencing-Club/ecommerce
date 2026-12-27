import { request, type AdminQuery } from "../../shared/adminApi"
import {
  properties,
  type Listing,
  type Market,
  type ProductComparison,
  type Values
} from "../../shared/googleComparisons"
import { comparableGtin, decimal, gtinValue, matchesHandle, productPath } from "../../shared/merchantListing"
import type { CoverageReport } from "../../shared/structuredDataCoverage"
import { shopAdmin, type Env } from "./shopify"
import { coverageReader } from "./storefront"

type Variant = {
  id: string
  title: string
  sku: string | null
  barcodes: { nodes: { value: string; type: string | null }[]; pageInfo: { hasNextPage: boolean } }
  availableForSale: boolean
  product: {
    id: string
    title: string
    handle: string
    featuredMedia: { preview: { image: { url: string } | null } | null } | null
  }
  contextualPricing: { price: { amount: string; currencyCode: string } }
}

/** UPC and zero-padded GTIN representations can identify the same item. Never pick between different items. */
function variantGtin({ nodes, pageInfo }: Variant["barcodes"]) {
  const codes = new Map<string, string>()
  for (const { value, type } of nodes) {
    if (type !== null && !["EAN", "GTIN", "ISBN", "UPC"].includes(type)) {
      continue
    }
    const key = comparableGtin(gtinValue(value))
    if (key && !codes.has(key)) {
      codes.set(key, value)
    }
  }
  return pageInfo.hasNextPage || codes.size > 1 ? null : codes.values().next().value
}

export function compareListing(
  row: Listing,
  market: Market,
  variant: Variant | null,
  feed: CoverageReport["feed"],
  now: number
): ProductComparison {
  const result: ProductComparison = { ...row, checkedAt: now, shopify: {}, markup: [], differences: [] }
  if (
    !row.path ||
    !row.variant ||
    !variant ||
    variant.id !== "gid://shopify/ProductVariant/" + row.variant ||
    !matchesHandle(row.path, variant.product.handle)
  ) {
    return { ...result, reason: "link" }
  }
  const { price } = variant.contextualPricing
  const gtin = variantGtin(variant.barcodes)
  const shopify: Values = {
    price: decimal(price.amount),
    priceCurrency: price.currencyCode,
    gtin: gtin ?? undefined,
    availability: variant.availableForSale ? "InStock" : "OutOfStock"
  }
  result.shopify = shopify
  result.product = variant.product.id.split("/").pop()
  result.image = variant.product.featuredMedia?.preview?.image?.url
  result.title = variant.product.title
  result.option = variant.title
  result.sku = variant.sku ?? undefined
  if (row.approval === "pending" || row.approval === "unknown") {
    return { ...result, reason: row.approval }
  }
  if (row.conditional) {
    return { ...result, reason: "conditional" }
  }
  if (!feed) {
    return { ...result, reason: "unavailable" }
  }
  if (
    feed.country !== market.country ||
    feed.locale?.split("-")[0]?.toLowerCase() !== market.language ||
    productPath(new URL(feed.url).pathname) !== row.path
  ) {
    return { ...result, reason: "market" }
  }
  const matches = feed.offers.filter((o) => o.variant === row.variant)
  if (!matches.length || matches.some((o) => !/^\d+(\.\d+)?$/.test(o.price) || !o.currency || !o.availability)) {
    return { ...result, reason: "markup" }
  }
  if (
    shopify.priceCurrency !== row.google.priceCurrency ||
    matches.some((o) => o.currency !== row.google.priceCurrency)
  ) {
    return { ...result, reason: "currency" }
  }
  result.markup = matches.slice(0, 10).map((o) => ({
    price: decimal(o.price),
    priceCurrency: o.currency,
    gtin: o.gtin,
    availability: o.availability,
    itemCondition: o.condition
  }))
  if (matches.length > 10) {
    return { ...result, reason: "multiple" }
  }
  if (!row.google.price || !row.google.availability || row.uncertainGtin || gtin === null) {
    return { ...result, reason: "unknown" }
  }
  if (matches.some((o) => o.gtin && !gtinValue(o.gtin))) {
    return { ...result, reason: "markup" }
  }
  // Shopify can sell a preorder or backorder without having it in stock.
  if (
    variant.availableForSale &&
    [row.google.availability, ...matches.map((o) => o.availability)].some(
      (value) => value === "PreOrder" || value === "BackOrder" || value === "LimitedAvailability"
    )
  ) {
    delete shopify.availability
  }
  result.differences = properties.filter((key) => {
    const observed = [row.google[key], ...result.markup.map((m) => m[key])]
    if (key === "itemCondition") {
      return new Set(observed.filter(Boolean)).size > 1
    }
    if (key !== "availability" || shopify.availability) {
      observed.push(shopify[key])
    }
    if (key === "gtin") {
      return new Set(observed.map(comparableGtin)).size > 1
    }
    return new Set(observed.map((value) => value || null)).size > 1
  })
  return result
}

async function variants(admin: AdminQuery, ids: string[], country: string) {
  const { nodes } = ids.length
    ? await request<{ nodes: (Variant | null)[] }>(
        admin,
        `query ComparisonProducts($ids:[ID!]!,$country:CountryCode!) {
 nodes(ids:$ids){...on ProductVariant {
 id title sku barcodes(first:20){nodes{value type} pageInfo{hasNextPage}}
 availableForSale contextualPricing(context:{country:$country}){price{amount currencyCode}}
 product {id title handle featuredMedia {preview{image{url(transform:{maxWidth:96})}}}}
 }}
 }`,
        { ids, country }
      )
    : { nodes: [] }
  return new Map(nodes.flatMap((v) => (v ? [[v.id, v] as const] : [])))
}
export async function coverageVariant(admin: AdminQuery, report: CoverageReport) {
  const id =
    report.comparisons?.[0]?.[0].variant ??
    (report.feed?.offers.length === 1 ? report.feed.offers[0].variant : undefined)
  const country = report.feed?.country
  if (!id || !country) {
    return
  }
  const gid = "gid://shopify/ProductVariant/" + id
  const found = (await variants(admin, [gid], country)).get(gid)
  if (!found || !matchesHandle(report.path, found.product.handle)) {
    return
  }
  const price = found.contextualPricing.price
  report.variant = {
    id,
    product: found.product.id.split("/").pop() ?? "",
    title: found.product.title,
    option: found.title,
    sku: found.sku ?? "",
    country,
    price: decimal(price.amount),
    currency: price.currencyCode,
    image: found.product.featuredMedia?.preview?.image?.url
  }
}
export async function compareProducts(env: Env, shop: string, scope: string, market: Market, rows: Listing[]) {
  if (rows.length === 0) {
    return []
  }
  const googleAt = Date.now()
  const ids = Array.from(new Set(rows.flatMap((r) => (r.variant ? ["gid://shopify/ProductVariant/" + r.variant] : []))))
  const admin = await shopAdmin(env, shop)
  if (!admin) {
    throw new Error("Missing installation")
  }
  const byId = await variants(admin, ids, market.country)
  const shopifyAt = Date.now()
  const inspect = coverageReader(env, shop, scope)
  const markupTimes = new Map<string, number>()
  const feeds = new Map<string, CoverageReport["feed"]>()
  const results: ProductComparison[] = []
  for (const row of rows) {
    const variant = byId.get("gid://shopify/ProductVariant/" + row.variant) ?? null
    const path = row.path
    if (
      variant &&
      path &&
      matchesHandle(path, variant.product.handle) &&
      row.approval !== "pending" &&
      row.approval !== "unknown" &&
      !feeds.has(path) &&
      !row.conditional
    ) {
      const report = await inspect(path)
      if (report === "busy") {
        throw new Error("Incomplete storefront read")
      }
      const feed = report && typeof report !== "string" ? report.feed : undefined
      if (feed) {
        markupTimes.set(path, Date.now())
      }
      feeds.set(path, feed)
    }
    const result = compareListing(row, market, variant, path ? feeds.get(path) : undefined, Date.now())
    results.push({
      ...result,
      googleAt,
      shopifyAt: result.product ? shopifyAt : undefined,
      markupAt: path ? markupTimes.get(path) : undefined
    })
  }
  return results
}
