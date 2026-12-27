import type { Account, Listing, Market } from "../../shared/googleComparisons"
import { belowRegularPrice, decimal, gtinValue, landingPage } from "../../shared/merchantListing"
import { searchScope } from "../../shared/searchConsole"
import { isRecord } from "../../shared/valueGuards"
import { GoogleError, googleRequest } from "./google"
import type { Env } from "./shopify"

const root = "https://merchantapi.googleapis.com/"
const accounts = root + "accounts/v1/accounts"
export const merchantScope = "https://www.googleapis.com/auth/content"
export function merchantClient(env: Env) {
  if (!env.MERCHANT_CLIENT_ID || !env.MERCHANT_CLIENT_SECRET || env.MERCHANT_CLIENT_ID === env.GOOGLE_CLIENT_ID) {
    return
  }
  return { GOOGLE_CLIENT_ID: env.MERCHANT_CLIENT_ID, GOOGLE_CLIENT_SECRET: env.MERCHANT_CLIENT_SECRET }
}
export function readMarket(value: unknown): Market | null {
  if (!isRecord(value)) {
    return null
  }
  const { country, language, label, destination } = value
  if (
    typeof country !== "string" ||
    !/^[A-Z]{2}$/.test(country) ||
    typeof language !== "string" ||
    !/^[a-z]{2}$/.test(language) ||
    typeof label !== "string" ||
    !/^[A-Z0-9_-]{1,20}$/.test(label) ||
    (destination !== "FREE_LISTINGS" && destination !== "SHOPPING_ADS")
  ) {
    return null
  }
  return { country, language, label, destination }
}
function items(body: unknown, property: string) {
  if (!isRecord(body)) {
    throw new Error("Invalid Merchant API response")
  }
  const data = body[property] === undefined ? [] : body[property]
  const next = body.nextPageToken
  if (
    !Array.isArray(data) ||
    !data.every(isRecord) ||
    (next !== undefined && (typeof next !== "string" || next.length > 4096))
  ) {
    throw new Error("Invalid Merchant API page")
  }
  return { data, next: next || undefined }
}
function pageUrl(base: string, size: number, cursor?: string) {
  const url = new URL(base)
  url.searchParams.set("pageSize", String(size))
  if (cursor) {
    url.searchParams.set("pageToken", cursor)
  }
  return url.href
}
export async function checkAccount(token: string, scope: string, id: string, name?: string): Promise<Account> {
  if (!/^\d{1,24}$/.test(id)) {
    throw new Error("Invalid account")
  }
  const base = accounts + "/" + id
  if (!name) {
    const details = await googleRequest(token, base)
    if (!isRecord(details) || details.name !== "accounts/" + id || typeof details.accountName !== "string") {
      throw new Error("Unknown account")
    }
    name = details.accountName
  }
  const home = await googleRequest(token, base + "/homepage")
  const uri = isRecord(home) && typeof home.uri === "string" && URL.canParse(home.uri) ? new URL(home.uri) : null
  const matches =
    !!uri &&
    uri.protocol === "https:" &&
    !uri.username &&
    !uri.password &&
    !uri.hash &&
    !uri.search &&
    isRecord(home) &&
    home.claimed === true &&
    searchScope(uri.href) === scope
  return { id, name: name.slice(0, 150), homepage: uri?.hostname ?? "", matches }
}
export async function listAccounts(token: string, scope: string, cursor?: string) {
  const { data, next } = items(await googleRequest(token, pageUrl(accounts, 10, cursor)), "accounts")
  const found = await Promise.all(
    data.map(async (record) => {
      const id = typeof record.name === "string" ? /^accounts\/(\d+)$/.exec(record.name)?.[1] : undefined
      if (!id || typeof record.accountName !== "string") {
        throw new Error("Invalid account")
      }
      try {
        return await checkAccount(token, scope, id, record.accountName)
      } catch (error) {
        if (error instanceof GoogleError && (error.status === 404 || error.status === 403)) {
          return { id, name: record.accountName.slice(0, 150), homepage: "", matches: false }
        }
        throw error
      }
    })
  )
  return { accounts: found, next }
}
function amount(price: unknown) {
  if (
    !isRecord(price) ||
    typeof price.amountMicros !== "string" ||
    !/^\d{1,20}$/.test(price.amountMicros) ||
    typeof price.currencyCode !== "string" ||
    !/^[A-Z]{3}$/.test(price.currencyCode)
  ) {
    return {}
  }
  const digits = price.amountMicros.padStart(7, "0")
  return { price: decimal(digits.slice(0, -6) + "." + digits.slice(-6)), priceCurrency: price.currencyCode }
}
const schemaValues: Record<string, string> = {
  IN_STOCK: "InStock",
  OUT_OF_STOCK: "OutOfStock",
  LIMITED_AVAILABILITY: "LimitedAvailability",
  PREORDER: "PreOrder",
  BACKORDER: "BackOrder",
  NEW: "NewCondition",
  USED: "UsedCondition",
  REFURBISHED: "RefurbishedCondition"
}
const contains = (arr: unknown, item: string) => Array.isArray(arr) && arr.includes(item)

