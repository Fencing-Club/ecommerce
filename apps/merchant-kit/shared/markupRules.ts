/**
 * The structured data checks: what a page's JSON-LD must give for Google's rich results, from Google's documentation
 * for product snippets, merchant listings, articles, organizations, local businesses and breadcrumbs, plus Merchant
 * Kit's own check that the store isn't described twice. Each rule has one ID, which findings, ignores and the Issues
 * page's words all key on. See docs/structured-data-issues.md.
 */
import {
  isNode,
  type JsonLdNode,
  list,
  nodeTypes,
  type PageKind,
  type PageScript,
  type ScriptSource
} from "./pageMarkup"

/** An error keeps the page out of a rich result; a warning leaves out a detail Google recommends. */
export type Severity = "error" | "warning"

/** The Google search features a rule affects, as Search Console names its reports. */
export type Feature =
  | "merchantListings"
  | "productSnippets"
  | "articles"
  | "organization"
  | "localBusiness"
  | "breadcrumbs"

/**
 * Whether the fix is in the store's own data, such as a product's price or barcode, or in the code that writes the
 * markup, which the Issues page then says the source of.
 */
export type FixIn = "data" | "code"

type Rule = { severity: Severity; features: readonly Feature[]; fixIn: FixIn }

const product = ["merchantListings", "productSnippets"] as const

export const markupRules = {
  /** A script that isn't valid JSON, so Google ignores all of it. Its features follow the page it's on. */
  "unreadable-script": { severity: "error", features: [], fixIn: "code" },
  /** A product page with no Product markup at all. */
  "no-product-markup": { severity: "error", features: product, fixIn: "code" },
  "no-name": { severity: "error", features: product, fixIn: "code" },
  "no-price": { severity: "error", features: product, fixIn: "code" },
  /** Merchant listings need a price above zero. */
  "price-zero": { severity: "error", features: ["merchantListings"], fixIn: "data" },
  "no-currency": { severity: "error", features: ["merchantListings"], fixIn: "code" },
  "no-image": { severity: "error", features: ["merchantListings"], fixIn: "data" },
  /** A rating without its average or count, or with a count of zero or an average off its scale. */
  "invalid-rating": { severity: "error", features: ["productSnippets"], fixIn: "code" },
  /** Two sources give the product prices that don't match. */
  "two-prices": { severity: "warning", features: product, fixIn: "code" },
  "no-barcode": { severity: "warning", features: ["merchantListings"], fixIn: "data" },
  "no-brand": { severity: "warning", features: ["merchantListings"], fixIn: "data" },
  "no-availability": { severity: "warning", features: product, fixIn: "code" },
  /** A product's own return policy, which Google uses ahead of the store's. */
  "product-return-policy": { severity: "warning", features: ["merchantListings"], fixIn: "code" },
  /** A product's own shipping details, which Google uses ahead of the store's. */
  "product-shipping": { severity: "warning", features: ["merchantListings"], fixIn: "code" },
  "article-no-image": { severity: "warning", features: ["articles"], fixIn: "data" },
  "article-no-author": { severity: "warning", features: ["articles"], fixIn: "code" },
  "article-no-date": { severity: "warning", features: ["articles"], fixIn: "code" },
  /** Another description of the store, besides the embed's, that names it differently. */
  "store-two-names": { severity: "warning", features: ["organization"], fixIn: "code" },
  "store-two-emails": { severity: "warning", features: ["organization"], fixIn: "code" },
  "store-two-phones": { severity: "warning", features: ["organization"], fixIn: "code" },
  /** Another description of the store, besides the embed's, that agrees with it. */
  "store-described-twice": { severity: "warning", features: ["organization"], fixIn: "code" },
  "local-business-no-address": { severity: "error", features: ["localBusiness"], fixIn: "code" },
  /** A breadcrumb trail with fewer than two steps, or a step without its position, name or link. */
  "invalid-breadcrumbs": { severity: "error", features: ["breadcrumbs"], fixIn: "code" }
} as const satisfies Record<string, Rule>

export type RuleId = keyof typeof markupRules

export const ruleIds = Object.keys(markupRules).filter((id): id is RuleId => id in markupRules)

export const isRuleId = (value: unknown): value is RuleId => typeof value === "string" && value in markupRules

/** The features a rule affects on the given kinds of page. */
export function ruleFeatures(rule: RuleId, kinds: readonly PageKind[]): Feature[] {
  if (rule !== "unreadable-script") {
    return [...markupRules[rule].features]
  }
  const features = new Set<Feature>()
  for (const kind of kinds) {
    if (kind === "product") {
      product.forEach((feature) => features.add(feature))
    } else if (kind === "article") {
      features.add("articles")
    } else if (kind === "home") {
      features.add("organization")
    }
  }
  return [...features]
}

