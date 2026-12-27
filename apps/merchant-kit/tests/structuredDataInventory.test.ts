import { expect, it } from "vitest"
import { pageFindings } from "../shared/markupRules"
import { coverageReport } from "../worker/src/structuredDataCoverage"
import { storefrontGraph } from "../worker/src/structuredDataGraph"

const url = new URL("https://shop.example/products/shirt")
const script = (nodes: object) => '<script type="application/ld+json">' + JSON.stringify(nodes) + "</script>"
async function gaps(nodes: object) {
  const report = await coverageReport(script(nodes), url, "home")
  expect(report.incomplete).toBe(false)
  return report.entities
    .flatMap((e) => e.fields.filter((f) => f.status === "missing").map((f) => [e.types[0], f.property].join(".")))
    .sort()
}

it("distinguishes FAQ answers from community answers with the same ID in separate graphs", async () => {
  const question = { "@type": "Question", "@id": "#question", name: "When?" }
  const page = { mainEntity: { "@id": "#question" } }
  const report = await coverageReport(
    script([
      {
        "@id": "#community",
        "@graph": [
          { ...question, suggestedAnswer: { "@id": "#answer" } },
          { "@type": "Answer", "@id": "#answer", text: " " },
          { ...page, "@type": "QAPage" }
        ]
      },
      { "@id": "#faq", "@graph": [{ ...page, "@type": "FAQPage" }, question] }
    ]),
    url,
    "home"
  )
  expect(report.incomplete).toBe(true)
  const uncertain = report.entities.flatMap((entity) =>
    entity.fields.filter((field) => field.status === "unverified").map((field) => field.property)
  )
  expect(uncertain.sort()).toEqual(["acceptedAnswer", "answerCount", "text"])
  expect(report.entities.flatMap((entity) => entity.fields).some((field) => field.status === "missing")).toBe(false)
})

it("checks Q&A fields without requiring an accepted answer, or inventing answers for new questions", async () => {
  const question = { "@type": "Question", name: "When?", answerCount: 0 }
  const page = { "@type": "QAPage" }
  expect(await gaps(page)).toEqual(["QAPage.mainEntity"])
  expect(
    await gaps([
      { "@id": "#q", "@type": "Question" },
      { ...page, mainEntity: { "@id": "#q" } }
    ])
  ).toEqual(["Question.answerCount", "Question.name"])
  expect(await gaps({ ...page, mainEntity: question })).toEqual([])
  for (const field of ["suggestedAnswer", "acceptedAnswer"]) {
    expect(
      await gaps({ ...page, mainEntity: { ...question, answerCount: 1, [field]: { "@type": "Answer" } } })
    ).toEqual(["Answer.text"])
  }
  expect(await gaps([{ "@type": "Question" }, { "@type": "Answer" }])).toEqual([])
})

it("checks declared variation axes through group IDs, nested and inverse links", async () => {
  const group = {
    "@type": "ProductGroup",
    "@id": "#group",
    name: "Shirt",
    productGroupID: "s",
    variesBy: ["https://schema.org/color", "size", "https://other.example/material"]
  }
  const item = { "@type": "IndividualProduct", size: "M" }
  for (const nodes of [
    [group, { ...item, inProductGroupWithID: "s" }],
    [group, { ...item, isVariantOf: { "@id": "#group" } }],
    [{ ...group, hasVariant: item }]
  ]) {
    expect(await gaps(nodes)).toEqual(["IndividualProduct.color"])
  }
  expect(
    await gaps([
      group,
      { ...group, "@id": "#other" },
      { ...item, inProductGroupWithID: "s", name: "Shirt", image: "shirt.jpg" }
    ])
  ).toEqual(["ProductGroup.hasVariant", "ProductGroup.hasVariant"])
})
it("scopes identifiers, specification and measurement checks to their products", async () => {
  expect(
    await gaps([
      {
        "@type": "ProductModel",
        name: "Shirt",
        image: "shirt.jpg",
        sku: "ABC",
        offers: { "@type": "Offer", price: 10, priceCurrency: "USD", availability: "InStock" },
        weight: { "@type": "QuantitativeValue", value: 2 },
        additionalProperty: { "@type": "PropertyValue", propertyID: "finish" }
      },
      { "@type": "PropertyValue" },
      { "@type": "QuantitativeValue" }
    ])
  ).toEqual(["ProductModel.gtin", "PropertyValue.value", "QuantitativeValue.unitCode"])
})
it("distinguishes physical branches from online businesses and foreign type names", async () => {
  const nodes = [
    { "@type": "OnlineStore", name: "Web", location: { "@type": "Bakery", name: "Shop", address: { "@id": "#shop" } } },
    { "@id": "#shop", "@type": "PostalAddress", addressCountry: "US", addressLocality: "City" },
    { "@type": "https://other.example/Store" },
    { "@type": "Florist", name: "Flowers" }
  ]
  expect(await gaps(nodes)).toEqual(["Florist.address", "PostalAddress.streetAddress"])
  const graph = await storefrontGraph(script(nodes), url.href)
  expect(pageFindings("home", graph.scripts).map((f) => f.rule)).toEqual(["local-business-no-address"])
})
it("checks seasonal windows and return costs separately from excluded shipping", async () => {
  expect(
    await gaps([
      {
        "@type": "MerchantReturnPolicySeasonalOverride",
        startDate: "2026-12-01",
        returnPolicyCategory: "MerchantReturnFiniteReturnWindow",
        returnShippingFeesAmount: { "@type": "MonetaryAmount", value: 0 }
      },
      { "@type": "ShippingConditions", doesNotShip: true }
    ])
  ).toEqual([
    "MerchantReturnPolicySeasonalOverride.endDate",
    "MerchantReturnPolicySeasonalOverride.merchantReturnDays",
    "MonetaryAmount.currency",
    "ShippingConditions.shippingDestination"
  ])
})
it("checks only linked FAQ answers and breadcrumb steps alongside article and media subtypes", async () => {
  expect(
    await gaps([
      {
        "@type": "TechArticle",
        headline: "Title",
        datePublished: "2026-01-01",
        author: "Author",
        image: { "@type": "ImageObject", url: "image.jpg" },
        video: { "@type": "VideoObjectSnapshot", name: "Demo", thumbnailUrl: "poster.jpg" }
      },
      { "@type": "FAQPage", mainEntity: { "@type": "Question", name: "Why?", acceptedAnswer: { "@id": "#answer" } } },
      { "@id": "#answer", "@type": "Answer", text: " " },
      { "@type": "Answer" },
      { "@type": "ListItem" },
      { "@type": "BreadcrumbList", itemListElement: { "@type": "ListItem", name: "Last" } }
    ])
  ).toEqual(["Answer.text", "ListItem.position", "VideoObjectSnapshot.uploadDate"])
})
it("recognizes inverse tier membership and checks points only for points benefits", async () => {
  const tier = { "@type": "MemberProgramTier", name: "Gold", isTierOf: { "@id": "#club" } }
  expect(
    await gaps([
      { "@type": "MemberProgram", "@id": "#club", name: "Club", description: "Join" },
      { ...tier, hasTierBenefit: "https://schema.org/TierBenefitLoyaltyPoints" },
      { ...tier, name: "Silver", hasTierBenefit: "TierBenefitLoyaltyPrice" }
    ])
  ).toEqual(["MemberProgramTier.membershipPointsEarned"])
})

