import type { Finding, Scripted } from "./markupRules"
import { isNode, type JsonLdNode, list, nodeTypes, sourceKey } from "./pageMarkup"

const scalar = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "")

const numberText = (value: unknown) => {
  const raw = scalar(value)
  return raw && Number.isFinite(Number(raw)) ? String(Number(raw)) : ""
}

const identifiers = ["sku", "gtin", "gtin8", "gtin12", "gtin13", "gtin14", "productGroupID", "productID"]
const productFields = ["brand", "mpn", ...identifiers]
const ratingFields = ["ratingValue", "ratingCount", "reviewCount", "bestRating", "worstRating"]

/** Only compare concrete entities. A name alone never identifies a product, offer or location. */
function subjects(node: JsonLdNode, type: string) {
  const keys = type === "Product" || type === "ProductGroup" ? ["@id", "url", ...identifiers] : ["@id", "url"]
  return keys.flatMap((key) => {
    const value = scalar(node[key])
    if (!value || (key === "@id" && value.startsWith("_:")) || (key === "productGroupID" && type !== "ProductGroup")) {
      return []
    }
    return [JSON.stringify([type, key, value])]
  })
}

function facts(node: JsonLdNode, type: string) {
  const values = new Map<string, string>()
  const fields = type === "Product" || type === "ProductGroup" ? productFields : []
  for (const key of fields) {
    const raw = node[key]
    const value = scalar(key === "brand" && isNode(raw) ? raw.name : raw)
    if (value) {
      values.set(key, value)
    }
  }
  const rating = node.aggregateRating
  if (isNode(rating)) {
    for (const key of ratingFields) {
      const value = numberText(rating[key])
      if (value) {
        values.set("aggregateRating." + key, value)
      }
    }
  }
  if (type === "Offer") {
    const price = numberText(node.price)
    const availability = scalar(node.availability).replace(/^https?:\/\/schema\.org\//, "")
    if (price) {
      values.set("price", price)
    }
    if (availability) {
      values.set("availability", availability)
    }
  }
  return values
}

/** Keep separate markets, sellers, conditions and price windows out of each other's comparisons. */
export function offerContext(offer: JsonLdNode, currency = scalar(offer.priceCurrency)) {
  return (
    currency &&
    JSON.stringify([
      currency,
      offer.seller,
      offer.eligibleRegion,
      offer.ineligibleRegion,
      offer.validFrom,
      offer.validThrough,
      offer.priceValidUntil,
      offer.itemCondition,
      offer.businessFunction,
      offer.eligibleQuantity,
      offer.validForMemberTier,
      offer.eligibleCustomerType,
      offer.eligibleTransactionVolume,
      offer.priceType
    ])
  )
}

/** A Shopify variant may only be identified by its offer link. */
function variantKey(node: JsonLdNode) {
  const raw = scalar(node.url)
  if (!raw.includes("?")) {
    return ""
  }
  const variants = new URLSearchParams(raw.split("#")[0]?.split("?")[1]).getAll("variant")
  if (!variants.length) {
    return ""
  }
  return variants.length === 1 && variants[0] ? variants[0] : null
}

/** No comparison when a product and its offer disagree about the selected variant. */
export function offerVariant(node: JsonLdNode, parent?: JsonLdNode) {
  const own = variantKey(node)
  const inherited = parent ? variantKey(parent) : ""
  if (own === null || inherited === null || (own && inherited && own !== inherited)) {
    return null
  }
  return own || inherited
}

export function compatibleIdentifiers(one: JsonLdNode, other: JsonLdNode, except?: string) {
  if (one["@id"] && other["@id"] && one["@id"] !== other["@id"]) {
    return false
  }
  const oneVariant = variantKey(one)
  const otherVariant = variantKey(other)
  if (oneVariant === null || otherVariant === null || (oneVariant && otherVariant && oneVariant !== otherVariant)) {
    return false
  }
  return !identifiers.some((key) => {
    const a = scalar(one[key])
    const b = scalar(other[key])
    return key !== except && a && b && a !== b
  })
}

/** Scoped to a single Coverage read. Do not persist the nodes or their values. */
export type ConflictSide = { node: JsonLdNode; field: string; value: string; variant: string; currency?: string }
export type CompareValues = (left: ConflictSide, right: ConflictSide) => void

type Entry = Scripted & { variant: string; facts: Map<string, string>; prefix: string; parent?: JsonLdNode }
type Match = { left: Entry; right: Entry; same: Set<string>; different: Set<string>; scripts: Set<number> }

/**
 * Index each subject by its explicit identifiers. Compare against a representative rather than comparing every
 * pair of variants. Only controlled property paths enter the finding. Actual values stay in the script evidence.
 */
export function propertyFindings(
  nodes: readonly Scripted[],
  priceFinding?: Finding,
  compare?: CompareValues
): Finding[] {
  const pricePair = priceFinding?.sources
    .map(({ source }) => sourceKey(source))
    .sort()
    .join("+")
  const seen = new Map<string, Map<string, Entry>>()
  const matches = new Map<string, Match>()
  function visit(item: Scripted, type: string, ids: string[], parent?: JsonLdNode) {
    const prefix = parent ? "offers." : ""
    const context = type === "Offer" ? offerContext(item.node) : type
    if (!ids.length || !context) {
      return
    }
    const values = facts(item.node, type)
    if (!values.size) {
      return
    }
    const variant = offerVariant(item.node, parent)
    if (variant === null) {
      return
    }
    const right = { ...item, facts: values, prefix, parent, variant }
    for (const id of ids) {
      // A theme can supply the product identity while two later apps supply the rating.
      const bucket = id + context
      const writers = seen.get(bucket) ?? new Map<string, Entry>()
      seen.set(bucket, writers)
      for (const [field, value] of values) {
        const left = writers.get(field)
        if (!left) {
          writers.set(field, right)
          continue
        }
        // A mismatched barcode is itself evidence only when the exact subject is independently anchored.
        const barcode = field.startsWith("gtin") && item.node["@id"] && item.node["@id"] === left.node["@id"]
        if (
          (variant && left.variant && variant !== left.variant) ||
          !compatibleIdentifiers(left.node, item.node, barcode ? field : undefined) ||
          (parent && left.parent && !compatibleIdentifiers(left.parent, parent))
        ) {
          continue
        }
        const key = [sourceKey(left.source), sourceKey(item.source)].sort().join("+")
        const pair = matches.get(key) ?? {
          left,
          right,
          same: new Set<string>(),
          different: new Set<string>(),
          scripts: new Set<number>()
        }
        const before = left.facts.get(field)
        if (!before) {
          continue
        }
        const path = left.prefix === prefix ? prefix + field : field
        if (compare && before !== value && /^(price|availability|gtin\d*|aggregateRating\..+)$/.test(field)) {
          const side = (entry: Entry, raw: string) => {
            const rating = entry.node.aggregateRating
            const node = field.startsWith("aggregateRating.") && isNode(rating) ? rating : entry.node
            return {
              node,
              field,
              value: raw,
              variant: entry.variant
            }
          }
          compare(side(left, before), side(right, value))
        }
        if (field === "price" && key === pricePair && before !== value) {
          continue
        }
        const fields = before === value ? pair.same : pair.different
        fields.add(path)
        pair.scripts.add(left.script)
        pair.scripts.add(item.script)
        matches.set(key, pair)
      }
    }
  }

  function read(item: Scripted, variant = false) {
    const node = item.node
    const type = nodeTypes(node).find((name) =>
      ["Product", "ProductGroup", "Offer", "Organization", "OnlineStore", "LocalBusiness"].includes(name)
    )
    if (!type) {
      return
    }
    const ids = subjects(node, type)
    visit(item, type, ids)
    if (type !== "Product" && type !== "ProductGroup") {
      return
    }
    const offers = list(node.offers).filter(isNode)
    for (const offer of offers) {
      if (nodeTypes(offer).includes("AggregateOffer")) {
        continue
      }
      const offerIds = subjects(offer, "Offer")
      if (offers.length === 1 && !offerIds.length) {
        offerIds.push(...ids.map((id) => "offer:" + id))
      }
      visit({ ...item, node: offer }, "Offer", offerIds, node)
    }
    if (!variant) {
      for (const child of list(node.hasVariant).filter(isNode)) {
        read({ ...item, node: child }, true)
      }
    }
  }
  for (const item of nodes) {
    read(item)
  }
  const findings: Finding[] = []
  for (const [key, pair] of matches) {
    const { left, right, different, same, scripts } = pair
    const sources = sourceKey(left.source) === sourceKey(right.source) ? [left] : [left, right]
    // A conflict is the useful finding for this pair. Do not also count fields where the two agree.
    const fields = different.size ? different : same
    if (!different.size && (key === pricePair || [...fields].every((field) => identifiers.includes(field)))) {
      continue
    }
    const value = [...fields].sort().join(", ")
    findings.push({
      rule: different.size ? "conflicting-properties" : "matching-properties",
      sources: sources.map(({ source }) => ({ source, value })),
      scripts: [...scripts].sort((a, b) => a - b)
    })
  }
  return findings
}
