import { Liquid } from "liquidjs"
import template from "virtual:structured-data-email"
import { defaultReportFrequency, emailReportsSection, type ReportFrequency } from "../../shared/issuesApi"
import { isRuleId, markupRules, type RuleId } from "../../shared/markupRules"

type SummaryRule = { [K in RuleId]: (typeof markupRules)[K]["severity"] extends "info" ? never : K }[RuleId]
const guidance = {
  "no-price": {
    title: "Missing price",
    hint: "Compare the variant price in Shopify with the offer in the product markup."
  },
  "no-image": { title: "Missing product image", hint: "Check the product images and image links." },
  "listing-image-gap": {
    title: "Some listings lack an image",
    hint: "Check which product records are missing an image, even if another record includes one."
  },
  "invalid-rating": { title: "Invalid product rating", hint: "Check the average, scale and number of ratings." },
  "no-currency": { title: "Missing currency", hint: "Include the currency with each price." },
  "no-name": { title: "Missing product name", hint: "Check the product title and name in the markup." },
  "unreadable-script": { title: "Unreadable structured data", hint: "Check the JSON-LD syntax." },
  "duplicate-key": { title: "Repeated property", hint: "Keep each key only once in the same object." },
  "no-product-markup": { title: "Missing product markup", hint: "Check that the page describes the product." },
  "price-zero": { title: "Zero price", hint: "Confirm that the product is free." },
  "local-business-no-address": {
    title: "Missing store address",
    hint: "Check the address in the local business markup."
  },
  "invalid-breadcrumbs": { title: "Incomplete breadcrumbs", hint: "Check the names, links and positions." },
  "no-barcode": {
    title: "Missing barcode",
    hintHeading: "Check missing barcodes",
    hint: "If a variant already has a barcode in Shopify, check its markup. Only use a barcode the manufacturer assigned."
  },
  "no-brand": { title: "Missing product brand", hint: "Check the brand in your product details." },
  "no-availability": {
    title: "Missing availability",
    hint: "Check that each offer shows whether the variant is in stock."
  },
  "conflicting-properties": {
    title: "Conflicting values",
    hint: "Compare the values for the same item before turning off a source."
  },
  "two-prices": {
    title: "Conflicting prices",
    hintHeading: "Check conflicting prices",
    hint: "Compare prices for the same variant and market before changing an offer."
  },
  "product-return-policy": {
    title: "Product return policy overrides the store policy",
    hint: "Confirm that this product has different return terms."
  },
  "product-shipping": {
    title: "Product shipping overrides the store rate",
    hint: "Check whether this product needs its own delivery rate."
  },
  "article-no-image": { title: "Missing article image", hint: "Choose an image that appears in the article." },
  "article-no-author": { title: "Missing article author", hint: "Include the name shown in the byline." },
  "article-no-date": { title: "Missing article date", hint: "Check the publication date in the article markup." },
  "unresolved-shipping": {
    title: "Shipping details missing from the page",
    hint: "Check the delivery zone, rate conditions and last check."
  },
  "unresolved-return-policy": {
    title: "Return policy missing from the page",
    hint: "Check that you approved the linked return policy for publication."
  },
  "unresolved-organization": {
    title: "Store details missing from the page",
    hint: "Check the app embed and the store details you approved."
  },
  "store-two-names": { title: "Store names don’t match", hint: "Check the store name in Shopify and in the markup." },
  "store-two-emails": { title: "Store emails don’t match", hint: "Confirm which public email shoppers should use." },
  "store-two-phones": {
    title: "Store phone numbers don’t match",
    hint: "Confirm which public number shoppers should use."
  },
  "store-described-twice": {
    title: "Duplicate store details",
    hint: "Compare both descriptions before removing either one."
  }
} satisfies Record<SummaryRule, { title: string; hint: string; hintHeading?: string }>

const liquid = new Liquid({ strictVariables: true, strictFilters: true, ownPropertyOnly: true, outputEscape: "escape" })
const layout = liquid.parse(template)
const format = new Intl.NumberFormat("en-US")
const maxTypes = 6
type Count = { rule: string; pages: number; total: number; findingId?: number | null }
const isSummaryRule = (rule: string): rule is SummaryRule => isRuleId(rule) && markupRules[rule].severity !== "info"

