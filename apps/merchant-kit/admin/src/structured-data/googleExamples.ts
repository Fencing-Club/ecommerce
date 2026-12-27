import type { GoogleOverview, ProductComparison } from "../../../shared/googleComparisons"
import type { SearchConsoleView } from "../../../shared/searchConsole"

export function googleExample(now = Date.now()) {
  const merchant = {
    status: "connected",
    account: "1234567890",
    name: "Contoso Camp",
    storefront: "https://contosocamp.myshopify.com/",
    market: { country: "US", language: "en", label: "US", destination: "FREE_LISTINGS" },
    updatedAt: now,
    syncing: false,
    failure: null,
    counts: { all: 128, disapproved: 3, differences: 12, unverified: 4 },
    multiple: false
  } as const
  const search: Extract<SearchConsoleView, { status: "connected" }> = {
    status: "connected",
    scope: "https://contosocamp.myshopify.com/",
    siteUrl: "https://contosocamp.myshopify.com/",
    updatedAt: now,
    impressionsAt: now,
    impressions: 2798,
    byAppearance: { snippets: 1842, listings: 956 },
    pages: { valid: 65, errors: 2, notIndexed: 7, noMarkup: 0 },
    findings: []
  }
  const pages: GoogleOverview["pages"] = Array.from({ length: 74 }, (_, i) => ({
    title:
      ["Elite Competition Socks", "Club jacket", "Club training pants", "Wool socks", "Training collection"][i] ??
      "Training gear " + (i + 1),
    path:
      [
        "/products/elite-competition-socks",
        "/products/club-jacket",
        "/products/club-training-pants",
        "/products/wool-socks",
        "/collections/training"
      ][i] ?? "/products/training-gear-" + i,
    image: null,
    checked: now - 30000,
    rules: i === 0 ? ["two-prices"] : [],
    inspection: {
      inspectedAt: now,
      indexVerdict: i >= 5 && i < 12 ? "NEUTRAL" : "PASS",
      lastCrawlAt: i < 5 ? now - 86400000 * (i + 1) : now,
      richVerdict: i < 2 ? "FAIL" : "PASS",
      issues:
        i < 2
          ? [{ type: "Product snippets", severity: "error", message: i === 0 ? "Missing price" : "Missing image" }]
          : []
    }
  }))
  const overview: GoogleOverview = {
    owner: true,
    merchant,
    frequency: "daily",
    search: { ...search, findings: [] },
    pages
  }
  const row: ProductComparison = {
    offer: "SOCK-W-M",
    sku: "SOCK-W-M",
    title: "Elite Competition Socks",
    option: "White / Medium",
    variant: "42",
    product: "56",
    approval: "disapproved",
    issues: ["Google reported a price mismatch for US free listings."],
    conditional: false,
    google: {
      price: "149",
      priceCurrency: "USD",
      gtin: "012345678905",
      availability: "InStock",
      itemCondition: "NewCondition"
    },
    shopify: { price: "129", priceCurrency: "USD", gtin: "012345678905", availability: "InStock" },
    markup: ["129", "149"].map((price) => ({
      price,
      priceCurrency: "USD",
      availability: "InStock",
      itemCondition: "NewCondition"
    })),
    differences: ["price", "gtin"],
    googleAt: now - 120000,
    shopifyAt: now - 60000,
    markupAt: now,
    checkedAt: now,
    path: pages[0].path
  }
  return { merchant, search, overview, row }
}
