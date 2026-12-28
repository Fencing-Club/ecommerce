import { belowRegularPrice, comparableGtin, decimal, landingPage, productPath } from "../../../shared/merchantListing"
import type { CoverageReport } from "../../../shared/structuredDataCoverage"

type Comparison = { id: string; differences: string[] | null }
const states = new Map([
  ["in_stock", "InStock"],
  ["out_of_stock", "OutOfStock"],
  ["preorder", "PreOrder"],
  ["backorder", "BackOrder"]
])
const conditions = new Map([
  ["used", "UsedCondition"],
  ["new", "NewCondition"],
  ["refurbished", "RefurbishedCondition"]
])
const money = (s: string) => /^(\d{1,12}(?:\.\d{1,6})?) ([A-Z]{3})$/.exec(s)

// Merchant Center quotes descriptions and titles in its TSV download. Only accept balanced single-line cells.
function cell(s: string) {
  if (!s.includes('"')) {
    return s
  }
  if (!s.startsWith('"') || !s.endsWith('"') || s.length < 2) {
    return
  }
  const inner = s.slice(1, -1)
  return inner.replaceAll('""', "").includes('"') ? undefined : inner.replaceAll('""', '"')
}

// Read plain TSV locally. A feed ID is merchant-defined, so join only on a unique variant URL.
export function compareFeed(feed: NonNullable<CoverageReport["feed"]>, text: string): Comparison[] | null {
  if (!text || text.includes("\u0000") || text.includes("\uFFFD")) {
    return null
  }
  const lines = text.replace(/[\r\n]+$/, "").split(/\r?\n/)
  const headers =
    lines
      .shift()
      ?.split("\t")
      .map((s) => s.trim().toLowerCase().replaceAll(" ", "_")) ?? []
  if (
    !lines.length ||
    new Set(headers).size !== headers.length ||
    !["id", "link", "price", "availability"].every((h) => headers.includes(h))
  ) {
    return null
  }
  const target = new URL(feed.url)
  const rows: Comparison[] = []
  const byVariant = new Map<string, Comparison>()
  const ids = new Set<string>()
  for (const line of lines) {
    const fields = line.split("\t")
    if (fields.length !== headers.length || fields.some((value) => cell(value) === undefined)) {
      return null
    }
    const get = (name: string) => cell(fields[headers.indexOf(name)] ?? "")?.trim() ?? ""
    const id = get("id")
    if (!id || ids.has(id)) {
      return null
    }
    ids.add(id)
    if (!URL.canParse(get("link"))) {
      return null
    }
    const link = new URL(get("link"))
    if (link.origin !== target.origin || productPath(link.pathname) !== productPath(target.pathname)) {
      continue
    }
    const row: Comparison = { id, differences: null }
    rows.push(row)
    const variant = link.searchParams.get("variant") ?? ""
    const previous = byVariant.get(variant)
    if (previous) {
      previous.differences = null
      continue
    }
    byVariant.set(variant, row)
    const offers = feed.offers.filter((o) => o.variant === variant)
    const offer = offers[0]
    const base = money(get("price"))
    const sale = get("sale_price")
    const price = sale ? money(sale) : base
    const availability = states.get(get("availability").toLowerCase().replaceAll(" ", "_"))
    const condition = conditions.get(get("condition"))
    if (
      !offer ||
      offers.length !== 1 ||
      !base ||
      !price ||
      (sale && (price[2] !== base[2] || !belowRegularPrice(price[1], base[1]))) ||
      !availability ||
      !offer.availability ||
      !/^\d+(\.\d+)?$/.test(offer.price) ||
      !/^[A-Z]{3}$/.test(offer.currency) ||
      !landingPage(link.href, target.origin + "/", feed.country, price[2]) ||
      (get("language") && get("language") !== feed.locale?.split("-")[0]?.toLowerCase()) ||
      get("loyalty_program") ||
      get("unit_pricing_measure") ||
      get("unit_pricing_base_measure") ||
      ["yes", "true", "1"].includes(get("is_bundle").toLowerCase()) ||
      get("sale_price_effective_date") ||
      get("subscription_cost") ||
      get("installment") ||
      get("multipack") ||
      (get("country") && get("country") !== feed.country) ||
      (get("condition") && (!condition || !offer.condition)) ||
      (get("gtin") && !offer.gtin)
    ) {
      continue
    }
    const differences = []
    if (decimal(price[1]) !== decimal(offer.price)) {
      differences.push("price")
    }
    if (price[2] !== offer.currency) {
      differences.push("priceCurrency")
    }
    if (availability !== offer.availability) {
      differences.push("availability")
    }
    if (condition && condition !== offer.condition) {
      differences.push("itemCondition")
    }
    if (get("gtin") && comparableGtin(get("gtin")) !== comparableGtin(offer.gtin)) {
      differences.push("gtin")
    }
    row.differences = differences
  }
  return rows
}