type Finding = {
  title: string
  hint: string
  severity: "error" | "warning"
  count: number
  source: "Product markup" | "Storefront markup" | "Merchant Center" | "Search Console"
  scope?: string
  priority?: "disapproval"
  findingId?: number
  hintHeading?: string
}

// Provider text, account identifiers, page URLs and recipient details never enter the template.
// Only verified, distinct counts in the selected scope are suitable for a report.
type ServiceCounts<K extends string> = {
  connected: boolean
  current: boolean
  approvedForRecipientAndAccount: boolean
  counts: Partial<Record<K, number>>
}
type Services = {
  merchantCenter?: ServiceCounts<"disapprovedPrice" | "price" | "availability" | "barcode"> & {
    freeListingsCountry?: string
  }
  searchConsole?: ServiceCounts<"richResults" | "productSnippets">
}

const positive = (n: number | undefined): n is number => n !== undefined && Number.isSafeInteger(n) && n > 0

function serviceFindings({ merchantCenter, searchConsole }: Services) {
  const rows: Finding[] = []
  if (merchantCenter?.connected && merchantCenter.current && merchantCenter.approvedForRecipientAndAccount) {
    const { counts, freeListingsCountry } = merchantCenter
    const source = "Merchant Center"
    if (positive(counts.disapprovedPrice)) {
      rows.push({
        source,
        severity: "error",
        count: counts.disapprovedPrice,
        priority: "disapproval",
        scope:
          freeListingsCountry && /^[A-Z]{2}$/.test(freeListingsCountry)
            ? freeListingsCountry + " free listings"
            : undefined,
        title: "Disapproved for a price mismatch",
        hint: "Compare the price in Merchant Center with the price shown for the same variant and market."
      })
    }
    for (const [property, count] of [
      ["Price", counts.price],
      ["Availability", counts.availability],
      ["Barcode", counts.barcode]
    ] as const) {
      if (positive(count)) {
        rows.push({
          source,
          severity: "warning",
          count,
          title: property + " differs from Shopify",
          hint: "Check the " + property.toLowerCase() + " for the same variant in Shopify and Merchant Center."
        })
      }
    }
  }
  if (searchConsole?.connected && searchConsole.current && searchConsole.approvedForRecipientAndAccount) {
    const { counts } = searchConsole
    const source = "Search Console"
    const hint = "Compare the issue from Google’s last crawl with the current page in the Rich Results Test."
    if (positive(counts.richResults)) {
      rows.push({
        source,
        severity: "error",
        count: counts.richResults,
        title: "Rich result errors",
        scope: "Last crawl",
        hint
      })
    }
    if (positive(counts.productSnippets)) {
      rows.push({ source, severity: "error", count: counts.productSnippets, title: "Product snippet errors", hint })
    }
  }
  return rows
}

function affected(row: Finding) {
  const unit = row.source === "Merchant Center" ? "variant" : "page"
  return format.format(row.count) + " " + unit + (row.count === 1 ? "" : "s")
}

function reportSections(findings: Finding[], mixed: boolean) {
  function sourceLabel({ source, scope }: Finding) {
    if (scope) {
      return source + " / " + scope
    }
    return mixed ? source : ""
  }
  const ordered = findings.toSorted(
    (a, b) => Number(!!b.priority) - Number(!!a.priority) || b.count - a.count || a.title.localeCompare(b.title)
  )
  const errors = ordered.filter((row) => row.severity === "error")
  const warnings = ordered.filter((row) => row.severity === "warning")
  const errorLimit = Math.min(errors.length, maxTypes - (warnings.length ? 1 : 0))
  function section(group: Finding[], limit: number, error: boolean) {
    const omitted = Math.max(0, group.length - limit)
    const rows = group.slice(0, limit).map((row, index) => ({
      title: row.title,
      affected: affected(row),
      source: sourceLabel(row),
      bottom: index === group.length - 1 ? "0" : "10px"
    }))
    const more = omitted
      ? omitted +
        (error ? " more error" : " more warning") +
        (omitted === 1 ? " type" : " types") +
        " in Structured Data"
      : ""
    return { name: error ? "Errors" : "Warnings", error, rows, more }
  }
  const sections = [section(errors, errorLimit, true), section(warnings, maxTypes - errorLimit, false)].filter(
    (s) => s.rows.length
  )
  return { sections, lead: errors[0] ?? warnings[0] }
}

