import {
  isNode,
  type JsonLdNode,
  list,
  nodeTypes,
  sourceKey,
  type PageKind,
  type PageScript,
  type ScriptSource
} from "./pageMarkup"
/**
 * The structured data checks: what a page's JSON-LD must give for Google's rich results, from Google's documentation
 * for product snippets, merchant listings, articles, organizations, local businesses and breadcrumbs, plus Merchant
 * Kit's own check that the store isn't described twice. Each rule has one ID, which findings, ignores and the Issues
 * page's words all key on. See docs/structured-data-issues.md.
 */
import {
  type CompareValues,
  compatibleIdentifiers,
  offerContext,
  propertyFindings,
  offerVariant
} from "./repeatedProperties"
import { articleTypes, organizationTypes, physicalTypes, productTypes } from "./schemaTypes"

/** Errors can prevent processing. Warnings flag missing details or overlapping sources to review. */
export type Severity = "error" | "warning" | "info"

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
  "duplicate-key": { severity: "error", features: [], fixIn: "code" },
  "matching-properties": { severity: "info", features: [], fixIn: "code" },
  "unresolved-organization": { severity: "warning", features: ["organization"], fixIn: "code" },
  "unresolved-return-policy": { severity: "warning", features: ["merchantListings"], fixIn: "code" },
  "unresolved-shipping": { severity: "warning", features: ["merchantListings"], fixIn: "code" },
  "conflicting-properties": { severity: "warning", features: [], fixIn: "code" },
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
  "listing-image-gap": { severity: "error", features: ["merchantListings"], fixIn: "code" },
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

export const isRuleId = (value: unknown): value is RuleId =>
  typeof value === "string" && Object.hasOwn(markupRules, value)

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

/** The key an issue groups its findings by: their sources, such as `app:judge-me-reviews+theme`. */
export const findingKey = (sources: readonly FindingSource[]) =>
  [...new Set(sources.map(({ source }) => sourceKey(source)))].sort().join("+")

export type Scripted = { node: JsonLdNode; script: number; source: ScriptSource }

const isProduct = (node: JsonLdNode) => nodeTypes(node).some((type) => productTypes.has(type))
const isArticle = (node: JsonLdNode) => nodeTypes(node).some((type) => articleTypes.has(type))
const isStore = (node: JsonLdNode) => nodeTypes(node).some((type) => organizationTypes.has(type))
/** A place customers visit: a LocalBusiness or one of its kinds, such as a Store, but not an online store. */
const isLocalBusiness = (node: JsonLdNode) => nodeTypes(node).some((type) => physicalTypes.has(type))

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
function offerPrice(offer: JsonLdNode) {
  // Never pair a member, former, time-limited or quantity price with another specification's currency.
  const direct = text(offer.price) || text(offer.lowPrice)
  const specs = direct
    ? []
    : list(offer.priceSpecification)
        .filter(isNode)
        .filter((spec) => !("priceType" in spec || "validForMemberTier" in spec) && text(spec.price))
  const publicSpecs = specs.filter(
    (spec) =>
      ![
        "eligibleQuantity",
        "eligibleTransactionVolume",
        "eligibleCustomerType",
        "validFrom",
        "validThrough",
        "referenceQuantity",
        "eligibleRegion",
        "ineligibleRegion"
      ].some((key) => key in spec)
  )
  // Scoped prices establish presence, but never a conflict with another publisher.
  const spec = publicSpecs[0] ?? specs[0]
  const comparable = Boolean(direct) || publicSpecs.length === 1
  const written = direct || text(spec?.price)
  const currency = text(spec?.priceCurrency) || text(offer.priceCurrency)
  if (!written) {
    return undefined
  }
  const amount = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(written) ? Number(written.replace(/,/g, "")) : Number.NaN
  return {
    node: spec ?? offer,
    field: direct && !text(offer.price) ? "lowPrice" : "price",
    written,
    currency,
    comparable,
    amount: Number.isFinite(amount) ? amount : undefined
  }
}

const offerCurrency = (offer: JsonLdNode) => offerPrice(offer)?.currency ?? ""

/** A product and its variants, each with its offers. A variant takes its group's name, image and brand. */
function productUnits(node: JsonLdNode): JsonLdNode[] {
  const variants = list(node.hasVariant).filter(isNode)
  if (variants.length === 0) {
    return [node]
  }
  return variants.map((variant) => ({
    name: node.name,
    brand: node.brand,
    ...variant,
    image: variant.image ?? node.image
  }))
}

const offersOf = (unit: JsonLdNode) => list(unit.offers).filter(isNode)

