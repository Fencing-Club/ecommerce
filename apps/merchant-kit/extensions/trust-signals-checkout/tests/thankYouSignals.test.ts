import { describe, expect, it } from "vitest"
import { type TrustSignal, trustSignalIcons } from "../../../shared/trustSignals"
import { detailsFrom, type MetafieldEntry, type Order, thankYouSignals } from "../src/thankYouSignals"

const signal = (overrides: Partial<TrustSignal>): TrustSignal => ({
  id: "returns",
  enabled: true,
  icon: "rotate-ccw",
  text: "Free {return_days}-day returns",
  detail: "Prepaid label on US returns",
  link: "",
  places: ["thank_you"],
  countries: [],
  startsAt: null,
  endsAt: null,
  translations: {},
  ...overrides
})

const shopMetafield = (key: string, value: unknown): MetafieldEntry => ({
  target: { type: "shop" },
  metafield: { namespace: "$app", key, value: JSON.stringify(value) }
})

const stored = (...signals: TrustSignal[]) => shopMetafield("trust_signals", { version: 1, signals })

const returnsIn = (countries: string[]) =>
  shopMetafield("store_facts", { version: 1, returns: { window: "days", days: 30, countries } })

const support = signal({
  id: "support",
  icon: "messages-square",
  text: "Fencers on support",
  detail: "Mon to Fri, 9am to 6pm PT"
})

const order = (overrides: Partial<Order>): Order => ({
  target: "thank_you",
  metafields: [stored(support)],
  shippingCountry: "US",
  billingCountry: undefined,
  checkoutCountry: undefined,
  language: "en",
  storefrontUrl: "https://fencing.club",
  now: new Date("2026-12-12T12:00:00Z"),
  ...overrides
})

const texts = (input: Order) => thankYouSignals(input).map(({ text }) => text)