/** The sender currently supplies storefront counts only. Omit external sources unless expressly authorized. */
export function issueDigest(
  counts: readonly Count[],
  storeName: string,
  link: string,
  date: string,
  frequency: ReportFrequency = defaultReportFrequency,
  services: Services = {}
) {
  const local = counts.filter(
    (row): row is Count & { rule: SummaryRule } =>
      isSummaryRule(row.rule) && positive(row.pages) && positive(row.total) && row.total >= row.pages
  )
  const productsOnly = local.every(
    ({ rule }) =>
      rule === "two-prices" ||
      markupRules[rule].features.some((feature) => feature === "merchantListings" || feature === "productSnippets")
  )
  const findings: Finding[] = local.map(({ rule, pages, findingId }) => ({
    ...guidance[rule],
    severity: markupRules[rule].severity,
    count: pages,
    findingId: findingId ?? undefined,
    source: productsOnly ? "Product markup" : "Storefront markup"
  }))
  findings.push(...serviceFindings(services))
  const total = findings.length
  if (!total) {
    return null
  }
  const sources = new Set(findings.map((row) => row.source))
  const mixed = sources.size > 1
  const { sections, lead } = reportSections(findings, mixed)
  if (!lead) {
    return null
  }
  const store = storeName.replace(/[\r\n]+/g, " ").trim()
  const cadence = frequency.charAt(0).toUpperCase() + frequency.slice(1)
  const heading = cadence + " issue summary"
  const schedule = cadence + " reports"
  const explanation = "Sent only when there are open issues."
  const manageLabel = "Email preferences"
  const manage = new URL(link)
  manage.searchParams.set("section", emailReportsSection)
  const manageLink = manage.href
  const review = new URL(link)
  const singlePage = total === 1 && lead.count === 1 && positive(lead.findingId)
  if (singlePage) {
    review.searchParams.set("finding", String(lead.findingId))
  }
  const reviewLink = review.href
  const reportAction = total > maxTypes ? "Review all " + total + " issue types" : "Review issues"
  const action = singlePage ? "Review affected page" : reportAction
  const subject = heading + " for " + store + " | Structured data"
  const source = lead.source.endsWith("markup") ? lead.source.toLowerCase() : lead.source
  const summary =
    total +
    (total === 1 ? " open issue type" : " open issue types") +
    (mixed ? " across " + sources.size + " sources" : " in " + source)
  const distinct = local[0]?.total
  const preview =
    lead.title +
    " on " +
    affected(lead) +
    "." +
    (distinct && !mixed && total > 1
      ? " " + format.format(distinct) + (distinct === 1 ? " page affected." : " pages affected.")
      : "")
  const warningTip = total <= 3 && lead.severity === "warning" ? (lead.hintHeading ?? "") : ""
  const hintHeading = total === 1 ? "What to check" : warningTip
  const hint = hintHeading ? lead.hint : ""
  const year = new Date().getUTCFullYear()
  const html = liquid.renderSync(layout, {
    year,
    heading,
    preview,
    store,
    date,
    summary,
    sections,
    hint,
    hintHeading,
    reviewLink,
    action,
    schedule,
    manageLabel,
    manageLink,
    explanation
  })
  const text = [
    "Structured Data",
    store,
    heading,
    date,
    summary,
    ...sections.flatMap(({ name, rows, more }) => [
      name,
      ...rows.map((row) => row.title + " (" + row.affected + ")" + (row.source ? "\n" + row.source : "")),
      more
    ]),
    hintHeading && hintHeading + "\n" + hint,
    action + "\n" + reviewLink,
    schedule + "\n" + explanation,
    manageLabel + "\n" + manageLink,
    "© " + year + " Better Apps"
  ]
    .filter(Boolean)
    .join("\n\n")
  return { subject, html, text }
}