/** One source of a finding, with the value it gave when the value is the point, such as a price. */
export type FindingSource = { source: ScriptSource; value?: string; currency?: string }

/** A rule a page breaks, the sources responsible, and the page's scripts that show it, by their place on the page. */
export type Finding = { rule: RuleId; sources: FindingSource[]; scripts: number[] }

/** A key for a source, such as `theme` or `app:judge-me-reviews`. */
export const sourceKey = (source: ScriptSource) => (source.kind === "app" ? `app:${source.app}` : source.kind)

/** The key an issue groups its findings by: their sources, such as `app:judge-me-reviews+theme`. */
export const findingKey = (sources: readonly FindingSource[]) =>
  [...new Set(sources.map(({ source }) => sourceKey(source)))].sort().join("+")

type Scripted = { node: JsonLdNode; script: number; source: ScriptSource }

const productTypes = new Set(["Product", "ProductGroup"])
const articleTypes = new Set(["Article", "BlogPosting", "NewsArticle"])
const organizationTypes = new Set(["Organization", "Corporation", "OnlineBusiness", "OnlineStore", "LocalBusiness"])

const isProduct = (node: JsonLdNode) => nodeTypes(node).some((type) => productTypes.has(type))
const isArticle = (node: JsonLdNode) => nodeTypes(node).some((type) => articleTypes.has(type))
const isStore = (node: JsonLdNode) =>
  nodeTypes(node).some((type) => organizationTypes.has(type) || /(Store|Business)$/.test(type))
/** A place customers visit: a LocalBusiness or one of its kinds, such as a Store, but not an online store. */
const isLocalBusiness = (node: JsonLdNode) =>
  nodeTypes(node).some((type) => type === "LocalBusiness" || (type.endsWith("Store") && type !== "OnlineStore"))

/** A node that describes something rather than only pointing at another by `@id`. */
const describes = (node: JsonLdNode) => Object.keys(node).some((key) => key !== "@id" && key !== "@type")

const has = (value: unknown) => {
  if (typeof value === "string") {
    return value.trim() !== ""
  }
  return list(value).length > 0
}

const text = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "")

/** The price an offer gives, as written, and as a number when it is one. */
function offerPrice(offer: JsonLdNode): { written: string; amount: number | undefined } | undefined {
  const specification = list(offer.priceSpecification).filter(isNode)
  const written = [offer.price, offer.lowPrice, ...specification.map((spec) => spec.price)].map(text).find(Boolean)
  if (!written) {
    return undefined
  }
  const amount = Number(written.replace(/,/g, ""))
  return { written, amount: Number.isFinite(amount) ? amount : undefined }
}

const offerCurrency = (offer: JsonLdNode) =>
  text(offer.priceCurrency) ||
  list(offer.priceSpecification)
    .filter(isNode)
    .map((spec) => text(spec.priceCurrency))
    .find(Boolean) ||
  ""

/** A product and its variants, each with its offers. A variant takes its group's name, image and brand. */
function productUnits(node: JsonLdNode): JsonLdNode[] {
  const variants = list(node.hasVariant).filter(isNode)
  if (variants.length === 0) {
    return [node]
  }
  return variants.map((variant) => ({ name: node.name, image: node.image, brand: node.brand, ...variant }))
}

const offersOf = (unit: JsonLdNode) => list(unit.offers).filter(isNode)

const gtinKeys = ["gtin", "gtin8", "gtin12", "gtin13", "gtin14", "isbn"]

/** Whether a rating gives its average and a count above zero, with the average on its scale. */
function validRating(rating: JsonLdNode) {
  const value = Number(text(rating.ratingValue))
  const counts = [rating.ratingCount, rating.reviewCount].map(text).filter(Boolean).map(Number)
  const best = Number(text(rating.bestRating) || 5)
  const worst = Number(text(rating.worstRating) || 1)
  return (
    text(rating.ratingValue) !== "" &&
    Number.isFinite(value) &&
    counts.length > 0 &&
    counts.every((count) => Number.isFinite(count) && count > 0) &&
    value >= worst &&
    value <= best
  )
}

/** Shipping details that only point at the store's shipping service. */
const isOnlyReference = (details: JsonLdNode) =>
  Object.keys(details).every((key) => key === "@type" || key === "hasShippingService") &&
  list(details.hasShippingService).every((service) => isNode(service) && !describes(service))

const digits = (phone: string) => phone.replace(/\D/g, "")

