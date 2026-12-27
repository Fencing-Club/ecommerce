import { expect, it } from "vitest"
import { inventory, fingerprint } from "../schema/inventory"
import { changes, checkSchema, definitions } from "../scripts/schemaInventory"
import { readMarkup } from "../shared/pageMarkup"
import {
  reviewedSchema,
  physicalTypes,
  organizationTypes,
  articleTypes,
  mediaTypes,
  productTypes
} from "../shared/schemaTypes"
import { coverageReport } from "../worker/src/structuredDataCoverage"

const entries = Object.entries(inventory)
const classes = entries.filter(([, s]) => s.split("|")[0].includes("rdfs:Class")).map(([term]) => term)
const properties = entries.filter(([, s]) => s.startsWith("rdf:Property|")).map(([term]) => term)
const values = entries.filter(([term]) => !classes.includes(term) && !properties.includes(term)).map(([term]) => term)
const url = new URL("https://shop.example/")
async function report(node: object) {
  const result = await coverageReport(
    '<script type="application/ld+json">' + JSON.stringify({ "@context": "https://schema.org", ...node }) + "</script>",
    url,
    "page"
  )
  expect(result.incomplete).toBe(false)
  return result.entities
}

it("builds only with matching storefront and Worker vocabulary", () => {
  expect(reviewedSchema).toBe(fingerprint)
  checkSchema()
  for (const family of [physicalTypes, organizationTypes, articleTypes, mediaTypes, productTypes]) {
    expect([...family].filter((name) => !classes.includes(name))).toEqual([])
  }
})
it("reports changes to the contract independently of release order", () => {
  const nodes = ["Thing", "Product", "Organization", "hasVariant", "MemberProgram", "InStock"].map((name) => ({
    "@id": "schema:" + name,
    "@type": "rdfs:Class"
  }))
  const release = (graph: object[]) => definitions({ "@context": { schema: "https://schema.org/" }, "@graph": graph })
  const original = release([...nodes, { "@id": "schema:old", "@type": "rdf:Property" }])
  const next = release([
    ...nodes
      .toReversed()
      .map((n) => (n["@id"] === "schema:Product" ? { ...n, "rdfs:subClassOf": { "@id": "schema:Thing" } } : n)),
    { "@id": "schema:new", "@type": "rdf:Property" }
  ])
  expect(changes(original, next)).toEqual(["Changed Product (parents)", "Added new", "Removed old"])
  expect(() => release([])).toThrow("Incomplete")
  expect(() => release([...nodes, ...nodes])).toThrow("repeated")
})
it("recognizes every type and property in JSON-LD and marks inline evidence as uncertain", async () => {
  for (let i = 0; i < classes.length; i += 100) {
    const types = classes.slice(i, i + 100)
    const entities = await report({ "@type": types })
    expect(new Set(entities.flatMap((e) => e.types))).toEqual(new Set(types))
  }
  for (let i = 0; i < properties.length; i += 100) {
    const names = properties.slice(i, i + 100)
    const entities = await report(Object.fromEntries(names.map((name) => [name, "example"])))
    expect(
      new Set(entities.flatMap((e) => e.fields.filter((f) => f.status === "provided").map((f) => f.property)))
    ).toEqual(new Set(names))
  }
  const markup =
    '<div itemtype="' +
    classes.map((t) => "https://schema.org/" + t).join(" ") +
    '" itemprop="' +
    properties.join(" ") +
    '"></div>'
  expect(readMarkup(markup).inline).toEqual(new Set([...classes, ...properties]))
})
it("retains every vocabulary value IRI without disclosing neighboring literals or unknown identifiers", async () => {
  const links = values.map((term) => "https://schema.org/" + term)
  const entities = await report({
    additionalType: [...links.map((id) => ({ "@id": id })), "private", { "@id": "https://schema.org/NotAKnownValue" }]
  })
  expect(new Set(entities.flatMap((e) => e.fields.flatMap((f) => f.values)))).toEqual(new Set(links))
})
