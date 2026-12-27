export type CoverageField = {
  property: string
  values: string[]
  merchantKit?: boolean
  status: "provided" | "filled" | "missing" | "unverified"
  scripts: number[]
  overlap: boolean
}
export type FeedOffer = {
  variant: string
  price: string
  currency: string
  availability: string
  condition: string
  gtin: string
}
export type CoverageValue = {
  script: number
  property: string
  value: string
  variant?: string
  currency?: string
  excerpt?: {
    type?: string
    sku?: string
    currency?: string
    value: string | number
  }
}
export type CoverageReport = {
  comparisons?: [CoverageValue, CoverageValue][]
  moreComparisons?: boolean
  rendered?: boolean
  feed?: { url: string; country?: string; locale?: string; offers: FeedOffer[] }
  checkedAt?: number
  google?: {
    merchant: boolean
    search: boolean
    listing?: { variant: string; at: number; price: string; currency: string; issue?: string }
    crawl?: { at: number; issue: string }
  }
  variant?: {
    id: string
    product: string
    title: string
    option: string
    sku: string
    price: string
    currency: string
    country: string
    image?: string
  }
  sources?: { owner: "merchant" | "external"; stage: "original" | "added" | "unknown" }[]
  path: string
  incomplete: boolean
  entities: { types: string[]; id: string; fields: CoverageField[] }[]
  notices: {
    rule: "matching-properties" | "conflicting-properties" | "duplicate-key" | "two-prices"
    scripts: number[]
    fields: string[]
  }[]
}
