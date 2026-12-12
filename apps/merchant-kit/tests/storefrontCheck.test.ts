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
  ' id="merchant-kit-structured-data"'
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