describe("thankYouSignals", () => {
  it("shows the signals set to the Thank you page, in the list's order", () => {
    const shipping = signal({ id: "shipping", text: "Ships in 2 days", places: ["product", "thank_you"] })
    const productOnly = signal({ id: "sizing", text: "Free sizing help", places: ["product"] })
    const off = signal({ id: "off", text: "Gift wrap", enabled: false })
    expect(texts(order({ metafields: [stored(shipping, productOnly, support, off)] }))).toEqual([
      "Ships in 2 days",
      "Fencers on support"
    ])
  })

  it("shows nothing when the list is missing, unreadable or from a newer version", () => {
    expect(thankYouSignals(order({ metafields: [] }))).toEqual([])
    const broken: MetafieldEntry = {
      target: { type: "shop" },
      metafield: { namespace: "$app", key: "trust_signals", value: "{" }
    }
    expect(thankYouSignals(order({ metafields: [broken] }))).toEqual([])
    const newer = shopMetafield("trust_signals", { version: 2, signals: [support] })
    expect(thankYouSignals(order({ metafields: [newer] }))).toEqual([])
  })

  it("reads the list from the shop, not another resource", () => {
    const onProduct: MetafieldEntry = { ...stored(support), target: { type: "product" } }
    expect(thankYouSignals(order({ metafields: [onProduct] }))).toEqual([])
  })

  it("fills the return window for the shopper's country from Store facts", () => {
    const returns = signal({})
    expect(texts(order({ metafields: [stored(returns), returnsIn(["US"])] }))).toEqual(["Free 30-day returns"])
    expect(texts(order({ metafields: [stored(returns), returnsIn(["CA"])] }))).toEqual([])
  })

  it("leaves out signals that use the free shipping minimum, support email or support phone", () => {
    const signals = stored(
      signal({ id: "shipping", text: "Free shipping over {free_shipping_minimum}" }),
      signal({ id: "email", text: "Write to {support_email}" }),
      signal({ id: "phone", text: "Call {support_phone}" }),
      support
    )
    expect(texts(order({ metafields: [signals] }))).toEqual(["Fencers on support"])
  })

  describe("the shopper's country", () => {
    const usOnly = stored(signal({ id: "us", text: "US warehouse", countries: ["US"] }))
    const countryOf = (countries: Pick<Order, "shippingCountry" | "billingCountry" | "checkoutCountry">) =>
      texts(order({ metafields: [usOnly], ...countries })).length > 0 ? "US" : "not US"

    it("is the shipping country first", () => {
      expect(countryOf({ shippingCountry: "US", billingCountry: "CA", checkoutCountry: "CA" })).toBe("US")
      expect(countryOf({ shippingCountry: "CA", billingCountry: "US", checkoutCountry: "US" })).toBe("not US")
    })

    it("is the billing country for an order with no shipping address", () => {
      expect(countryOf({ shippingCountry: undefined, billingCountry: "US", checkoutCountry: "CA" })).toBe("US")
    })

    it("is checkout's country when the order gives neither address", () => {
      expect(countryOf({ shippingCountry: undefined, billingCountry: undefined, checkoutCountry: "US" })).toBe("US")
    })

    it("is unknown without any, so only signals for every country show", () => {
      const both = stored(signal({ id: "us", text: "US warehouse", countries: ["US"] }), support)
      const input = order({ metafields: [both], shippingCountry: undefined })
      expect(texts(input)).toEqual(["Fencers on support"])
    })
  })

  it("shows a current translation in the language checkout shows", () => {
    const translated = signal({
      ...support,
      translations: {
        fr: {
          text: "Des escrimeurs au service client",
          detail: "",
          sourceText: support.text,
          sourceDetail: support.detail
        }
      }
    })
    expect(texts(order({ metafields: [stored(translated)], language: "fr" }))).toEqual([
      "Des escrimeurs au service client"
    ])
    expect(texts(order({ metafields: [stored(translated)], language: "de" }))).toEqual(["Fencers on support"])
  })

  describe("links", () => {
    const linked = (link: string, storefrontUrl?: string) =>
      thankYouSignals(order({ metafields: [stored(signal({ ...support, link }))], storefrontUrl }))[0].href

    it("open a page on the store from the storefront's address", () => {
      expect(linked("/pages/support", "https://fencing.club")).toBe("https://fencing.club/pages/support")
      expect(linked("/pages/support", "https://fencing.club/")).toBe("https://fencing.club/pages/support")
    })

    it("open a web address as it is", () => {
      expect(linked("https://help.fencing.club", "https://fencing.club")).toBe("https://help.fencing.club")
    })

    it("are left off when there's none, or a store page without the storefront's address", () => {
      expect(linked("")).toBeUndefined()
      expect(linked("/pages/support")).toBeUndefined()
    })
  })

  describe("icons", () => {
    const iconFor = (icon: TrustSignal["icon"]) =>
      thankYouSignals(order({ metafields: [stored(signal({ ...support, icon }))] }))[0].icon

    it("show as the nearest checkout icon", () => {
      expect(iconFor("rotate-ccw")).toBe("return")
      expect(iconFor("package-check")).toBe("delivered")
      expect(iconFor("mail")).toBe("email")
      expect(iconFor("map-pin")).toBe("location")
    })

    it("are left off where checkout has none close", () => {
      expect(iconFor("leaf")).toBeNull()
      expect(iconFor("ruler")).toBeNull()
      expect(iconFor(null)).toBeNull()
    })

    it("map every signal icon", () => {
      for (const icon of trustSignalIcons) {
        expect(iconFor(icon)).not.toBeUndefined()
      }
    })
  })
})

describe("detailsFrom", () => {
  it("reads the Details setting", () => {
    expect(detailsFrom("Beside the sentence")).toBe("beside")
    expect(detailsFrom("Under the sentence")).toBe("under")
    expect(detailsFrom("Hidden")).toBe("hidden")
  })

  it("puts details beside the sentence until staff choose", () => {
    expect(detailsFrom(undefined)).toBe("beside")
    expect(detailsFrom("Sideways")).toBe("beside")
  })
})
it("falls back to a current language translation and preserves the market prefix once", () => {
  const locale = { text: "Assistance", detail: "", sourceText: support.text, sourceDetail: support.detail }
  for (const link of ["/pages/help", "/fr-ca/pages/help"]) {
    const chosen = signal({ ...support, link, translations: { fr: locale } })
    expect(
      thankYouSignals(
        order({ metafields: [stored(chosen)], language: "fr-CA", storefrontUrl: "https://shop.example/fr-ca/?utm=1" })
      )[0]
    ).toMatchObject({ text: "Assistance", href: "https://shop.example/fr-ca/pages/help" })
  }
})
it("does not apply current returns to historical or digital orders", () => {
  const metafields = [stored(support, signal({})), returnsIn(["US"])]
  expect(texts(order({ metafields, target: "order_status" }))).toEqual([support.text])
  expect(texts(order({ metafields, shippingCountry: undefined, billingCountry: "US" }))).toEqual([support.text])
})
