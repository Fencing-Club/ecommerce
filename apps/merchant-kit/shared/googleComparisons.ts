import type { ReportFrequency } from "./issuesApi"
import type { RuleId } from "./markupRules"
import type { Inspection, SearchConsoleView } from "./searchConsole"

export type Service = "merchant" | "search"
export type Market = { country: string; language: string; label: string; destination: "FREE_LISTINGS" | "SHOPPING_ADS" }
export function sameMarket(left: Market, right: Market) {
  return (
    left.country === right.country &&
    left.language === right.language &&
    left.label === right.label &&
    left.destination === right.destination
  )
}
export type Account = { id: string; name: string; homepage: string; matches: boolean }

export type Selection =
  | { status: "waiting" | "denied" | "failed" }
  | { status: "ready"; service: "merchant"; accounts: Account[]; next?: string }
  | { status: "ready"; service: "search"; property: string | null; scope: string }

export const properties = ["price", "gtin", "availability", "itemCondition", "priceCurrency"] as const
export type Property = (typeof properties)[number]
export type Values = Partial<Record<Property, string>>
export type Listing = {
  offer: string
  title: string
  variant?: string
  path?: string
  approval: "approved" | "disapproved" | "pending" | "limited" | "unknown"
  issues: string[]
  conditional: boolean
  uncertainGtin?: boolean
  google: Values
}
export type ProductComparison = Listing & {
  product?: string
  sku?: string
  option?: string
  image?: string
  shopify: Values
  markup: Values[]
  differences: Property[]
  reason?:
    | "link"
    | "market"
    | "conditional"
    | "currency"
    | "markup"
    | "multiple"
    | "unavailable"
    | "pending"
    | "unknown"
  googleAt?: number
  shopifyAt?: number
  markupAt?: number
  checkedAt: number
}
export type InspectedPage = {
  path: string
  title: string | null
  image: string | null
  checked: number | null
  rules: RuleId[]
  inspection?: Inspection & { inspectedAt: number }
}
export const searchFilters = ["newer", "errors", "excluded", "all"] as const
export const merchantFilters = ["differences", "disapproved", "unverified", "all"] as const
export function pageGroups(row: InspectedPage) {
  const result = row.inspection
  return {
    newer: !!result?.lastCrawlAt && !!row.checked && row.checked > result.lastCrawlAt,
    errors: result?.richVerdict === "FAIL" || !!result?.issues.some((i) => i.severity === "error"),
    excluded: result?.indexVerdict === "FAIL" || result?.indexVerdict === "NEUTRAL",
    all: true
  }
}
export type MerchantView =
  | { status: "off" | "disabled" | "changed" }
  | {
      status: "connected" | "lost"
      account: string
      name: string
      storefront: string
      market: Market
      updatedAt: number | null
      syncing: boolean
      failure: "limited" | "failed" | null
      counts: Record<(typeof merchantFilters)[number], number>
      multiple: boolean
    }
export type GoogleOverview = {
  owner: boolean
  frequency: ReportFrequency | null
  merchant: MerchantView
  search: SearchConsoleView
  pages: InspectedPage[]
}
export type ListingPage = { total: number; rows: ProductComparison[]; updatedAt: number }
export const listingPageSize = 5
export const merchantHome = "https://merchants.google.com/"
