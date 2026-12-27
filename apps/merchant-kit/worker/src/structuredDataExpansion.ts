import jsonld, { type JsonLdDocument, type Options } from "jsonld"
import { isNode, list, type JsonLdNode } from "../../shared/pageMarkup"

// jsonld 9 processes @nest against its parent context even when the term defines its own scope.
// Expand such terms as scoped properties, then fold their expanded properties into the parent.
const nested = "urn:merchant-kit:scoped-nest:"
function invalid(code: string): never {
  throw Object.assign(new Error(code), { details: { code } })
}

function prepareContext(value: unknown, direction: unknown, counter: { count: number }): unknown {
  for (const context of list(value)) {
    if (!isNode(context)) {
      continue
    }
    if ("@context" in context) {
      invalid("keyword redefinition")
    }
    if ("@direction" in context) {
      direction = context["@direction"]
    } else if (direction === "rtl" || direction === "ltr") {
      context["@direction"] = direction
    }
    for (const term of Object.values(context)) {
      if (!isNode(term) || !("@context" in term)) {
        continue
      }
      if (term["@id"] === "@nest") {
        term["@id"] = nested + counter.count++
      }
      prepareContext(term["@context"], direction, counter)
    }
  }
  return direction
}

function prepare(value: unknown, direction: unknown, counter: { count: number }) {
  if (Array.isArray(value)) {
    for (const item of value) {
      prepare(item, direction, counter)
    }
  } else if (isNode(value)) {
    if (value["@type"] === "@json") {
      return
    }
    const current = prepareContext(value["@context"], direction, counter)
    for (const [key, child] of Object.entries(value)) {
      if (key !== "@context") {
        prepare(child, current, counter)
      }
    }
  }
}

function fold(value: unknown, terms: Set<string>, depth = 0) {
  if (depth > 64) {
    invalid("nesting limit")
  }
  for (const node of list(value)) {
    if (!isNode(node)) {
      continue
    }
    if ("@value" in node) {
      if (Array.isArray(node["@type"])) {
        invalid("invalid typed value")
      }
      continue
    }
    for (const [key, children] of Object.entries(node)) {
      fold(children, terms, depth + 1)
      if (!terms.has(key)) {
        continue
      }
      delete node[key]
      for (const child of list(children)) {
        if (!isNode(child) || "@value" in child || "@list" in child) {
          invalid("invalid @nest value")
        }
        for (const [field, items] of Object.entries(child)) {
          if (!(field in node)) {
            node[field] = items
          } else if (Array.isArray(node[field]) && Array.isArray(items)) {
            node[field].push(...items)
          } else {
            invalid("colliding keywords")
          }
        }
      }
    }
  }
}

/** Input is a fresh, bounded JSON parse. The caller supplies the offline loader and page base. */
export async function expandDocument(input: JsonLdDocument, options: Options.Expand): Promise<JsonLdNode[]> {
  const counter = { count: 0 }
  if (JSON.stringify(input).includes(nested)) {
    invalid("reserved property")
  }
  prepare(input, undefined, counter)
  const result = await jsonld.expand(input, options)
  fold(result, new Set(Array.from({ length: counter.count }, (_, i) => nested + i)))
  return result.filter(isNode)
}