export const gtinKeys = ["gtin", "gtin8", "gtin12", "gtin13", "gtin14", "isbn"]
export function hasBarcodeValue(value: unknown) {
  return list(value).some((item) => {
    if (!isNode(item)) {
      return Boolean(text(item))
    }
    if (item["@type"] === "@json") {
      return false
    }
    const id = item["@id"]
    return (
      Boolean(text(item["@value"])) || (typeof id === "string" && /^https?:\/\/[^/]+\/01\/\d{14}(?:[/?#]|$)/.test(id))
    )
  })
}

const hasBarcode = (node: JsonLdNode) => gtinKeys.some((key) => hasBarcodeValue(node[key]))

/** A second listing can omit an existing barcode. Require the same variant URL and SKU before
 * treating it as evidence that the merchant already supplied the product data. */
function missingBarcode(primary: JsonLdNode[], catalog: Scripted[]) {
  const key = (offer: JsonLdNode, unit: JsonLdNode) => {
    const sku = text(offer.sku) || text(unit.sku)
    return sku && offerVariant(offer, unit) && typeof offer.url === "string" ? JSON.stringify([offer.url, sku]) : null
  }
  const missing = new Set<string>()
  for (const unit of primary) {
    if (hasBarcode(unit)) {
      continue
    }
    const offers = offersOf(unit)
    if (!offers.length) {
      return true
    }
    for (const offer of offers) {
      if (!hasBarcode(offer)) {
        const id = key(offer, unit)
        if (!id) {
          return true
        }
        missing.add(id)
      }
    }
  }
  if (!missing.size) {
    return false
  }
  for (const { node } of catalog) {
    for (const unit of productUnits(node)) {
      const unitHasBarcode = hasBarcode(unit)
      for (const offer of offersOf(unit)) {
        if (unitHasBarcode || hasBarcode(offer)) {
          const id = key(offer, unit)
          if (id) {
            missing.delete(id)
          }
        }
      }
    }
  }
  return missing.size > 0
}

/** Whether a rating gives its average and a count above zero, with the average on its scale. */
function validRating(rating: JsonLdNode) {
  const decimal = (value: unknown) => (/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text(value)) ? Number(value) : Number.NaN)
  const written = text(rating.ratingValue)
  const scaled = /^(\d+(?:\.\d+)?)\s*(?:%|\/\s*(\d+(?:\.\d+)?))$/.exec(written)
  const implied = scaled ? Number(scaled[2] ?? 100) : undefined
  const value = decimal(scaled?.[1] ?? written)
  const counts = [rating.ratingCount, rating.reviewCount].filter((count) => count !== undefined)
  const best = rating.bestRating === undefined ? (implied ?? 5) : decimal(rating.bestRating)
  const minimum = scaled ? 0 : 1
  const worst = rating.worstRating === undefined ? minimum : decimal(rating.worstRating)
  return (
    (implied === undefined || (implied > 0 && best === implied)) &&
    Number.isFinite(value) &&
    counts.length > 0 &&
    counts.every((count) => /^\d+$/.test(text(count)) && Number.isSafeInteger(Number(count)) && Number(count) > 0) &&
    Number.isFinite(best) &&
    Number.isFinite(worst) &&
    worst < best &&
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

function productFindings(products: Scripted[], compare?: CompareValues): Finding[] {
  const findings: Finding[] = []
  // A review widget can describe the same @id as a ProductGroup in a separate Product
  // script. Keep its rating diagnostics without treating it as a variant missing an offer.
  const namedIds = new Set<unknown>()
  const pricedIds = new Set<unknown>()
  for (const { node } of products) {
    const id = node["@id"]
    if (typeof id !== "string" || !id) {
      continue
    }
    if (text(node.name)) {
      namedIds.add(id)
    }
    if (productUnits(node).some((unit) => offersOf(unit).length)) {
      pricedIds.add(id)
    }
  }
  const catalog = products.filter(
    ({ node }) =>
      !(
        typeof node["@id"] === "string" &&
        pricedIds.has(node["@id"]) &&
        (has(node.aggregateRating) || has(node.review)) &&
        !has(node.offers) &&
        !has(node.hasVariant)
      )
  )
  const primary = catalog.find(({ source }) => source.kind === "theme") ?? catalog[0]
  if (!primary) {
    return findings
  }
  const primaryProducts = catalog.filter(({ source }) => sameSource(source, primary.source))
  const primaryUnits = primaryProducts.flatMap(({ node }) => productUnits(node))
  const primaryOffers = primaryUnits.flatMap(offersOf)
  const scriptsOf = (items: Scripted[]) => [...new Set(items.map(({ script }) => script))]
  const fromPrimary = (rule: RuleId, values: Omit<FindingSource, "source"> = {}): Finding => ({
    rule,
    sources: [{ source: primary.source, ...values }],
    scripts: scriptsOf(primaryProducts)
  })

  for (const item of products) {
    if (!text(item.node.name) && !namedIds.has(item.node["@id"])) {
      findings.push({ rule: "no-name", sources: [{ source: item.source }], scripts: [item.script] })
    }
    const ratings = [item.node, ...list(item.node.hasVariant).filter(isNode)].flatMap((n) => list(n.aggregateRating))
    if (ratings.some((rating) => !isNode(rating) || !validRating(rating))) {
      findings.push({ rule: "invalid-rating", sources: [{ source: item.source }], scripts: [item.script] })
    }
  }

  const allNodes = products.flatMap(({ node }) => [node, ...productUnits(node)])
  if (!allNodes.some((node) => has(node.image))) {
    findings.push(fromPrimary("no-image"))
  } else {
    // Only compare actual listings. Review fragments need no offer or separate image.
    // An image can complete a split node with the same ID, never an unrelated offer.
    const imageIds = new Set(
      allNodes
        .filter((node) => has(node.image))
        .map((node) => node["@id"])
        .filter(Boolean)
    )
    const listings = catalog.flatMap((item) =>
      productUnits(item.node)
        .filter((unit) => offersOf(unit).length)
        .map((unit) => ({ item, pictured: has(unit.image) || imageIds.has(unit["@id"]) }))
    )
    const gaps = listings.filter(({ pictured }) => !pictured).map(({ item }) => item)
    if (gaps.length && gaps.length < listings.length) {
      findings.push({
        rule: "listing-image-gap",
        sources: uniqueSources(gaps).map((source) => ({ source })),
        scripts: scriptsOf(gaps)
      })
    }
  }
  if (!allNodes.some((node) => has(node.brand))) {
    findings.push(fromPrimary("no-brand"))
  }
  if (missingBarcode(primaryUnits, catalog)) {
    findings.push(fromPrimary("no-barcode"))
  }
  if (
    primaryUnits.some((unit) => offersOf(unit).length === 0) ||
    primaryOffers.some((offer) => offerPrice(offer)?.amount === undefined || (offerPrice(offer)?.amount ?? 0) < 0)
  ) {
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

  findings.push(...priceConflict(products, compare))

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

/** Compare only like offers. Unidentified variant sets must not create a conflict just by overlapping. */
function priceConflict(products: Scripted[], compare?: CompareValues): Finding[] {
  const bySource = [...new Set(products.map((item) => item.script))].flatMap((script) => {
    const items = products.filter((item) => item.script === script)
    const source = items[0]?.source
    if (!source) {
      return []
    }
    const units = items.flatMap(({ node }) => productUnits(node))
    const prices = units.flatMap((unit) =>
      offersOf(unit).flatMap((offer) => {
        const price = offerPrice(offer)
        const context = offerContext(offer, price?.currency)
        const variant = offerVariant(offer, unit)
        return variant === null ||
          price?.amount === undefined ||
          !price.comparable ||
          !context ||
          price.field === "lowPrice" ||
          nodeTypes(offer).includes("AggregateOffer")
          ? []
          : [
              {
                amount: price.amount,
                currency: price.currency,
                node: price.node,
                field: price.field,
                offer,
                unit,
                context,
                variant
              }
            ]
      })
    )
    // A range or an unidentified set cannot be compared to a single variant.
    // Index exact variant links to avoid a quadratic scan across large catalogs.
    const indexed = new Map<string, (typeof prices)[number] | null>()
    for (const price of prices) {
      if (!price.variant) {
        continue
      }
      const key = JSON.stringify([price.context, price.variant])
      indexed.set(key, indexed.has(key) ? null : price)
    }
    return [{ source, items, prices, indexed }]
  })
  const priced = bySource.filter(({ prices }) => prices.length > 0)
  const findings: Finding[] = []
  for (const [index, one] of priced.entries()) {
    for (const other of priced.slice(index + 1)) {
      const single = one.prices.length === 1 && other.prices.length === 1
      for (const first of one.prices) {
        const key = JSON.stringify([first.context, first.variant])
        if (!single && one.indexed.get(key) !== first) {
          continue
        }
        const second = single ? other.prices[0] : other.indexed.get(key)
        if (
          !second ||
          first.context !== second.context ||
          first.amount === second.amount ||
          (first.variant && second.variant && first.variant !== second.variant) ||
          !compatibleIdentifiers(first.unit, second.unit) ||
          !compatibleIdentifiers(first.offer, second.offer)
        ) {
          continue
        }
        const side = ({ node, field, variant, amount, currency }: typeof first) => ({
          node,
          field,
          variant,
          value: String(amount),
          currency
        })
        compare?.(side(first), side(second))
        if (findings.length) {
          continue
        }
        const sources = [first, second].map(({ amount, currency }, i) => ({
          source: i === 0 ? one.source : other.source,
          value: Number(amount.toFixed(2)) === amount ? amount.toFixed(2) : String(amount),
          currency
        }))
        findings.push({
          rule: "two-prices",
          sources,
          scripts: [...new Set([...one.items, ...other.items].map(({ script }) => script))]
        })
        if (!compare) {
          return findings
        }
      }
    }
  }
  return findings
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
    if (store.node["@id"] && embed.node["@id"] && store.node["@id"] !== embed.node["@id"]) {
      continue
    }
    if (store.node.url && embed.node.url && store.node.url !== embed.node.url && !store.node["@id"]) {
      continue
    }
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

/** Featured products can share the main section's source. Only exclude a different Shopify
 * handle when the checked product is positively identified. Keep variants and split references. */
function pageProducts(products: Scripted[], page?: URL) {
  if (!page || products.length < 2) {
    return products
  }
  const handle = (url: URL) => /\/products\/([^/]+)\/?$/.exec(url.pathname)?.[1]
  const current = handle(page)
  if (!current) {
    return products
  }
  const candidates = products.map((item) => {
    const url = item.node.url
    const link = typeof url === "string" && url.trim() && URL.canParse(url, page) ? new URL(url, page) : null
    return { item, product: link?.origin === page.origin ? handle(link) : undefined }
  })
  const main = candidates.filter(({ product }) => product === current)
  if (!main.length) {
    return products
  }
  const ids = new Set(
    main
      .flatMap(({ item }) => [item.node, ...productUnits(item.node)])
      .map((node) => node["@id"])
      .filter(Boolean)
  )
  return candidates.flatMap(({ item, product }) =>
    !product || product === current || ids.has(item.node["@id"]) ? [item] : []
  )
}

/** Every rule a page breaks, from its scripts. */
export function pageFindings(
  kind: PageKind,
  scripts: readonly PageScript[],
  inlineProduct?: JsonLdNode,
  page?: URL,
  compare?: CompareValues
): Finding[] {
  const findings: Finding[] = []
  for (const link of ["organization", "return-policy", "shipping"] as const) {
    const positions = scripts.flatMap((script, index) => (script.unresolved?.includes(link) ? [index] : []))
    if (positions.length) {
      findings.push({
        rule: `unresolved-${link}`,
        sources: positions.flatMap((index) => (scripts[index] ? [{ source: scripts[index].source }] : [])),
        scripts: positions
      })
    }
  }
  for (const [index, script] of scripts.entries()) {
    if (!script.error) {
      continue
    }
    const repeated = script.error.problem === "duplicate-key"
    const key = script.error.key
    const value = repeated && key && /^@?[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(key) ? key : undefined
    findings.push({
      rule: repeated ? "duplicate-key" : "unreadable-script",
      sources: [{ source: script.source, value }],
      scripts: [index]
    })
  }
  const nodes: Scripted[] = scripts.flatMap((script, index) =>
    (script.nodes ?? []).map((node) => ({ node, script: index, source: script.source }))
  )
  const theirs = nodes.filter(({ source }) => source.kind !== "embed")
  const embed = nodes.find(({ source, node }) => source.kind === "embed" && isStore(node))

  if (kind === "product") {
    const products = pageProducts(
      nodes.filter(({ node }) => isProduct(node)),
      page
    )
    const unreadable = scripts.some((script) => script.error && script.source.kind !== "embed")
    if (products.length === 0 && inlineProduct) {
      const checks = productFindings([{ node: inlineProduct, source: { kind: "unknown" }, script: 0 }])
      findings.push(...checks.map((check) => ({ ...check, scripts: [] })))
    } else if (products.length === 0 && !unreadable) {
      findings.push({ rule: "no-product-markup", sources: [{ source: { kind: "unknown" } }], scripts: [] })
    }
    findings.push(...productFindings(products, compare))
  }
  if (kind === "article") {
    findings.push(...articleFindings(nodes.filter(({ node }) => isArticle(node))))
  }
  if (kind === "home") {
    findings.push(
      ...storeFindings(
        theirs.filter(({ node }) => isStore(node)),
        embed
      )
    )
  }
  findings.push(...breadcrumbFindings(nodes.filter(({ node }) => nodeTypes(node).includes("BreadcrumbList"))))
  findings.push(
    ...propertyFindings(
      nodes,
      findings.find(({ rule }) => rule === "two-prices"),
      compare
    )
  )
  return findings
}
