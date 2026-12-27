import { it, expect } from "vitest"
import { compareFeed } from "../admin/src/structured-data/feedComparison"
import { coverageReport } from "../worker/src/structuredDataCoverage"
const url = new URL("https://shop.example/products/shirt")
const link = url.href + "?variant=42"
const offer = {
  "@type": "Offer",
  url: link,
  price: 12,
  priceCurrency: "USD",
  itemCondition: "https://schema.org/NewCondition",
  availability: "https://schema.org/InStock"
}
async function inspect(offers: object) {
  const product = { "@context": "https://schema.org", "@type": "Product", name: "Shirt", gtin: "0123456789012", offers }
  const report = await coverageReport(
    '<script type="application/ld+json">' + JSON.stringify(product) + "</script>",
    url,
    "product"
  )
  if (!report.feed) {
    throw new Error("No feed")
  }
  return { ...report.feed, country: "US" }
}
const header = "id\tlink\tprice\tavailability\tcondition\tgtin\tcountry\n"
const row = ["A", link, "12.00 USD", "in_stock", "new", "0123456789012", "US"].join("\t")
it.each([
  { "@value": offer, "@type": "@json" },
  { ...offer, price: { "@value": 12, "@type": "@json" } },
  { ...offer, url: link + "#other" }
])("withholds comparisons for JSON literals and ambiguous offer URLs %#", async (offers) => {
  const feed = await inspect(offers)
  expect(compareFeed(feed, header + row)).toEqual([{ id: "A", differences: null }])
})

it.each([
  { "@context": "https://unavailable.example/context", "@type": "Thing" },
  "https://unavailable.example/document"
])("keeps valid script evidence without claiming a complete read %#", async (unreadable) => {
  const script = (value: unknown) => '<script type="application/ld+json">' + JSON.stringify(value) + "</script>"
  const product = script({ "@type": "Product", name: "Shirt", offers: offer })
  for (const [html, index] of [
    [script(unreadable) + product, 2],
    [product + script(unreadable), 1]
  ] as const) {
    const report = await coverageReport(html, url, "product")
    expect(report.incomplete).toBe(true)
    expect(report.feed).toBeUndefined()
    const fields = report.entities.find((entity) => entity.types.includes("Product"))?.fields
    expect(fields).toContainEqual(expect.objectContaining({ property: "name", status: "provided", scripts: [index] }))
    expect(fields).toContainEqual(expect.objectContaining({ property: "image", status: "unverified" }))
    expect(report.notices).toEqual([])
  }
})
it("compares a browser feed with the projected HTML graph and preserves GTIN zeros", async () => {
  const feed = await inspect(offer)
  expect(compareFeed(feed, header + row)).toEqual([{ id: "A", differences: [] }])
  expect(compareFeed(feed, header + row.replace("0123456789012", "123456789012"))).toEqual([
    { id: "A", differences: [] }
  ])
  expect(
    compareFeed(feed, header + ["B", link, "13 CAD", "backorder", "used", "012345678905", "US"].join("\t"))
  ).toEqual([{ id: "B", differences: ["price", "priceCurrency", "availability", "itemCondition", "gtin"] }])
  expect(compareFeed(feed, header + row.replace("shirt", "pants"))).toEqual([])
})
it.each([
  row.replace("42", "43"),
  row.replace("\tUS", "\tCA"),
  row.replace("12.00", "1e1"),
  row.replace("42", "42&x=2"),
  row + "\n" + row.replace(/^A/, "B")
])("does not confirm ambiguous rows %#", async (text) => {
  const rows = compareFeed(await inspect(offer), header + text)
  expect(rows?.map((r) => r.differences)).toEqual(text.split("\n").map(() => null))
})
it.each(
  [
    { ...offer, eligibleQuantity: { "@type": "QuantitativeValue", minValue: 2 } },
    [offer, { ...offer, price: 13 }],
    { ...offer, validFrom: "2030-01-01" }
  ].map((offers) => ({ offers }))
)("skips conditional and conflicting offers %#", async ({ offers }) => {
  const feed = await inspect(offers)
  expect(compareFeed(feed, header + row)).toEqual([{ id: "A", differences: null }])
})
it("compares a simple sale, withholds scheduled feed prices and rejects malformed files", async () => {
  const feed = await inspect(offer)
  expect(compareFeed(feed, header.trimEnd() + "\tsale_price\n" + row + "\t10 USD")).toEqual([
    { id: "A", differences: ["price"] }
  ])
  expect(
    compareFeed(feed, header.trimEnd() + "\tsale_price\tsale_price_effective_date\n" + row + "\t10 USD\tnow")
  ).toEqual([{ id: "A", differences: null }])
  for (const file of ["", header, header + row + "\n" + row, header + "A", header + row.replace("42", '"42"')]) {
    expect(compareFeed(feed, file)).toBeNull()
  }
})

it("reads a Merchant Center export including title quotes, market hints and a public sale", async () => {
  const current = { "@type": "UnitPriceSpecification", price: "12.00", priceCurrency: "USD" }
  const old = { ...current, priceType: "https://schema.org/StrikethroughPrice", price: 19 }
  const feed = { ...(await inspect({ ...offer, priceSpecification: [current, old] })), locale: "en-US" }
  const tracked =
    link + "&country=US&currency=USD&utm_medium=product_sync&utm_source=google&utm_content=sag_organic&utm_campaign=sag"
  const file =
    'title\tid\tlink\tprice\tsale price\tavailability\tlanguage\n"Glove ""Large"""\tA\t' +
    tracked +
    "\t19.00 USD\t12.00 USD\tin stock\ten"
  expect(compareFeed(feed, file)).toEqual([{ id: "A", differences: [] }])
  for (const changed of [
    file.replace("country=US", "country=CA"),
    file.replace("currency=USD", "currency=CAD"),
    file.replace("stock\ten", "stock\tfr"),
    file.replace("utm_source=google", "selling_plan=42")
  ]) {
    expect(compareFeed(feed, changed)).toEqual([{ id: "A", differences: null }])
  }
  for (const spec of [
    { ...current, price: 9 },
    { ...current, validForMemberTier: "vip" },
    { ...old, priceCurrency: "CAD" },
    { ...current, validFrom: "2026-01-01" }
  ]) {
    const uncertain = await inspect({ ...offer, priceSpecification: [spec] })
    expect(compareFeed(uncertain, header + row)).toEqual([{ id: "A", differences: null }])
  }
})