/** Google's sale interval includes the start and excludes the end. Never guess at a malformed window. */
function activePrice(attrs: Record<string, unknown>, base: ReturnType<typeof amount>, now: number) {
  if (!("salePrice" in attrs || "salePriceEffectiveDate" in attrs)) {
    return base
  }
  const sale = amount(attrs.salePrice)
  if (
    !sale.price ||
    !base.price ||
    sale.priceCurrency !== base.priceCurrency ||
    !belowRegularPrice(sale.price, base.price)
  ) {
    return
  }
  if (!("salePriceEffectiveDate" in attrs)) {
    return sale
  }
  const window = attrs.salePriceEffectiveDate
  if (!isRecord(window) || !("startTime" in window || "endTime" in window)) {
    return
  }
  const time = (value: unknown, missing: number) => {
    if (value === undefined) {
      return missing
    }
    return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(value)
      ? Date.parse(value)
      : NaN
  }
  const start = time(window.startTime, -Infinity)
  const end = time(window.endTime, Infinity)
  if (!(start < end)) {
    return
  }
  return now >= start && now < end ? sale : base
}

export function listing(row: Record<string, unknown>, scope: string, market: Market, now = Date.now()): Listing | null {
  if (row.feedLabel !== market.label || row.contentLanguage !== market.language || row.legacyLocal === true) {
    return null
  }
  const attrs = row.productAttributes
  if (!isRecord(attrs) || typeof row.offerId !== "string" || !row.offerId.trim() || row.offerId.length > 150) {
    throw new Error("Invalid product")
  }
  const status = isRecord(row.productStatus) ? row.productStatus : {}
  const destinations = status.destinationStatuses
  const dest = Array.isArray(destinations)
    ? destinations.find((d: unknown) => isRecord(d) && d.reportingContext === market.destination)
    : undefined
  if (Array.isArray(destinations) && destinations.length && !dest) {
    return null
  }
  const issues = Array.isArray(status.itemLevelIssues)
    ? status.itemLevelIssues
        .filter(isRecord)
        .filter((i) => i.reportingContext === market.destination && contains(i.applicableCountries, market.country))
    : []
  function decision(): Listing["approval"] | null {
    if (!isRecord(dest)) {
      return "unknown"
    }
    if (contains(dest.disapprovedCountries, market.country)) {
      return "disapproved"
    }
    if (contains(dest.pendingCountries, market.country)) {
      return "pending"
    }
    if (!contains(dest.approvedCountries, market.country)) {
      return null
    }
    return issues.some((i) => i.severity === "DEMOTED") ? "limited" : "approved"
  }
  const approval = decision()
  if (!approval) {
    return null
  }
  const base = amount(attrs.price)
  const price = activePrice(attrs, base, now)
  const gtins = attrs.gtins
  const gtin = Array.isArray(gtins) && gtins.length === 1 ? gtinValue(gtins[0]) : undefined
  return {
    offer: row.offerId,
    title: typeof attrs.title === "string" ? attrs.title.slice(0, 180) : row.offerId,
    approval,
    issues: issues.flatMap((i) => (typeof i.description === "string" ? [i.description.slice(0, 200)] : [])).slice(0, 8),
    ...landingPage(attrs.link, scope, market.country, base.priceCurrency),
    ...(gtins !== undefined && !gtin && (!Array.isArray(gtins) || gtins.length > 0) ? { uncertainGtin: true } : {}),
    conditional:
      !price ||
      [
        "installment",
        "subscriptionCost",
        "multipack",
        "loyaltyPrograms",
        "unitPricingMeasure",
        "unitPricingBaseMeasure"
      ].some((k) => k in attrs) ||
      attrs.isBundle === true,
    google: {
      ...price,
      gtin,
      availability: schemaValues[String(attrs.availability)],
      itemCondition: schemaValues[String(attrs.condition)]
    }
  }
}
export async function readProducts(
  token: string,
  scope: string,
  account: string,
  market: Market,
  cursor: string | null
) {
  const url = pageUrl(root + "products/v1/accounts/" + account + "/products", 12, cursor ?? undefined)
  const { data, next } = items(await googleRequest(token, url), "products")
  const rows = data.flatMap((r) => listing(r, scope, market) ?? [])
  return { rows, next }
}
