import { describe, expect, it } from "vitest"
import { embedCode, jsonLdNodes, otherStoreMarkup, productPolicyMarkup, themeName } from "../shared/storefrontCheck"

const script = (value: unknown, attributes = "") =>
  `<script type="application/ld+json"${attributes}>${typeof value === "string" ? value : JSON.stringify(value)}</script>`

const embed = script(
  {
    "@context": "https://schema.org",
    "@type": "OnlineStore",
    "@id": "https://shop.example/#organization",
    name: "Shop"
  },
  ' id="store-schema-publisher" data-store-schema="store-facts-v1"'
)

describe("reading a page's JSON-LD", () => {
  it("reads every script and graph, leaving out the embed's own and any that isn't JSON", () => {
    const html = [
      embed,
      script({ "@context": "https://schema.org", "@graph": [{ "@type": "WebSite" }, { "@type": "BreadcrumbList" }] }),
      script([{ "@type": "Product" }]),
      script("{ not json")
    ].join("\n")
    expect(jsonLdNodes(html).map((node) => node["@type"])).toEqual(["WebSite", "BreadcrumbList", "Product"])
  })

  it("gives the embed's own script laid out to read, and nothing when the embed is off", () => {
    expect(embedCode(`${script({ "@type": "WebSite" })}\n${embed}`)).toBe(
      JSON.stringify(
        {
          "@context": "https://schema.org",
          "@type": "OnlineStore",
          "@id": "https://shop.example/#organization",
          name: "Shop"
        },
        null,
        2
      )
    )
    expect(embedCode(script({ "@type": "WebSite" }))).toBeUndefined()
  })

  it("reads the live theme's name from the page", () => {
    const html =
      '<script>var Shopify = Shopify || {};\nShopify.theme = {"name":"Fencing Club 2.4","id":12,"role":"main"};</script>'
    expect(themeName(html)).toBe("Fencing Club 2.4")
    expect(themeName("<p>No theme here</p>")).toBeUndefined()
  })
})

describe("finding another description of the store", () => {
  it("does not claim another app's script by id or flag a distinct business", () => {
    const foreign = script(
      { "@type": "OnlineStore", "@id": "https://second.example/#organization", name: "Other" },
      ' id="store-schema-publisher"'
    )
    expect(embedCode(foreign)).toBeUndefined()
    expect(otherStoreMarkup(embed + foreign)).toBeNull()
  })
  it("finds an Organization a theme or app writes, with its return window", () => {
    const html =
      embed +
      script({
        "@type": "Organization",
        name: "Shop",
        hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy", merchantReturnDays: 14 }
      })
    expect(otherStoreMarkup(html)).toEqual({
      returns: true,
      returnDays: 14,
      shipping: false,
      code: JSON.stringify(
        {
          "@type": "Organization",
          name: "Shop",
          hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy", merchantReturnDays: 14 }
        },
        null,
        2
      )
    })
  })

  it("finds store types such as ClothingStore, and their shipping service", () => {
    const html = script({ "@type": "ClothingStore", name: "Shop", hasShippingService: { "@type": "ShippingService" } })
    expect(otherStoreMarkup(html)).toMatchObject({ returns: false, shipping: true })
    expect(otherStoreMarkup(html)).not.toHaveProperty("returnDays")
  })

  it("leaves out a node that only points at the embed's store", () => {
    const html = embed + script({ "@type": "WebSite", publisher: { "@id": "https://shop.example/#organization" } })
    expect(
      otherStoreMarkup(html + script({ "@type": "Organization", "@id": "https://shop.example/#organization" }))
    ).toBeNull()
  })
})

describe("finding a product page's own policies", () => {
  const product = (offer: object) =>
    script({ "@type": "Product", name: "Mask", offers: { "@type": "Offer", ...offer } })

  it("finds a return policy written into the offer", () => {
    const html = product({ hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy", merchantReturnDays: 14 } })
    expect(productPolicyMarkup(html)).toMatchObject({ returns: true, returnDays: 14, shipping: false })
    expect(JSON.parse(productPolicyMarkup(html)?.code ?? "")).toMatchObject({ "@type": "Product", name: "Mask" })
  })

  it("finds shipping details in a product group's variants", () => {
    const html = script({
      "@type": "ProductGroup",
      hasVariant: [
        { "@type": "Product", offers: { shippingDetails: { "@type": "OfferShippingDetails", shippingRate: {} } } }
      ]
    })
    expect(productPolicyMarkup(html)).toMatchObject({ returns: false, shipping: true })
  })

  it("leaves out offers that point at the store's policies by @id", () => {
    const html = product({
      hasMerchantReturnPolicy: { "@id": "https://shop.example/#return-policy" },
      shippingDetails: {
        "@type": "OfferShippingDetails",
        hasShippingService: { "@id": "https://shop.example/#shipping" }
      }
    })
    expect(productPolicyMarkup(html)).toBeNull()
  })
})

it("does not verify two owned scripts, a missing context or the wrong identity", () => {
  expect(embedCode(embed + embed)).toBeUndefined()
  expect(otherStoreMarkup(embed + embed)).not.toBeNull()
  expect(embedCode(embed, "https://other.test/#organization")).toBeUndefined()
  expect(embedCode(embed.replace("@context", "other"))).toBeUndefined()
  expect(
    otherStoreMarkup(embed + script({ "@type": "Organization", "@id": "#organization", name: "Another" }))
  ).not.toBeNull()
  expect(
    otherStoreMarkup(embed + script({ "@type": "Organization", url: "https://publisher.example/", name: "Another" }))
  ).toBeNull()
})

it("recognizes another store publisher with a different fragment but the same store URL", () => {
  expect(
    otherStoreMarkup(
      embed + script({ "@type": "Organization", "@id": "#store", url: "https://shop.example/", name: "Same shop" })
    )
  ).not.toBeNull()
})

it("withholds review data from store and product policy code samples", () => {
  const review = { author: { "@type": "Person", name: "Private reviewer" }, reviewBody: "Private text" }
  const offer = { hasMerchantReturnPolicy: { merchantReturnDays: 30 } }
  const product = productPolicyMarkup(script({ "@type": "Product", name: "Shirt", review, offers: offer }))
  const store = otherStoreMarkup(script({ "@type": "Organization", name: "Store", review }))
  expect(product?.code).toBe("[redacted]")
  expect(store?.code).toBe("[redacted]")
})