it("checks delivery ranges and linked offer prices without applying them to unrelated amounts", async () => {
  expect(
    await gaps([
      {
        "@type": "ShippingRateSettings",
        shippingDestination: { "@type": "DefinedRegion" },
        shippingRate: { "@type": "MonetaryAmount", value: 0 }
      },
      { "@type": "ShippingDeliveryTime", transitTime: { "@type": "QuantitativeValue", maxValue: 5 } },
      {
        "@type": "Offer",
        availability: "InStock",
        priceCurrency: "USD",
        priceSpecification: { "@type": "UnitPriceSpecification", price: 0 }
      },
      {
        "@type": "Offer",
        availability: "InStock",
        priceSpecification: { "@type": "UnitPriceSpecification", price: 5 }
      },
      { "@type": "UnitPriceSpecification" }
    ])
  ).toEqual([
    "DefinedRegion.addressCountry",
    "MonetaryAmount.currency",
    "QuantitativeValue.unitCode",
    "UnitPriceSpecification.priceCurrency"
  ])
})

it("checks ordered variants, measurements, opening hours and fees through linked subjects", async () => {
  expect(
    await gaps([
      {
        "@type": "ProductGroup",
        name: "Jacket",
        variesBy: { "@list": ["color"] },
        hasVariant: {
          "@list": [
            {
              "@type": "Product",
              hasMeasurement: { "@type": "QuantitativeValue", unitCode: "CMT" },
              hasEnergyConsumptionDetails: { "@type": "EnergyConsumptionDetails" }
            }
          ]
        }
      },
      {
        "@type": "Store",
        name: "Shop",
        address: "10 High Street",
        openingHoursSpecification: { "@type": "OpeningHoursSpecification", opens: "09:00" }
      },
      {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "US",
        returnPolicyCategory: "MerchantReturnUnlimitedWindow",
        itemDefectReturnShippingFeesAmount: { "@type": "MonetaryAmount", value: 0 }
      },
      {
        "@type": "MemberProgramTier",
        name: "Gold",
        hasTierBenefit: "TierBenefitLoyaltyPrice",
        hasTierRequirement: { "@type": "MonetaryAmount", minValue: 50 }
      },
      {
        "@type": "ShippingConditions",
        shippingDestination: "US",
        orderValue: { "@type": "MonetaryAmount", minValue: 0, currency: "USD" }
      },
      { "@type": "MonetaryAmount", minValue: 0 }
    ])
  ).toEqual([
    "EnergyConsumptionDetails.hasEnergyEfficiencyCategory",
    "MonetaryAmount.currency",
    "MonetaryAmount.currency",
    "OpeningHoursSpecification.closes",
    "Product.color",
    "QuantitativeValue.value"
  ])
})

it("agrees on ordered identifiers and GTIN links in the report and issues", async () => {
  for (const gtin of [{ "@id": "https://id.gs1.org/01/09506000134352" }, { "@list": ["09506000134352"] }]) {
    const product = {
      "@type": "Product",
      name: "Shirt",
      image: "shirt.jpg",
      gtin,
      offers: { "@type": "Offer", price: 10, priceCurrency: "USD", availability: "InStock" }
    }
    expect(await gaps(product)).toEqual([])
    const graph = await storefrontGraph(script(product), url.href)
    expect(pageFindings("product", graph.scripts).map((f) => f.rule)).not.toContain("no-barcode")
  }
})
