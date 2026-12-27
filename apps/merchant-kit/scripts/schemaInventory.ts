import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { inventory, fingerprint, version, sha256 } from "../schema/inventory.ts"

const hash = (text: string) => createHash("sha256").update(text).digest("hex")
const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const many = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value])
function ids(value: unknown) {
  if (value === undefined) {
    return ""
  }
  return many(value)
    .map((v) => {
      const id = record(v) ? v["@id"] : v
      if (typeof id !== "string" || !id) {
        throw new Error("Invalid Schema.org identifier")
      }
      return id.replace(/^schema:/, "")
    })
    .sort()
    .join(",")
}

// Preserve the machine-readable contract and a digest of the definition, without copying release prose.
export function definitions(document: unknown) {
  if (
    !record(document) ||
    !record(document["@context"]) ||
    document["@context"].schema !== "https://schema.org/" ||
    !Array.isArray(document["@graph"])
  ) {
    throw new Error("Expected the Schema.org current HTTPS JSON-LD release")
  }
  const terms = new Map<string, string>()
  for (const node of document["@graph"]) {
    if (!record(node) || typeof node["@id"] !== "string") {
      throw new Error("Invalid vocabulary node")
    }
    if (!node["@id"].startsWith("schema:")) {
      continue
    }
    const name = ids(node["@id"])
    if (!/^\w+$/.test(name) || name === "__proto__" || terms.has(name) || !node["@type"]) {
      throw new Error("Invalid or repeated term " + name)
    }
    const signature = [
      "@type",
      "rdfs:subClassOf",
      "rdfs:subPropertyOf",
      "schema:domainIncludes",
      "schema:rangeIncludes",
      "schema:inverseOf",
      "schema:supersededBy",
      "schema:isPartOf"
    ].map((key) => ids(node[key]))
    terms.set(name, [...signature, hash(JSON.stringify(node["rdfs:comment"] ?? "")).slice(0, 16)].join("|"))
  }
  for (const required of ["Thing", "Product", "Organization", "hasVariant", "MemberProgram", "InStock"]) {
    if (!terms.has(required)) {
      throw new Error("Incomplete Schema.org release, missing " + required)
    }
  }
  return Object.fromEntries([...terms].sort(([a], [b]) => (a < b ? -1 : 1)))
}

export function changes(before: Record<string, string>, after: Record<string, string>) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort().flatMap((name) => {
    if (!Object.hasOwn(before, name)) {
      return ["Added " + name]
    }
    if (!Object.hasOwn(after, name)) {
      return ["Removed " + name]
    }
    const old = before[name].split("|")
    const fields = [
      "type",
      "parents",
      "parent properties",
      "domains",
      "ranges",
      "inverse",
      "replacement",
      "layer",
      "definition"
    ]
    const changed = after[name].split("|").flatMap((v, i) => (old[i] === v ? [] : [fields[i]]))
    return changed.length ? ["Changed " + name + " (" + changed.join(", ") + ")"] : []
  })
}