/** Whether two phone numbers are the same, with or without a country code. */
function samePhone(one: string, other: string) {
  const [shorter, longer] = [digits(one), digits(other)].sort((a, b) => a.length - b.length)
  return Boolean(shorter && longer) && shorter.length >= 7 && longer.endsWith(shorter)
}

function productFindings(products: Scripted[]): Finding[] {
  const findings: Finding[] = []
  const primary = products.find(({ source }) => source.kind === "theme") ?? products[0]
  if (!primary) {
    return findings
  }
  const primaryProducts = products.filter(({ source }) => sameSource(source, primary.source))
  const primaryUnits = primaryProducts.flatMap(({ node }) => productUnits(node))
  const primaryOffers = primaryUnits.flatMap(offersOf)
  const scriptsOf = (items: Scripted[]) => [...new Set(items.map(({ script }) => script))]
  const fromPrimary = (rule: RuleId, values: Omit<FindingSource, "source"> = {}): Finding => ({
    rule,
    sources: [{ source: primary.source, ...values }],
    scripts: scriptsOf(primaryProducts)
  })

  for (const item of products) {
    if (!text(item.node.name)) {
      findings.push({ rule: "no-name", sources: [{ source: item.source }], scripts: [item.script] })
    }
    const rating = list(item.node.aggregateRating).find(isNode)
    if (rating && !validRating(rating)) {
      findings.push({ rule: "invalid-rating", sources: [{ source: item.source }], scripts: [item.script] })
    }
  }

  const allNodes = products.flatMap(({ node }) => [node, ...productUnits(node)])
  if (!allNodes.some((node) => has(node.image))) {
    findings.push(fromPrimary("no-image"))
  }
  if (!allNodes.some((node) => has(node.brand))) {
    findings.push(fromPrimary("no-brand"))
  }
  if (primaryUnits.some((unit) => !gtinKeys.some((key) => text(unit[key])))) {
    findings.push(fromPrimary("no-barcode"))
  }
  if (primaryOffers.length === 0 || primaryOffers.some((offer) => !offerPrice(offer))) {
    findings.push(fromPrimary("no-price"))
  }
  const zero = products
    .flatMap(({ node }) => productUnits(node).flatMap(offersOf))
    .find((offer) => offerPrice(offer)?.amount === 0)
  if (zero) {
    findings.push(fromPrimary("price-zero", { value: offerPrice(zero)?.written, currency: offerCurrency(zero) }))
  }
  if (primaryOffers.some((offer) => offerPrice(offer) && !offerCurrency(offer))) {
    findings.push(fromPrimary("no-currency"))
  }
  if (primaryOffers.some((offer) => !text(offer.availability))) {
    findings.push(fromPrimary("no-availability"))
  }

  findings.push(...priceConflict(products))

  for (const policy of ["product-return-policy", "product-shipping"] as const) {
    const own = products.filter(({ node }) =>
      productUnits(node)
        .flatMap(offersOf)
        .some((offer) =>
          policy === "product-return-policy"
            ? list(offer.hasMerchantReturnPolicy).some((each) => isNode(each) && describes(each))
            : list(offer.shippingDetails).some((each) => isNode(each) && describes(each) && !isOnlyReference(each))
        )
    )
    if (own.length > 0) {
      findings.push({
        rule: policy,
        sources: uniqueSources(own).map((source) => ({ source })),
        scripts: scriptsOf(own)
      })
    }
  }
  return findings
}

function sameSource(one: ScriptSource, other: ScriptSource) {
  return sourceKey(one) === sourceKey(other)
}

function uniqueSources(items: Scripted[]) {
  const seen = new Map<string, ScriptSource>()
  for (const { source } of items) {
    seen.set(sourceKey(source), source)
  }
  return [...seen.values()]
}

/** Two sources whose prices for the product have none in common, such as a theme and a reviews app. */
function priceConflict(products: Scripted[]): Finding[] {
  const bySource = uniqueSources(products).map((source) => {
    const items = products.filter((item) => sameSource(item.source, source))
    const offers = items.flatMap(({ node }) => productUnits(node).flatMap(offersOf))
    const prices = offers.flatMap((offer) => {
      const amount = offerPrice(offer)?.amount
      return amount === undefined ? [] : [{ amount: Math.round(amount * 100), offer }]
    })
    return { source, items, prices }
  })
  const priced = bySource.filter(({ prices }) => prices.length > 0)
  for (const [index, one] of priced.entries()) {
    for (const other of priced.slice(index + 1)) {
      const shared = one.prices.some(({ amount }) => other.prices.some((each) => each.amount === amount))
      if (!shared) {
        const lowest = (prices: typeof one.prices) =>
          prices.reduce((low, each) => (each.amount < low.amount ? each : low))
        const sources = [one, other].map(({ source, prices }) => {
          const { amount, offer } = lowest(prices)
          return { source, value: (amount / 100).toFixed(2), currency: offerCurrency(offer) }
        })
        return [
          {
            rule: "two-prices",
            sources,
            scripts: [...new Set([...one.items, ...other.items].map(({ script }) => script))]
          }
        ]
      }
    }
  }
  return []
}

