import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { Liquid } from "liquidjs"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { StoreFacts } from "../shared/storeFacts"
import { shopifyParsing } from "./shopifyLiquid"

const source = readFileSync(
  resolve(import.meta.dirname, "../extensions/storefront/blocks/structured-data.liquid"),
  "utf8"
).replace(/{% schema %}[\s\S]*{% endschema %}/, "")

const engine = new Liquid({ timezoneOffset: "America/Los_Angeles" })
shopifyParsing(engine)
engine.registerFilter("image_url", (image: { src: string }) => `//cdn.shopify.com/${image.src}`)

const facts: StoreFacts = {
  version: 1,
  returns: {
    window: "days",
    days: 30,
    countries: ["US", "CA"],
    methods: ["mail", "inStore"],
    fee: "flat",
    flatFee: { amount: "7.50", currencyCode: "USD" },
    defectsFree: true,
    restockingPercent: 10,
    label: "print",
    conditions: ["new"],
    refunds: ["full", "exchange"]
  },
  shipping: {
    cutoff: "13:00",
    days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    fulfillmentDays: 2,
    zones: [
      {
        id: "zone-1",
        name: "Domestic",
        countries: ["US"],
        rates: [
          { amount: "8.0", currencyCode: "USD", maxOrder: { amount: "74.99", currencyCode: "USD" } },
          { amount: "0.0", currencyCode: "USD", minOrder: { amount: "75.0", currencyCode: "USD" } }
        ],
        checkoutRates: false,
        transit: { min: 2, max: 5 }
      },
      { id: "zone-2", name: "Canada", countries: ["CA"], rates: [], checkoutRates: true }
    ]
  },
  closures: [
    { name: "Inventory", startsOn: "2026-11-02", endsOn: "2026-11-03" },
    { name: "Winter break", startsOn: "2026-12-24", endsOn: "2027-01-02" }
  ],
  supportHours: [{ day: "Monday", opens: "09:00", closes: "17:00" }],
  contacts: [{ type: "sales", name: "Club orders", email: "clubs@example.com" }],
  hours: [{ day: "Saturday", opens: "10:00", closes: "16:00" }],
  location: { latitude: 47.75, longitude: -122.16 }
}

type Shop = Record<string, unknown>

const shop = (storeFacts: unknown, changes: Shop = {}, vacation: unknown = null): Shop => ({
  name: 'The "Fencing" Store',
  url: "https://shop.example",
  email: "help@shop.example",
  phone: "(425) 555-0100",
  description: "",
  address: { country_code: "US", street: "1 Main St", city: "Woodinville", province_code: "WA", zip: "98072" },
  brand: {
    logo: { src: "logo.png" },
    short_description: "Fencing gear for clubs",
    metafields: { social_links: { instagram: { value: "https://instagram.com/shop" } } }
  },
  refund_policy: { url: "/policies/refund-policy" },
  metafields: { $app: { store_facts: { value: storeFacts }, vacation: { value: vacation } } },
  ...changes
})