const file = (path: string) => new URL("../" + path, import.meta.url)
const runtime = file("shared/schemaTypes.ts")
const asset = file("extensions/storefront/assets/structured-data.js")
const read = (url: URL) => readFileSync(url, "utf8").replaceAll("\r\n", "\n")
function family(root: string) {
  const names = new Set([root])
  const children = Object.entries(inventory).map(([name, signature]) => {
    const [kind, parents, , , , , replacement] = signature.split("|")
    return { name, parents: parents.split(","), replacement, isClass: kind.split(",").includes("rdfs:Class") }
  })
  if (!children.some((child) => child.name === root && child.isClass && !child.replacement)) {
    throw new Error("Missing Schema.org root " + root)
  }
  for (const parent of names) {
    for (const child of children) {
      if (child.isClass && !child.replacement && child.parents.includes(parent)) {
        names.add(child.name)
      }
    }
  }
  return [...names].sort()
}
function generated() {
  if (hash(JSON.stringify([version, sha256, inventory])) !== fingerprint) {
    throw new Error("Schema.org inventory integrity check failed. Restore the pinned release before updating.")
  }
  const physical = family("LocalBusiness")
  const products = family("Product")
  const articles = family("Article")
  const videos = family("VideoObject")
  const media = family("MediaObject")
  // Scope a monetary value to the domain that declares the relationship.
  const domains = new Set([
    "MerchantReturnPolicy",
    "MerchantReturnPolicySeasonalOverride",
    "ShippingConditions",
    "OfferShippingDetails",
    "ShippingRateSettings",
    "MemberProgramTier"
  ])
  const moneyLinks = Object.entries(inventory)
    .flatMap(([name, signature]) => {
      const [kind, , , owners, ranges, , replacement] = signature.split("|")
      if (kind !== "rdf:Property" || replacement || !ranges.split(",").includes("MonetaryAmount")) {
        return []
      }
      return owners
        .split(",")
        .filter((owner) => domains.has(owner))
        .map((owner) => owner + "." + name)
    })
    .sort()
  const schemaValues = Object.entries(inventory)
    .filter(([, sig]) => !sig.startsWith("rdf:Property|") && !sig.split("|")[0].includes("rdfs:Class"))
    .map(([name]) => name)
  const sets = {
    physicalTypes: physical,
    organizationTypes: family("Organization").filter((name) => !physical.includes(name)),
    productTypes: products,
    articleTypes: articles,
    videoTypes: videos,
    mediaTypes: media,
    moneyLinks,
    schemaValues
  }
  const lines = [
    "// Generated by scripts/schemaInventory.ts after vocabulary review.",
    'import type { fingerprint } from "../schema/inventory"',
    "",
    'export const reviewedSchema: typeof fingerprint = "' + fingerprint + '"'
  ]
  for (const [key, names] of Object.entries(sets)) {
    if (key !== "organizationTypes" && names.length <= 3) {
      lines.push("export const " + key + " = new Set([" + names.map((v) => JSON.stringify(v)).join(", ") + "])")
      continue
    }
    lines.push("export const " + key + " = new Set([")
    if (key === "organizationTypes") {
      lines.push("  ...physicalTypes,")
    }
    lines.push(...names.map((name, i) => '  "' + name + '"' + (i === names.length - 1 ? "" : ",")), "])")
  }
  const guard = [
    "  // Generated Schema.org guards",
    ...Object.entries({ productKinds: products, articleKinds: articles, videoKinds: videos }).map(
      ([name, types]) =>
        "  const " +
        name +
        (types.length > 2 ? " =\n    " : " = ") +
        '"' +
        types.join(" ") +
        (types.length > 2 ? '".split(\n      " "\n    )' : '".split(" ")')
    ),
    "  // End Schema.org guards"
  ].join("\n")
  const body = read(asset)
  const pattern = / {2}\/\/ Generated Schema.org guards[\s\S]*? {2}\/\/ End Schema.org guards/
  if (!pattern.test(body)) {
    throw new Error("Missing storefront vocabulary guards")
  }
  return { types: lines.join("\n") + "\n", body: body.replace(pattern, guard) }
}

export function checkSchema() {
  const current = generated()
  if (read(runtime) !== current.types || read(asset) !== current.body) {
    throw new Error(
      "Schema.org support is stale. Review the inventory changes and run node scripts/schemaInventory.ts --accept-reviewed."
    )
  }
}

if (import.meta.main) {
  const [command, path] = process.argv.slice(2)
  if (command === "--accept-reviewed") {
    const current = generated()
    writeFileSync(runtime, current.types)
    writeFileSync(asset, current.body)
  } else if (command === "--compare" && path) {
    const diff = changes(inventory, definitions(JSON.parse(readFileSync(path, "utf8"))))
    for (const line of diff) {
      process.stdout.write(line + "\n")
    }
    if (diff.length) {
      process.exitCode = 1
    }
  } else if (!command) {
    checkSchema()
  } else {
    throw new Error("Expected --compare <release>, or --accept-reviewed")
  }
}