function articleFindings(articles: Scripted[]): Finding[] {
  const first = articles[0]
  if (!first) {
    return []
  }
  const sources = [{ source: first.source }]
  const scripts = [...new Set(articles.map(({ script }) => script))]
  const missing = (key: string) => !articles.some(({ node }) => has(node[key]))
  return (
    [
      ["article-no-image", "image"],
      ["article-no-author", "author"],
      ["article-no-date", "datePublished"]
    ] as const
  )
    .filter(([, key]) => missing(key))
    .map(([rule]) => ({ rule, sources, scripts }))
}

function storeFindings(stores: Scripted[], embed: Scripted | undefined): Finding[] {
  const findings: Finding[] = []
  for (const store of stores.filter(({ node }) => isLocalBusiness(node) && !has(node.address))) {
    findings.push({ rule: "local-business-no-address", sources: [{ source: store.source }], scripts: [store.script] })
  }
  if (!embed) {
    return findings
  }
  for (const store of stores.filter(({ node }) => describes(node))) {
    const conflicts = (
      [
        ["store-two-names", "name", (a: string, b: string) => a.toLowerCase() === b.toLowerCase()],
        ["store-two-emails", "email", (a: string, b: string) => a.toLowerCase() === b.toLowerCase()],
        ["store-two-phones", "telephone", samePhone]
      ] as const
    ).flatMap(([rule, key, same]) => {
      const theirs = text(store.node[key])
      const ours = text(embed.node[key])
      return theirs && ours && !same(theirs, ours)
        ? [
            {
              rule,
              sources: [
                { source: store.source, value: theirs },
                { source: embed.source, value: ours }
              ],
              scripts: [store.script, embed.script]
            }
          ]
        : []
    })
    findings.push(
      ...(conflicts.length > 0
        ? conflicts
        : [{ rule: "store-described-twice" as const, sources: [{ source: store.source }], scripts: [store.script] }])
    )
  }
  return findings
}

/** Whether a breadcrumb step gives its position, a name, and a link, which only the last step may leave out. */
function validStep(step: unknown, last: boolean) {
  if (!isNode(step)) {
    return false
  }
  const item = step.item
  const named = text(step.name) !== "" || (isNode(item) && text(item.name) !== "")
  const linked = text(item) !== "" || (isNode(item) && (text(item["@id"]) !== "" || text(item.url) !== ""))
  return Number.isInteger(Number(text(step.position))) && text(step.position) !== "" && named && (linked || last)
}

function breadcrumbFindings(trails: Scripted[]): Finding[] {
  return trails
    .filter(({ node }) => {
      const steps = list(node.itemListElement)
      return steps.length < 2 || steps.some((step, index) => !validStep(step, index === steps.length - 1))
    })
    .map(({ source, script }) => ({ rule: "invalid-breadcrumbs", sources: [{ source }], scripts: [script] }))
}

/** Every rule a page breaks, from its scripts. */
export function pageFindings(kind: PageKind, scripts: readonly PageScript[]): Finding[] {
  const findings: Finding[] = scripts.flatMap((script, index) =>
    script.error ? [{ rule: "unreadable-script", sources: [{ source: script.source }], scripts: [index] }] : []
  )
  const nodes: Scripted[] = scripts.flatMap((script, index) =>
    (script.nodes ?? []).map((node) => ({ node, script: index, source: script.source }))
  )
  const theirs = nodes.filter(({ source }) => source.kind !== "embed")
  const embed = nodes.find(({ source, node }) => source.kind === "embed" && isStore(node))

  if (kind === "product") {
    const products = theirs.filter(({ node }) => isProduct(node))
    const unreadable = scripts.some((script) => script.error && script.source.kind !== "embed")
    if (products.length === 0 && !unreadable) {
      findings.push({ rule: "no-product-markup", sources: [{ source: { kind: "theme" } }], scripts: [] })
    }
    findings.push(...productFindings(products))
  }
  if (kind === "article") {
    findings.push(...articleFindings(theirs.filter(({ node }) => isArticle(node))))
  }
  if (kind === "home") {
    findings.push(
      ...storeFindings(
        theirs.filter(({ node }) => isStore(node)),
        embed
      )
    )
  }
  findings.push(...breadcrumbFindings(theirs.filter(({ node }) => nodeTypes(node).includes("BreadcrumbList"))))
  return findings
}
