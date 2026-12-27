import type { JsonLdDocument } from "jsonld"
import {
  isNode,
  list,
  nodeTypes,
  readMarkup,
  type JsonLdNode,
  type PageScript,
  type StoreReference
} from "../../shared/pageMarkup"
import { articleTypes } from "../../shared/schemaTypes"
import { expandDocument } from "./structuredDataExpansion"

const schema = "https://schema.org/"
const schemaUrl = /^https?:\/\/schema\.org\/?$/
const term = (iri: string) => iri.replace(/^https?:\/\/schema\.org\//, "")
const context = {
  "@vocab": schema,
  schema,
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  xsd: "http://www.w3.org/2001/XMLSchema#"
}

/** No requests to URLs in merchant HTML. Never pass a string to expand as an input document. */
async function documentLoader(url: string) {
  if (!schemaUrl.test(url)) {
    throw new Error("Untrusted context")
  }
  return { documentUrl: url, document: { "@context": context } }
}

function isDocument(value: unknown): value is JsonLdDocument {
  return isNode(value) || (Array.isArray(value) && value.every(isNode))
}

type Observation = {
  script: number
  graph?: string
  source: "merchant-kit" | "storefront"
  entity: string
  property: string
  value: unknown
}

const storeLinks = new Map<string, StoreReference>([
  ["seller", "organization"],
  ["publisher", "organization"],
  ["author", "organization"],
  ["hasMerchantReturnPolicy", "return-policy"],
  ["hasShippingService", "shipping"]
])

/** Check only the local IDs shared with the embed. External identifiers can be defined on another site. */
function checkStoreLinks(scripts: PageScript[], observations: Observation[], url: string) {
  const root = new URL("/", url).href
  const defined = new Set(observations.filter((o) => o.property !== "@type").map((o) => o.entity))
  for (const entry of observations) {
    const target = storeLinks.get(term(entry.property))
    const script = scripts[entry.script]
    if (!target || !script || entry.source !== "storefront") {
      continue
    }
    const id = root + "#" + target
    if (defined.has(id) || !list(entry.value).some((v) => isNode(v) && v["@id"] === id)) {
      continue
    }
    script.unresolved ??= []
    if (!script.unresolved.includes(target)) {
      script.unresolved.push(target)
    }
  }
}

/** Preserve all expanded predicates, including extensions outside the commerce rules. Scoped to this read only. */
export async function storefrontGraph(html: string, url: string, trace = false, marketShop?: string) {
  // Keep resolved references tied to the script that declared each value, even after merging partial definitions.
  const subjects = new WeakMap<JsonLdNode, string>()
  const locations = new WeakMap<JsonLdNode, { entity: string; fields: Map<string, number> }>()
  const { scripts, inline, baseHref, inlineProduct, expectsStoreLinks, exceeded, listingMarket } = readMarkup(
    html,
    marketShop
  )
  const base = baseHref && URL.canParse(baseHref, url) ? new URL(baseHref, url).href : url
  const observations: Observation[] = []
  const privateSubjects = new Set<string>()
  const targets = new Map<string, JsonLdNode | null>()
  const scopes = new Map<string, string | undefined>()
  const publishers = new Map<string, Set<Observation["source"]>>()
  const roots = new Map<number, JsonLdNode[]>()
  let remaining = 16000
  let complete = true
  if (exceeded) {
    return { scripts, inline, observations, privateSubjects, subjects, locations, complete: false }
  }
  for (const [index, script] of scripts.entries()) {
    if (remaining <= 0) {
      complete = false
      break
    }
    if (script.error) {
      continue
    }
    const parsed: unknown = JSON.parse(script.body)
    if (!isDocument(parsed)) {
      complete = false
      continue
    }
    const source = script.source.kind === "embed" ? "merchant-kit" : "storefront"
    const entries: JsonLdNode[] = []
    const visit = (item: unknown, depth: number, root = false, graph?: string, privateRelation = false): unknown => {
      if (depth > 48 || --remaining < 0) {
        throw new Error("Graph limit")
      }
      if (Array.isArray(item)) {
        const values: unknown[] = item.map((v) => visit(v, depth + 1, false, graph, privateRelation))
        return values.length === 1 ? values[0] : values
      }
      if (!isNode(item)) {
        return item
      }
      if ("@value" in item) {
        // A JSON literal is opaque, even when it looks exactly like a nested Offer.
        // Preserve it on the observation, but keep it out of commerce checks.
        return item["@type"] === "@json" ? undefined : item["@value"]
      }
      if ("@list" in item) {
        return list(item["@list"]).map((v) => visit(v, depth + 1, false, graph, privateRelation))
      }
      const node: JsonLdNode = Object.create(null)
      const id = item["@id"]
      const entity = typeof id === "string" ? id : "_:" + index + ":" + remaining
      if (trace) {
        subjects.set(item, entity)
      }
      const types = list(item["@type"]).map((v) => (typeof v === "string" ? term(v) : ""))
      if (privateRelation || types.some((type) => /(?:Review|Person)$/.test(type))) {
        privateSubjects.add(entity)
      }
      if (typeof id === "string") {
        // The issue rules compare a single graph. Never join a reference across
        // named graphs, even when the writer and the subject identifier match.
        if (scopes.has(id) && scopes.get(id) !== graph) {
          complete = false
        }
        scopes.set(id, graph)
        node["@id"] = id
      }
      if (root && ("@type" in item || !("@graph" in item))) {
        entries.push(node)
      }
      const article = types.some((t) => articleTypes.has(t))
      for (const [key, value] of Object.entries(item)) {
        if (key === "@id") {
          continue
        }
        // Convert the reverse map into forward assertions on its subjects. A reversed
        // offer belongs to the referenced product, not to the surrounding offer.
        if (key === "@reverse" && isNode(value)) {
          node["@id"] = entity
          if (!entries.includes(node)) {
            entries.push(node)
          }
          for (const [predicate, subjects] of Object.entries(value)) {
            for (const subject of list(subjects)) {
              if (isNode(subject)) {
                visit(
                  { ...subject, [predicate]: [...list(subject[predicate]), { "@id": entity }] },
                  depth + 1,
                  true,
                  graph
                )
              }
            }
          }
          continue
        }
        if (key === "@graph" || key === "@included") {
          for (const child of list(value)) {
            visit(child, depth + 1, true, key === "@graph" && typeof id === "string" ? id : graph)
          }
          continue
        }
        const property = term(key)
        if (["__proto__", "prototype", "constructor"].includes(property)) {
          throw new Error("Unsafe property")
        }
        observations.push({ script: index, source, entity, property: key, value, graph })
        if (key === "@type") {
          const names = list(value)
            .filter((v): v is string => typeof v === "string")
            .map(term)
          node[key] = names.length === 1 ? names[0] : names
        } else {
          const storeCredit =
            property === "author" &&
            article &&
            list(value).every(
              (v) => isNode(v) && Object.keys(v).length === 1 && v["@id"] === new URL("/", url).href + "#organization"
            )
          const privateChild =
            !storeCredit && ["review", "reviews", "author", "creator", "contributor"].includes(property)
          const converted = visit(value, depth + 1, false, graph, privateChild)
          node[property] =
            isNode(converted) &&
            Object.keys(converted).length === 1 &&
            ["availability", "url", "itemCondition", "sameAs"].includes(property)
              ? converted["@id"]
              : converted
        }
      }
      if (trace) {
        locations.set(node, { entity, fields: new Map(Object.keys(node).map((key) => [key, index])) })
      }
      if (typeof node["@id"] === "string" && Object.keys(node).length > 1) {
        const id = node["@id"]
        const owners = publishers.get(id) ?? new Set()
        owners.add(source)
        publishers.set(id, owners)
        const other = targets.get(id)
        if (other === undefined) {
          targets.set(id, node)
        } else if (
          other &&
          Object.keys(node).every((k) => !(k in other) || JSON.stringify(node[k]) === JSON.stringify(other[k]))
        ) {
          const merged = { ...other, ...node }
          if (trace) {
            locations.set(merged, {
              entity,
              fields: new Map([...(locations.get(other)?.fields ?? []), ...(locations.get(node)?.fields ?? [])])
            })
          }
          targets.set(id, merged)
        } else {
          targets.set(id, null)
        }
      }
      return node
    }
    const start = observations.length
    try {
      // Limit input work before context processing, including content the processor might discard.
      const budget = (value: unknown, depth: number) => {
        if (depth > 60 || --remaining < 0) {
          throw new Error("Document limit")
        }
        if (isNode(value) || Array.isArray(value)) {
          for (const child of Object.values(value)) {
            budget(child, depth + 1)
          }
        }
      }
      budget(parsed, 0)
      const expanded = await expandDocument(parsed, {
        base,
        expandContext: context,
        documentLoader,
        keepFreeFloatingNodes: true
      })
      for (const item of expanded) {
        visit(item, 0, true)
      }
      roots.set(index, entries)
    } catch {
      // Keep independent scripts visible in Coverage even if this context can't be loaded.
      // Never publish a partially visited script or resolve across an incomplete page.
      observations.length = start
      complete = false
    }
  }
  if (complete) {
    // Keep distinct, competing typed declarations for duplicate checks. Join complementary
    // fragments only for a single publisher. Observations retain the original script indexes.
    const declarations = new Map<string, number>()
    for (const items of roots.values()) {
      for (const item of items) {
        const id = item["@id"]
        if (typeof id === "string" && item["@type"]) {
          declarations.set(id, (declarations.get(id) ?? 0) + 1)
        }
      }
    }
    const emitted = new Set<string>()
    for (const [index, items] of roots) {
      roots.set(
        index,
        items.flatMap((item) => {
          const id = item["@id"]
          if (typeof id !== "string" || publishers.get(id)?.size !== 1 || declarations.get(id) !== 1) {
            return [item]
          }
          const merged = targets.get(id)
          if (!merged) {
            return [item]
          }
          if (!item["@type"] || emitted.has(id)) {
            return []
          }
          emitted.add(id)
          return [merged]
        })
      )
    }
    const rootNodes = new Set([...roots.values()].flat())
    const resolving = new Set<JsonLdNode>()
    // Charge repeated references too. A tiny graph may otherwise serialize to millions of nodes.
    let projectedBytes = 0
    const nested = new Set<JsonLdNode>()
    const children = [
      "hasVariant",
      "offers",
      "priceSpecification",
      "aggregateRating",
      "itemListElement",
      "mainEntity",
      "hasMerchantReturnPolicy",
      "shippingDetails"
    ]
    // Resolve only unique definitions. Do not create cycles or join unrelated recommendation cards.
    const resolve = (node: JsonLdNode, depth: number, source: Observation["source"]) => {
      if (!complete) {
        return
      }
      if (resolving.has(node)) {
        complete = false
        return
      }
      for (const value of Object.values(node)) {
        if (typeof value === "string") {
          projectedBytes += value.length
        }
      }
      if (projectedBytes > 2000000) {
        complete = false
        return
      }
      if (depth > 12 || --remaining < 0) {
        complete = false
        return
      }
      resolving.add(node)

      for (const property of children) {
        if (!(property in node)) {
          continue
        }
        const values = list(node[property]).map((value) => {
          if (!isNode(value)) {
            return value
          }
          const id = value["@id"]
          if (typeof id === "string" && Object.keys(value).length === 1) {
            const owners = publishers.get(id)
            if (owners && (!owners.has(source) || owners.size !== 1)) {
              return value
            }
          }
          const target = typeof id === "string" && publishers.get(id)?.size === 1 ? targets.get(id) : value
          if (target === null) {
            complete = false
          }
          if (!target) {
            return value
          }
          if (property === "hasVariant" || property === "offers") {
            nested.add(target)
          }
          if (target === node) {
            complete = false
            return value
          }
          resolve(target, depth + 1, source)
          return target
        })
        node[property] = values.length === 1 ? values[0] : values
      }
      resolving.delete(node)
    }
    for (const [index, items] of roots) {
      for (const node of items) {
        resolve(node, 0, scripts[index]?.source.kind === "embed" ? "merchant-kit" : "storefront")
      }
    }
    if (!complete) {
      return { scripts, inline, observations, privateSubjects, subjects, locations, complete }
    }
    for (const [index, items] of roots) {
      const script: PageScript | undefined = scripts[index]
      if (!script?.nodes) {
        continue
      }
      const entities = new Set(items.filter((n) => !nested.has(n)))
      for (const node of entities) {
        if (nodeTypes(node).some((t) => t.endsWith("Page") || t === "WebPage")) {
          for (const main of list(node.mainEntity)) {
            if (isNode(main) && !nested.has(main) && !rootNodes.has(main)) {
              entities.add(main)
            }
          }
        }
      }
      script.nodes = [...entities]
    }
  }
  if (expectsStoreLinks && complete && !inline.size && !scripts.some((s) => s.error)) {
    checkStoreLinks(scripts, observations, url)
  }
  return { scripts, inline, observations, privateSubjects, subjects, locations, complete, inlineProduct, listingMarket }
}

/** Scope absence to one subject and a caller's known applicable fields. Never infer a gap from an incomplete read. */
export function propertyCoverage(graph: Awaited<ReturnType<typeof storefrontGraph>>, entity: string, property: string) {
  const evidence = graph.observations.filter((o) => o.entity === entity && term(o.property) === term(property))
  if (!graph.complete || graph.scripts.some((s) => s.error) || graph.inline.has(term(property))) {
    return "unverified"
  }
  if (evidence.some((o) => o.source === "storefront")) {
    return "provided"
  }
  return evidence.length ? "merchant-kit" : "missing"
}
