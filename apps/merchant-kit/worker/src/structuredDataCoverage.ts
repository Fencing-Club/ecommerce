import type { inventory } from "../../schema/inventory"
import { gtinKeys, hasBarcodeValue, pageFindings } from "../../shared/markupRules"
import { belowRegularPrice, decimal, productPath } from "../../shared/merchantListing"
import { isNode, list, readMarkup, safeEvidence, type JsonLdNode, type PageKind } from "../../shared/pageMarkup"
import { offerVariant, type ConflictSide, type CompareValues } from "../../shared/repeatedProperties"
import {
  articleTypes,
  organizationTypes,
  physicalTypes,
  productTypes,
  mediaTypes,
  videoTypes,
  moneyLinks,
  schemaValues
} from "../../shared/schemaTypes"
import type { CoverageReport, CoverageField, CoverageValue } from "../../shared/structuredDataCoverage"
import { storefrontGraph } from "./structuredDataGraph"

const local = (value: string) => value.replace(/^https?:\/\/schema\.org\//, "")
const displayId = (value: string) => (/^https?:\/\//i.test(value) ? safeEvidence(value).slice(0, 200) : "")
/** Keep the public Shopify variant selector only on the inspected product's own entity ID.
 * Never display other parameters, arbitrary fragments, user info or the query from a linked author. */
function entityLabel(id: string, url: URL, types: string[]) {
  if ((types.some((t) => productTypes.has(t)) || types.includes("Offer")) && /\/products\/[^/]+$/.test(url.pathname)) {
    const prefix = url.origin + url.pathname
    if (id.startsWith(prefix) && /^\?variant=\d{1,22}(?:#(?:product|offer))?$/.test(id.slice(prefix.length))) {
      return displayId(prefix) + id.slice(prefix.length)
    }
  }
  return displayId(id)
}
const scalar = (value: unknown) =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? safeEvidence(String(value)).slice(0, 200)
    : ""
const summary = (value: unknown): string => {
  if (!isNode(value)) {
    return scalar(value)
  }
  if (value["@type"] === "@json") {
    return ""
  }
  if (typeof value["@id"] === "string") {
    return displayId(value["@id"])
  }
  return scalar(value["@value"]) || list(value["@type"]).map(scalar).map(local).join(", ")
}
type Vocabulary = typeof inventory
type TermsOfKind<Kind extends string> = {
  [Name in keyof Vocabulary]: Vocabulary[Name] extends `${Kind}${string}` ? Name : never
}[keyof Vocabulary]
// Public evidence is intentionally narrower than recognition. Never expose arbitrary literals.
const productEvidence = new Set<string>([
  "additionalProperty",
  "asin",
  "category",
  "countryOfOrigin",
  "depth",
  "hasCertification",
  "hasDigitalProductPassport",
  "hasEnergyConsumptionDetails",
  "hasGS1DigitalLink",
  "hasMeasurement",
  "height",
  "isAccessoryOrSparePartFor",
  "isConsumableFor",
  "isOftenBoughtWith",
  "isRelatedTo",
  "isSimilarTo",
  "isVariantOf",
  "manufacturer",
  "model",
  "nsn",
  "productID",
  "weight",
  "width"
] satisfies TermsOfKind<"rdf:Property">[])
const publicEvidence = new Set<string>([
  "aggregateRating",
  "applicableCountry",
  "availability",
  "bestRating",
  "brand",
  "certificationStatus",
  "color",
  "contentUrl",
  "customerRemorseReturnFees",
  "customerRemorseReturnLabelSource",
  "dateModified",
  "datePublished",
  "deliveryTime",
  "doesNotShip",
  "duration",
  "embedUrl",
  "endOffset",
  "energyEfficiencyScaleMax",
  "energyEfficiencyScaleMin",
  "fulfillmentType",
  "gtin",
  "gtin12",
  "gtin13",
  "gtin14",
  "gtin8",
  "handlingTime",
  "hasEnergyEfficiencyCategory",
  "hasMemberProgram",
  "hasMerchantReturnPolicy",
  "hasShippingService",
  "hasTierBenefit",
  "hasTierRequirement",
  "hasTiers",
  "hasVariant",
  "headline",
  "highPrice",
  "image",
  "inProductGroupWithID",
  "isTierOf",
  "isbn",
  "itemCondition",
  "itemDefectReturnFees",
  "itemDefectReturnLabelSource",
  "itemListElement",
  "lowPrice",
  "material",
  "membershipPointsEarned",
  "merchantReturnDays",
  "merchantReturnLink",
  "mpn",
  "name",
  "offers",
  "orderValue",
  "pattern",
  "position",
  "price",
  "priceCurrency",
  "priceType",
  "productGroupID",
  "ratingCount",
  "ratingValue",
  "refundType",
  "returnFees",
  "returnLabelSource",
  "returnMethod",
  "returnPolicyCategory",
  "returnPolicyCountry",
  "returnPolicySeasonalOverride",
  "returnShippingFeesAmount",
  "reviewCount",
  "shippingConditions",
  "shippingDestination",
  "shippingOrigin",
  "shippingRate",
  "shippingSettingsLink",
  "size",
  "sizeGroup",
  "sizeSystem",
  "sku",
  "startOffset",
  "thumbnailUrl",
  "transitTime",
  "unitCode",
  "uploadDate",
  "url",
  "validForMemberTier",
  "variesBy",
  "worstRating"
] satisfies TermsOfKind<"rdf:Property">[])
// Google uses an action input alongside Schema.org properties.
const expected = new Map<string, string[]>([
  ["Product", ["name", "image"]],
  ["ProductGroup", ["name", "hasVariant"]],
  ["Offer", ["price", "priceCurrency", "availability"]],
  ["AggregateRating", ["ratingValue"]],
  ["Article", ["headline", "datePublished", "author", "image"]],
  ["GeoCoordinates", ["latitude", "longitude"]],
  ["MerchantReturnPolicySeasonalOverride", ["startDate", "endDate", "returnPolicyCategory"]],
  ["ShippingConditions", ["shippingDestination"]],
  ["Clip", ["name", "startOffset", "url"]],
  ["SeekToAction", ["target", "startOffset-input"]],
  ["MemberProgram", ["name", "description", "hasTiers"]],
  ["MemberProgramTier", ["name", "hasTierBenefit"]],
  ["FAQPage", ["mainEntity"]],
  ["QAPage", ["mainEntity"]],
  ["Question", ["name", "acceptedAnswer"]],
  ["Answer", ["text"]],
  ["BreadcrumbList", ["itemListElement"]],
  ["VideoObject", ["name", "thumbnailUrl", "uploadDate"]],
  ["Review", ["author", "reviewRating"]],
  ["ShippingService", ["shippingConditions"]],
  ["AggregateOffer", ["lowPrice", "priceCurrency"]],
  ["OfferShippingDetails", ["shippingDestination", "shippingRate", "deliveryTime"]],
  ["MerchantReturnPolicy", ["applicableCountry", "returnPolicyCategory"]]
] satisfies [TermsOfKind<"rdfs:Class">, (TermsOfKind<"rdf:Property"> | "startOffset-input")[]][])

const priceFields = new Set(["@type", "price", "priceCurrency", "priceType"])

/** A crossed-out price is a reference, never a second active price. Withhold tiers and special terms. */
function publicPrice(offer: JsonLdNode) {
  const prices = list(offer.priceSpecification)
  if (!prices.length) {
    return scalar(offer.price)
  }
  const amount = (value: unknown) => {
    const price = scalar(value)
    return /^\d{1,12}(?:\.\d{1,6})?$/.test(price) ? price : ""
  }
  let current = amount(offer.price)
  let original = ""
  let active = false
  if ("price" in offer && !current) {
    return ""
  }
  for (const spec of prices) {
    if (
      !isNode(spec) ||
      spec["@type"] !== "UnitPriceSpecification" ||
      Object.keys(spec).some((key) => !priceFields.has(key)) ||
      spec.priceCurrency !== offer.priceCurrency
    ) {
      return ""
    }
    const price = amount(spec.price)
    if (!price) {
      return ""
    }
    if (!original && local(scalar(spec.priceType)) === "StrikethroughPrice") {
      original = price
    } else if (!active && !("priceType" in spec) && (!current || decimal(price) === decimal(current))) {
      current = price
      active = true
    } else {
      return ""
    }
  }
  return original && !belowRegularPrice(current, original) ? "" : current
}

function feedOffers(graph: Awaited<ReturnType<typeof storefrontGraph>>, url: URL) {
  return graph.scripts
    .flatMap((script) => script.nodes ?? [])
    .filter((node) => list(node["@type"]).some((type) => type === "Product" || type === "ProductGroup"))
    .flatMap((node) => {
      const units = node.hasVariant ? list(node.hasVariant).filter(isNode) : [node]
      return units.flatMap((unit) =>
        list(unit.offers)
          .filter(isNode)
          .flatMap((offer) => {
            if (offer["@type"] !== "Offer" || typeof offer.url !== "string" || !URL.canParse(offer.url, url)) {
              return []
            }
            const link = new URL(offer.url, url)
            const variant = link.searchParams.get("variant") ?? ""
            if (
              offerVariant(offer, unit) !== variant ||
              link.origin !== url.origin ||
              productPath(link.pathname) !== productPath(url.pathname) ||
              link.hash ||
              !/^\d+$/.test(variant) ||
              [...link.searchParams].length !== 1 ||
              link.username ||
              link.password
            ) {
              return []
            }
            if (
              [
                "eligibleRegion",
                "ineligibleRegion",
                "eligibleQuantity",
                "validForMemberTier",
                "priceType",
                "validFrom",
                "validThrough",
                "priceValidUntil",
                "availabilityStarts",
                "availabilityEnds",
                "eligibleCustomerType",
                "eligibleTransactionVolume",
                "businessFunction"
              ].some((key) => key in offer)
            ) {
              return [{ variant, price: "", currency: "", condition: "", availability: "", gtin: "" }]
            }
            return [
              {
                variant,
                price: publicPrice(offer),
                currency: scalar(offer.priceCurrency),
                availability: local(scalar(offer.availability)),
                condition: local(scalar(offer.itemCondition)),
                gtin: scalar(unit.gtin ?? unit.gtin8 ?? unit.gtin12 ?? unit.gtin13 ?? unit.gtin14)
              }
            ]
          })
      )
    })
}

type Graph = Awaited<ReturnType<typeof storefrontGraph>>
type Entry = Graph["observations"][number]
const entityTypes = (entries: Entry[]) => [
  ...new Set(entries.filter((e) => e.property === "@type").flatMap((e) => list(e.value).map(scalar).map(local)))
]
const variantDimensions = ["color", "size", "material", "pattern"]
// JSON-LD lists retain order, but their members carry the subject identities.
function members(value: unknown) {
  return list(value).flatMap((v) => (isNode(v) && "@list" in v ? list(v["@list"]) : [v]))
}
const observedBarcode = (value: unknown) => hasBarcodeValue(members(value))

// Scope alternative requirements to the actual relationship. A shipping rate and a discount
// can both be MonetaryAmount nodes, but only one describes the cost of delivery.
function relationships(graph: Graph, groups: Map<string, Entry[]>) {
  const roles = new Map<string, Set<string>>()
  function mark(key: string, role: string) {
    const set = roles.get(key) ?? new Set<string>()
    set.add(role)
    roles.set(key, set)
  }
  const parentIds = new Map<string, string | null>()
  const dimensions = new Map<string, Set<string>>()
  const identifiers = (entries: Entry[], property: string) =>
    entries
      .filter((e) => local(e.property) === property)
      .flatMap((e) => members(e.value))
      .flatMap((v) => {
        if (!isNode(v)) {
          return []
        }
        const id = v["@value"] ?? v["@id"]
        return typeof id === "string" && id.trim() ? [id] : []
      })
  function link(parent: string, variant: string) {
    mark(parent, "variantParent")
    mark(variant, "variant")
    for (const field of dimensions.get(parent) ?? []) {
      mark(variant, field)
    }
  }
  const barcodes = new Set<string>()
  for (const [key, entries] of groups) {
    const types = entityTypes(entries)
    // A question may precede its page, or share an ID with one in another named graph.
    if (types.includes("FAQPage") || types.includes("QAPage")) {
      for (const entry of entries) {
        if (local(entry.property) !== "mainEntity") {
          continue
        }
        for (const raw of members(entry.value)) {
          const id = isNode(raw) && graph.subjects.get(raw)
          if (id) {
            mark(JSON.stringify([entry.graph, id]), types.includes("FAQPage") ? "faqQuestion" : "qaQuestion")
          }
        }
      }
    }
    if (types.includes("ProductGroup")) {
      for (const id of identifiers(entries, "productGroupID")) {
        const scoped = JSON.stringify([entries[0]?.graph, id])
        parentIds.set(scoped, parentIds.has(scoped) && parentIds.get(scoped) !== key ? null : key)
      }
      dimensions.set(
        key,
        new Set(
          identifiers(entries, "variesBy")
            .map(local)
            .filter((field) => variantDimensions.includes(field))
        )
      )
    }
    if (entries.some((e) => gtinKeys.includes(local(e.property)) && observedBarcode(e.value))) {
      barcodes.add(key)
    }
  }
  for (const [key, entries] of groups) {
    const types = entityTypes(entries)
    const hasCurrency = entries.some((e) => local(e.property) === "priceCurrency")
    const product = types.some((t) => productTypes.has(t)) && !types.includes("ProductGroup")
    if (product) {
      for (const id of identifiers(entries, "inProductGroupWithID")) {
        const parent = parentIds.get(JSON.stringify([entries[0]?.graph, id]))
        if (parent) {
          link(parent, key)
        }
      }
    }
    for (const { property, value, graph: scope } of entries) {
      const relation = local(property)
      for (const raw of members(value)) {
        if (!isNode(raw)) {
          continue
        }
        const id = graph.subjects.get(raw)
        if (!id) {
          continue
        }
        const target = JSON.stringify([scope, id])
        if (relation === "offers" && product && !barcodes.has(key) && !barcodes.has(target)) {
          const offer = groups.get(target)
          if (offer?.length) {
            mark(key, "offerWithoutBarcode")
          } else {
            mark(key, "unresolvedOffer")
          }
        }
        if (relation === "hasMerchantReturnPolicy" && types.some((type) => organizationTypes.has(type))) {
          mark(target, "storePolicy")
        }
        if (relation === "hasMerchantReturnPolicy" && types.includes("Offer")) {
          mark(target, "offerPolicy")
        }
        if (relation === "isVariantOf" && product) {
          link(target, key)
        }
        if (relation === "hasVariant" && types.includes("ProductGroup")) {
          link(key, target)
        }
        if (relation === "priceSpecification" && types.includes("Offer")) {
          mark(target, "offerPrice")
          if (!hasCurrency) {
            mark(target, "needsCurrency")
          }
        }
        if (
          ["handlingTime", "transitTime"].includes(relation) &&
          types.some((t) =>
            ["ShippingDeliveryTime", "ShippingConditions", "ShippingService", "DeliveryTimeSettings"].includes(t)
          )
        ) {
          mark(target, "measurement")
        }
        if (relation === "isTierOf" && types.includes("MemberProgramTier")) {
          mark(target, "programWithTier")
        }
        if (
          types.includes("Question") &&
          ((relation === "acceptedAnswer" && roles.get(key)?.has("faqQuestion")) ||
            (roles.get(key)?.has("qaQuestion") && ["acceptedAnswer", "suggestedAnswer"].includes(relation)))
        ) {
          mark(target, "pageAnswer")
        }
        if (relation === "itemListElement" && types.includes("BreadcrumbList")) {
          mark(target, "breadcrumb")
        }
        if (relation === "address" && types.some((t) => physicalTypes.has(t))) {
          mark(target, "physicalAddress")
        }
        if (
          relation === "additionalProperty" &&
          (product || types.includes("Offer") || types.includes("ProductGroup"))
        ) {
          mark(target, "specification")
        }
        if (
          (["weight", "height", "depth", "width", "size", "hasMeasurement"].includes(relation) &&
            (product || types.includes("ProductGroup"))) ||
          (relation === "hasMeasurement" &&
            types.some((t) => ["Offer", "Certification", "SizeSpecification"].includes(t))) ||
          (relation === "suggestedMeasurement" && types.includes("SizeSpecification")) ||
          (relation === "duration" && types.includes("ServicePeriod"))
        ) {
          mark(target, "measurement")
        }
        if (types.some((type) => moneyLinks.has(type + "." + relation))) {
          mark(target, "amount")
        }
        if (
          types.some((t) => physicalTypes.has(t)) &&
          ["openingHoursSpecification", "specialOpeningHoursSpecification"].includes(relation)
        ) {
          mark(target, "businessHours")
        }

        if (
          (relation === "shippingDestination" || relation === "shippingOrigin" || relation === "shippingRate") &&
          types.some((t) =>
            ["ShippingConditions", "OfferShippingDetails", "ShippingRateSettings", "DeliveryTimeSettings"].includes(t)
          )
        ) {
          mark(target, relation)
        }
      }
    }
  }
  return roles
}

function expectedFields(type: string, fields: Map<string, CoverageField>, roles?: Set<string>) {
  if (roles?.has("offerPrice") && (type === "UnitPriceSpecification" || type === "PriceSpecification")) {
    const price = fields.has("minPrice") || fields.has("maxPrice") ? [] : ["price"]
    return roles.has("needsCurrency") ? [...price, "priceCurrency"] : price
  }
  if (type === "MemberProgram" && roles?.has("programWithTier")) {
    return ["name", "description"]
  }
  if (
    type === "MemberProgramTier" &&
    fields.get("hasTierBenefit")?.values.some((v) => local(v) === "TierBenefitLoyaltyPoints")
  ) {
    return ["name", "hasTierBenefit", "membershipPointsEarned"]
  }
  if (type === "Question") {
    if (roles?.has("qaQuestion")) {
      return ["name", "answerCount"]
    }
    if (!roles?.has("faqQuestion")) {
      return []
    }
  }
  if (type === "Answer" && !roles?.has("pageAnswer")) {
    return []
  }
  if (physicalTypes.has(type)) {
    return ["name", "address"]
  }
  if (organizationTypes.has(type)) {
    return ["name"]
  }
  if (articleTypes.has(type)) {
    return expected.get("Article") ?? []
  }
  if (type === "PostalAddress" && roles?.has("physicalAddress")) {
    return ["streetAddress", "addressLocality", "addressCountry"]
  }
  if (type === "OpeningHoursSpecification" && roles?.has("businessHours")) {
    if (fields.has("opens") || fields.has("closes")) {
      return ["opens", "closes"]
    }
    return []
  }
  if (type === "EnergyConsumptionDetails") {
    return ["hasEnergyEfficiencyCategory"]
  }
  if (type === "PropertyValue" && roles?.has("specification")) {
    return [
      fields.has("propertyID") ? "propertyID" : "name",
      ...(fields.has("minValue") || fields.has("maxValue") ? [] : ["value"])
    ]
  }
  if (type === "QuantitativeValue" && roles?.has("measurement")) {
    return [
      ...(fields.has("minValue") || fields.has("maxValue") ? [] : ["value"]),
      fields.has("unitText") ? "unitText" : "unitCode"
    ]
  }
  if (type === "ListItem" && roles?.has("breadcrumb")) {
    return fields.has("item") ? ["position"] : ["position", "name"]
  }
  if (videoTypes.has(type)) {
    return expected.get("VideoObject") ?? []
  }
  if (mediaTypes.has(type)) {
    return fields.has("url") || fields.has("embedUrl") || fields.has("text") ? [] : ["contentUrl"]
  }
  if (
    type === "MerchantReturnPolicySeasonalOverride" &&
    fields.get("returnPolicyCategory")?.values.some((v) => local(v) === "MerchantReturnFiniteReturnWindow")
  ) {
    return ["startDate", "endDate", "returnPolicyCategory", "merchantReturnDays"]
  }
  if (type === "MerchantReturnPolicy") {
    if (
      roles?.has("storePolicy") &&
      !roles.has("offerPolicy") &&
      fields.get("merchantReturnLink")?.values.some((value) => /^https?:\/\//.test(value) && URL.canParse(value)) &&
      !fields.has("returnPolicyCategory")
    ) {
      return []
    }
    if (fields.get("returnPolicyCategory")?.values.some((v) => local(v) === "MerchantReturnFiniteReturnWindow")) {
      return ["applicableCountry", "returnPolicyCategory", "merchantReturnDays"]
    }
  }
  if (
    type === "OfferShippingDetails" &&
    (fields.has("hasShippingService") || fields.get("doesNotShip")?.values.includes("true"))
  ) {
    return fields.has("hasShippingService") ? [] : ["shippingDestination"]
  }
  if (type === "DefinedRegion" && (roles?.has("shippingDestination") || roles?.has("shippingOrigin"))) {
    return ["addressCountry"]
  }
  if (type === "MonetaryAmount" && roles?.has("amount")) {
    return fields.has("maxValue") || fields.has("minValue") ? ["currency"] : ["currency", "value"]
  }
  if (type === "ProductGroup" && roles?.has("variantParent")) {
    return ["name"]
  }
  if (productTypes.has(type) && type !== "ProductGroup") {
    const base =
      roles?.has("variant") || fields.has("isVariantOf")
        ? [...(roles ?? [])].filter((r) => variantDimensions.includes(r))
        : (expected.get("Product") ?? [])
    return roles?.has("offerWithoutBarcode") || roles?.has("unresolvedOffer") ? [...base, "gtin"] : base
  }
  return expected.get(type) ?? []
}

const predicate = (entry: Entry) => JSON.stringify([entry.graph, entry.entity, local(entry.property)])
function comparable(before: Graph, after: Graph) {
  if (
    !before.complete ||
    !after.complete ||
    before.inline.size ||
    after.inline.size ||
    before.scripts.some((s) => s.error || s.supplement) ||
    after.scripts.some((s) => s.error) ||
    after.scripts.filter((s) => s.supplement).length > 1
  ) {
    return false
  }
  // A disappearing source is a change of evidence. Do not attribute its replacement as a repair.
  const remaining = after.scripts.filter((s) => !s.supplement)
  for (const script of before.scripts) {
    const index = remaining.findIndex(
      (s) => s.body === script.body && (s.source.kind === "embed") === (script.source.kind === "embed")
    )
    if (index === -1) {
      return false
    }
    remaining.splice(index, 1)
  }
  return true
}

/** The report is ephemeral. Keep nested subjects independent and never copy arbitrary literals into the admin. */
export async function coverageReport(
  html: string,
  url: URL,
  kind: PageKind,
  observation?: { source: string; markup: string },
  shop?: string
): Promise<CoverageReport> {
  const marketShop = kind === "product" ? shop : undefined
  const original = await storefrontGraph(
    observation?.source ?? html,
    url.href,
    true,
    observation ? undefined : marketShop
  )
  const candidate = observation ? await storefrontGraph(observation.markup, url.href, true) : undefined
  const rendered = candidate && comparable(original, candidate) ? candidate : undefined
  const graph = rendered ?? original
  const priorFields = new Set(original.observations.map(predicate))
  const incomplete = !graph.complete || graph.scripts.some((s) => s.error !== undefined)
  const result: CoverageReport = { path: url.pathname, incomplete, entities: [], notices: [] }
  const existing = [...original.scripts]
  result.sources = graph.scripts.map((s) => {
    const owner = s.source.kind === "embed" ? "merchant" : "external"
    const index = existing.findIndex(
      (prior) => prior.body === s.body && (prior.source.kind === "embed") === (owner === "merchant")
    )
    if (index !== -1) {
      existing.splice(index, 1)
    }
    const matches = original.scripts.filter((prior) => prior.body === s.body).length
    const ambiguous = matches > 0 && graph.scripts.filter((other) => other.body === s.body).length !== matches
    const stage = index >= 0 ? "original" : "added"
    return { owner, stage: ambiguous ? "unknown" : stage }
  })
  if (observation) {
    result.rendered = Boolean(rendered)
  }
  if (kind === "product" && !incomplete && !graph.inlineProduct) {
    // Browser snapshots omit executable scripts. Only the original server response can identify the market.
    const market = observation && marketShop ? readMarkup(html, marketShop).listingMarket : original.listingMarket
    result.feed = { url: url.href, ...market, offers: feedOffers(graph, url) }
  }
  const groups = new Map<string, typeof graph.observations>()
  for (const entry of graph.observations) {
    const key = JSON.stringify([entry.graph, entry.entity])
    const entries = groups.get(key) ?? []
    entries.push(entry)
    groups.set(key, entries)
  }
  const roles = relationships(graph, groups)
  for (const [group, entries] of groups) {
    const first = entries[0]
    if (!first) {
      continue
    }
    const types = entityTypes(entries)
    const privateSubject = graph.privateSubjects.has(first.entity)
    const fields = new Map<string, CoverageField>()
    for (const entry of entries) {
      const property = local(entry.property)
      if (list(entry.value).every((v) => isNode(v) && typeof v["@value"] === "string" && !v["@value"].trim())) {
        continue
      }
      if (gtinKeys.includes(property) && !observedBarcode(entry.value)) {
        continue
      }
      if (property === "@type" && entries.length > 1) {
        continue
      }
      const filled =
        rendered &&
        graph.scripts[entry.script]?.supplement &&
        !entry.entity.startsWith("_:") &&
        !entry.graph?.startsWith("_:") &&
        !priorFields.has(predicate(entry)) &&
        !list(entry.value).some((v) => isNode(v) && v["@type"] === "@json")
      const owned = filled ? "filled" : "unverified"
      const status = entry.source === "storefront" ? "provided" : owned
      const prior = fields.get(property)
      const field: CoverageField = prior ?? { property, values: [], status, scripts: [], overlap: false }
      if (entry.source !== "storefront") {
        field.merchantKit = true
      }
      const script = entry.script + 1
      if (!field.scripts.includes(script)) {
        field.scripts.push(script)
      }
      if (prior && (prior.status === "provided") !== (status === "provided")) {
        field.overlap = true
      }
      if (status === "provided" || (prior?.status === "filled" && status === "unverified")) {
        field.status = status
      }
      const showValue =
        (property !== "name" || types.length > 0) &&
        ((types.includes("MonetaryAmount") &&
          roles.get(group)?.has("amount") &&
          ["value", "currency", "maxValue", "minValue"].includes(property)) ||
          (types.includes("DefinedRegion") && roles.has(group) && property === "addressCountry") ||
          (types.some((t) => productTypes.has(t)) && productEvidence.has(property)) ||
          (roles.get(group)?.has("measurement") && /^(minValue|maxValue|value|unitText)$/.test(property)) ||
          (roles.get(group)?.has("specification") && property === "propertyID") ||
          publicEvidence.has(property))
      if (!privateSubject) {
        for (const raw of members(entry.value)) {
          if (isNode(raw) && typeof raw["@id"] === "string" && graph.privateSubjects.has(raw["@id"])) {
            continue
          }
          if (!showValue) {
            const id = isNode(raw) ? (raw["@id"] ?? raw["@value"]) : undefined
            if (typeof id !== "string" || !/^https?:\/\/schema\.org\//.test(id) || !schemaValues.has(local(id))) {
              continue
            }
          }
          const value = summary(raw)
          if (
            value &&
            !/^(mailto|tel|data|javascript):/i.test(value) &&
            !value.includes("?") &&
            !field.values.includes(value)
          ) {
            field.values.push(value)
          }
        }
      }
      fields.set(property, field)
    }
    for (const type of types) {
      for (const property of expectedFields(type, fields, roles.get(group))) {
        if (fields.has(property) && property !== "gtin") {
          continue
        }
        if ((property === "price" || property === "priceCurrency") && fields.has("priceSpecification")) {
          continue
        }
        fields.set(property, {
          property,
          values: [],
          scripts: [],
          overlap: false,
          status:
            incomplete ||
            graph.inline.has(property) ||
            (property === "gtin" &&
              (roles.get(group)?.has("unresolvedOffer") || gtinKeys.some((k) => graph.inline.has(k))))
              ? "unverified"
              : "missing"
        })
      }
    }
    result.entities.push({
      types,
      id: privateSubject ? "" : entityLabel(first.entity, url, types),
      fields: [...fields.values()]
    })
  }
  if (kind === "product" && !result.entities.some((entity) => entity.types.some((type) => productTypes.has(type)))) {
    const uncertain = incomplete || [...graph.inline].some((type) => productTypes.has(type))
    result.entities.push({
      types: ["Product"],
      id: "",
      fields: [
        { property: "@type", values: [], status: uncertain ? "unverified" : "missing", scripts: [], overlap: false }
      ]
    })
  }
  if (graph.inline.size) {
    result.entities.push({
      id: "",
      types: [],
      fields: [...graph.inline].map((property) => ({
        property,
        values: [],
        scripts: [],
        overlap: false,
        status: "unverified"
      }))
    })
  }
  if (graph.complete) {
    const comparisons = new Map<string, [CoverageValue, CoverageValue]>()
    const locate = ({ node, field, value, variant, currency: effective }: ConflictSide): CoverageValue | undefined => {
      const origin = graph.locations.get(node)
      const index = origin?.fields.get(field.replace(/^aggregateRating\./, ""))
      if (!origin || index === undefined || graph.privateSubjects.has(origin.entity)) {
        return
      }
      // Only public, typed scalar facts. Never include URL queries, reviewer data or arbitrary script text.
      if (field === "availability" ? !/^[A-Za-z]{1,40}$/.test(value) : !/^\d{1,22}(?:\.\d{1,12})?$/.test(value)) {
        return
      }
      const currency = effective ?? scalar(node.priceCurrency)
      // A resolved JSON-LD node can span blocks. The excerpt only includes fields observed in this block.
      const here = (key: string) => (origin.fields.get(key) === index ? node[key] : undefined)
      const kind = here("@type")
      const sku = here("sku")
      const raw = here(field.replace(/^aggregateRating\./, ""))
      const exact = typeof raw === "string" && /^\d{1,22}(?:\.\d{1,12})?$/.test(raw) && String(Number(raw)) === value
      const numeric = typeof raw === "number" && Number.isFinite(raw) && String(raw) === value
      return {
        excerpt: {
          type:
            typeof kind === "string" &&
            [
              "Offer",
              "AggregateOffer",
              "Product",
              "ProductGroup",
              "AggregateRating",
              "UnitPriceSpecification",
              "PriceSpecification"
            ].includes(kind)
              ? kind
              : undefined,
          sku: typeof sku === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(sku) ? sku : undefined,
          currency: here("priceCurrency") === currency && /^[A-Z]{3}$/.test(currency) ? currency : undefined,
          value: exact || numeric ? raw : value
        },
        script: index + 1,
        property: field,
        value,
        variant: /^\d{1,22}$/.test(variant) ? variant : undefined,
        currency: /^(price|lowPrice)$/.test(field) && /^[A-Z]{3}$/.test(currency) ? currency : undefined
      }
    }
    const compare: CompareValues = (a, b) => {
      const left = locate(a)
      const right = locate(b)
      if (!left || !right) {
        return
      }
      const key = JSON.stringify([left, right])
      if (comparisons.size < 25) {
        comparisons.set(key, [left, right])
      } else if (!comparisons.has(key)) {
        result.moreComparisons = true
      }
    }
    const findings = pageFindings(kind, graph.scripts, graph.inlineProduct, url, compare)
    if (comparisons.size) {
      result.comparisons = [...comparisons.values()].sort(([a], [b]) => priority(a.property) - priority(b.property))
    }
    for (const { rule, scripts, sources } of findings) {
      if (
        rule === "matching-properties" ||
        rule === "conflicting-properties" ||
        rule === "duplicate-key" ||
        rule === "two-prices"
      ) {
        result.notices.push({
          rule,
          // Product roots can reference fields in other scripts. Only the comparison knows their origins.
          scripts: rule === "duplicate-key" ? scripts.map((i) => i + 1) : [],
          fields: rule === "two-prices" ? [] : [...new Set(sources.map((s) => scalar(s.value)).filter(Boolean))]
        })
      }
    }
  }
  result.notices.sort((a, b) => Number(a.rule === "matching-properties") - Number(b.rule === "matching-properties"))
  return result
}

function priority(property: string) {
  if (property === "price" || property === "lowPrice") {
    return 0
  }
  if (property === "availability") {
    return 1
  }
  return property.startsWith("gtin") ? 2 : 3
}