/** The store node the embed writes for a shop. */
function storeNode(liquidShop: Shop) {
  const html = engine.parseAndRenderSync(source, { shop: liquidShop })
  const json = html.match(
    /<script type="application\/ld\+json" id="merchant-kit-structured-data">([\s\S]*?)<\/script>/
  )?.[1]
  return JSON.parse(json ?? "")
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-12T20:00:00Z"), toFake: ["Date"] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("the structured data embed", () => {
  it("describes the store from Shopify alone before staff enter anything", () => {
    expect(storeNode(shop(undefined))).toEqual({
      "@context": "https://schema.org",
      "@type": "OnlineStore",
      "@id": "https://shop.example/#organization",
      name: 'The "Fencing" Store',
      url: "https://shop.example",
      logo: "https://cdn.shopify.com/logo.png",
      image: "https://cdn.shopify.com/logo.png",
      description: "Fencing gear for clubs",
      sameAs: ["https://instagram.com/shop"],
      email: "help@shop.example",
      telephone: "+14255550100",
      contactPoint: [
        {
          "@type": "ContactPoint",
          contactType: "customer service",
          email: "help@shop.example",
          telephone: "+14255550100"
        }
      ]
    })
  })

  it("writes the return policy in Google's terms", () => {
    expect(storeNode(shop(facts)).hasMerchantReturnPolicy).toEqual({
      "@type": "MerchantReturnPolicy",
      "@id": "https://shop.example/#return-policy",
      applicableCountry: ["US", "CA"],
      returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
      merchantReturnDays: 30,
      returnMethod: ["https://schema.org/ReturnByMail", "https://schema.org/ReturnInStore"],
      returnFees: "https://schema.org/ReturnShippingFees",
      returnShippingFeesAmount: { "@type": "MonetaryAmount", value: 7.5, currency: "USD" },
      itemDefectReturnFees: "https://schema.org/FreeReturn",
      restockingFee: 10,
      returnLabelSource: "https://schema.org/ReturnLabelDownloadAndPrint",
      itemCondition: ["https://schema.org/NewCondition"],
      refundType: ["https://schema.org/FullRefund", "https://schema.org/ExchangeRefund"],
      merchantReturnLink: "https://shop.example/policies/refund-policy"
    })
  })

  it("says only that returns aren't accepted when they aren't", () => {
    const noReturns = {
      ...facts,
      returns: { window: "none", countries: ["US"], methods: [], fee: "customer", refunds: [] }
    }
    expect(storeNode(shop(noReturns)).hasMerchantReturnPolicy).toEqual({
      "@type": "MerchantReturnPolicy",
      "@id": "https://shop.example/#return-policy",
      applicableCountry: ["US"],
      returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
      merchantReturnLink: "https://shop.example/policies/refund-policy"
    })
  })

  it("writes each zone's rates by order total, with handling and transit times", () => {
    const { hasShippingService } = storeNode(shop(facts))
    const us = [{ "@type": "DefinedRegion", addressCountry: "US" }]
    const transitTime = {
      "@type": "ServicePeriod",
      duration: { "@type": "QuantitativeValue", minValue: 2, maxValue: 5, unitCode: "DAY" }
    }
    expect(hasShippingService).toEqual({
      "@type": "ShippingService",
      "@id": "https://shop.example/#shipping",
      handlingTime: {
        "@type": "ServicePeriod",
        businessDays: { "@type": "OpeningHoursSpecification", dayOfWeek: facts.shipping?.days },
        cutoffTime: "13:00:00-08:00",
        duration: { "@type": "QuantitativeValue", value: 2, unitCode: "DAY" }
      },
      shippingConditions: [
        {
          "@type": "ShippingConditions",
          shippingDestination: us,
          orderValue: { "@type": "MonetaryAmount", currency: "USD", maxValue: 74.99 },
          shippingRate: { "@type": "MonetaryAmount", value: 8, currency: "USD" },
          transitTime
        },
        {
          "@type": "ShippingConditions",
          shippingDestination: us,
          orderValue: { "@type": "MonetaryAmount", currency: "USD", minValue: 75 },
          shippingRate: { "@type": "MonetaryAmount", value: 0, currency: "USD" },
          transitTime
        },
        { "@type": "ShippingConditions", shippingDestination: [{ "@type": "DefinedRegion", addressCountry: "CA" }] }
      ]
    })
  })

  it("lists the address, hours and coming closures when customers can visit", () => {
    const store = storeNode(shop(facts))
    expect(store["@type"]).toEqual(["OnlineStore", "Store"])
    expect(store.image).toBe("https://cdn.shopify.com/logo.png")
    expect(store.address).toEqual({
      "@type": "PostalAddress",
      streetAddress: "1 Main St",
      addressLocality: "Woodinville",
      addressRegion: "WA",
      postalCode: "98072",
      addressCountry: "US"
    })
    expect(store.geo).toEqual({ "@type": "GeoCoordinates", latitude: 47.75, longitude: -122.16 })
    expect(store.openingHoursSpecification).toEqual([
      { "@type": "OpeningHoursSpecification", dayOfWeek: "Saturday", opens: "10:00", closes: "16:00" },
      {
        "@type": "OpeningHoursSpecification",
        opens: "00:00",
        closes: "00:00",
        validFrom: "2026-12-24",
        validThrough: "2027-01-02"
      }
    ])
  })

  it("keeps the address private when there's nowhere to visit", () => {
    const store = storeNode(shop({ ...facts, hours: [] }))
    expect(store["@type"]).toBe("OnlineStore")
    expect(store.image).toBe("https://cdn.shopify.com/logo.png")
    expect(store.address).toBeUndefined()
    expect(store.openingHoursSpecification).toBeUndefined()
  })

  it("lists support hours and other contacts", () => {
    expect(storeNode(shop(facts)).contactPoint).toEqual([
      {
        "@type": "ContactPoint",
        contactType: "customer service",
        email: "help@shop.example",
        telephone: "+14255550100",
        hoursAvailable: [{ "@type": "OpeningHoursSpecification", dayOfWeek: "Monday", opens: "09:00", closes: "17:00" }]
      },
      { "@type": "ContactPoint", contactType: "sales", name: "Club orders", email: "clubs@example.com" }
    ])
  })

  it.each([
    ["an international number", "+44 20 7946 0958", "GB", "+442079460958"],
    ["a US number with its country code", "1-425-555-0100", "US", "+14255550100"],
    ["a local number outside North America", "020 7946 0958", "GB", undefined],
    ["text", "Call us", "US", undefined]
  ])("writes %s only in international form", (_, phone, country, expected) => {
    const store = storeNode(shop(undefined, { phone, address: { country_code: country } }))
    expect(store.telephone).toBe(expected)
  })

  it("counts the handling time to the day orders ship after a vacation", () => {
    const vacation = { version: 1, startsOn: "2026-12-10", endsOn: "2026-12-15", shipsOn: "2026-12-16" }
    expect(storeNode(shop(facts, {}, vacation)).hasShippingService.handlingTime.duration.value).toBe(3)
  })

  it("adds the shipping days a closure takes to the usual handling time", () => {
    const closures = [{ name: "Stocktake", startsOn: "2026-12-11", endsOn: "2026-12-15" }]
    expect(storeNode(shop({ ...facts, closures })).hasShippingService.handlingTime.duration.value).toBe(4)
  })

  it("ignores facts of a version it doesn't know", () => {
    const store = storeNode(shop({ ...facts, version: 2 }))
    expect(store.hasMerchantReturnPolicy).toBeUndefined()
    expect(store.hasShippingService).toBeUndefined()
  })
})
