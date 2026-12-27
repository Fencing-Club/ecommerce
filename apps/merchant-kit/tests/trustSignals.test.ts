import { describe, expect, it } from "vitest"
import {
  normalizeSignalLink,
  parseTrustSignals,
  signalProblems,
  signalsFor,
  toStoredTrustSignals,
  translationProblems,
  translationState,
  type Shopper,
  type TrustSignal
} from "../shared/trustSignals"

const signal = (changes: Partial<TrustSignal>): TrustSignal => ({
  id: "shipping",
  enabled: true,
  icon: "truck",
  text: "Free US shipping over {free_shipping_minimum}",
  detail: "Orders ship in 1 business day",
  link: "/policies/shipping-policy",
  places: ["product", "cart"],
  countries: [],
  startsAt: null,
  endsAt: null,
  translations: {},
  ...changes
})

const shopper = (changes: Partial<Shopper> = {}): Shopper => ({
  country: "US",
  locale: "en",
  now: new Date("2026-12-12T18:00:00Z"),
  values: { free_shipping_minimum: "$375", return_days: "30" },
  ...changes
})

const sentences = (signals: TrustSignal[], place: Parameters<typeof signalsFor>[1], who = shopper()) =>
  signalsFor(signals, place, who).map((shown) => shown.text)

describe("parseTrustSignals", () => {
  it("reads what toStoredTrustSignals writes", () => {
    const signals = [signal({}), signal({ id: "returns", icon: null, countries: ["US", "CA"] })]
    expect(parseTrustSignals(structuredClone(toStoredTrustSignals(signals)))).toEqual(signals)
  })

  it("reads no list as an empty one", () => {
    expect(parseTrustSignals(null)).toEqual([])
    expect(parseTrustSignals(undefined)).toEqual([])
  })

  it("refuses a version it doesn't know, so the admin never overwrites a newer list", () => {
    expect(parseTrustSignals({ version: 2, signals: [] })).toBeUndefined()
  })

  it("leaves out a broken signal and keeps the rest", () => {
    const stored = toStoredTrustSignals([signal({}), signal({ id: "returns" })])
    const broken = { ...stored, signals: [{ ...stored.signals[0], icon: "dragon" }, stored.signals[1]] }
    expect(parseTrustSignals(broken)?.map((parsed) => parsed.id)).toEqual(["returns"])
  })

  it("keeps a signal with a place it doesn't know, in the places it does", () => {
    const stored = toStoredTrustSignals([signal({})])
    const unknown = { ...stored, signals: [{ ...stored.signals[0], places: ["product", "footer"] }] }
    expect(parseTrustSignals(unknown)?.[0].places).toEqual(["product"])
  })
})

describe("signalsFor", () => {
  it("shows the signals set to a place, in the list's order, with store values filled in", () => {
    const signals = [
      signal({}),
      signal({ id: "returns", text: "Free {return_days}-day returns", places: ["product"] }),
      signal({ id: "cart", text: "Secure checkout", places: ["cart"] })
    ]
    expect(sentences(signals, "product")).toEqual(["Free US shipping over $375", "Free 30-day returns"])
  })

  it("leaves out a signal that's off", () => {
    expect(sentences([signal({ enabled: false })], "product")).toEqual([])
  })

  it("shows a country-limited signal only to shoppers there", () => {
    const signals = [signal({ countries: ["US"] })]
    expect(sentences(signals, "product")).toHaveLength(1)
    expect(sentences(signals, "product", shopper({ country: "CA" }))).toEqual([])
  })

  it("shows a scheduled signal from its start until its end", () => {
    const signals = [signal({ startsAt: "2026-12-01T08:00:00Z", endsAt: "2026-12-19T08:00:00Z" })]
    expect(sentences(signals, "product", shopper({ now: new Date("2026-11-30T12:00:00Z") }))).toEqual([])
    expect(sentences(signals, "product")).toHaveLength(1)
    expect(sentences(signals, "product", shopper({ now: new Date("2026-12-19T08:00:00Z") }))).toEqual([])
  })

  it("leaves out a signal that uses a value the shopper doesn't have", () => {
    expect(sentences([signal({})], "product", shopper({ values: { return_days: "30" } }))).toEqual([])
  })

  it("keeps braces that don't name a store value as they are", () => {
    expect(sentences([signal({ text: "Sizes {S} to {XL}" })], "product")).toEqual(["Sizes {S} to {XL}"])
  })

  it("shows a current translation, and the default language once it's out of date", () => {
    const french = {
      text: "Livraison gratuite dès {free_shipping_minimum}",
      detail: "",
      sourceText: "Free US shipping over {free_shipping_minimum}",
      sourceDetail: "Orders ship in 1 business day"
    }
    const current = signal({ translations: { fr: french } })
    expect(signalsFor([current], "product", shopper({ locale: "fr" }))[0]).toMatchObject({
      text: "Livraison gratuite dès $375",
      detail: "Orders ship in 1 business day"
    })
    const edited = signal({ text: "Free shipping over {free_shipping_minimum}", translations: { fr: french } })
    expect(sentences([edited], "product", shopper({ locale: "fr" }))).toEqual(["Free shipping over $375"])
  })
})

describe("translationState", () => {
  const french = { text: "Retours gratuits", detail: "", sourceText: "Free returns", sourceDetail: "" }

  it("says whether a language is missing, current or out of date", () => {
    expect(translationState(signal({ text: "Free returns", detail: "" }), "fr")).toBe("missing")
    expect(translationState(signal({ text: "Free returns", detail: "", translations: { fr: french } }), "fr")).toBe(
      "current"
    )
    expect(
      translationState(signal({ text: "Free returns", detail: "Within 30 days", translations: { fr: french } }), "fr")
    ).toBe("outdated")
  })
})

describe("translationProblems", () => {
  it("flags a translation that drops or changes a store value", () => {
    const source = signal({})
    const translation = (text: string) => ({ text, detail: "", sourceText: source.text, sourceDetail: source.detail })
    expect(translationProblems(source, translation("Livraison gratuite dès {free_shipping_minimum}"))).toEqual([])
    expect(translationProblems(source, translation("Livraison gratuite dès {free_shipping_minimu}"))).toEqual([
      { field: "text", name: "free_shipping_minimum" }
    ])
    expect(translationProblems(source, translation(""))).toEqual([])
  })
})

describe("normalizeSignalLink", () => {
  it("turns what staff type into a page or a secure web address", () => {
    expect(normalizeSignalLink(" policies/refund-policy ")).toBe("/policies/refund-policy")
    expect(normalizeSignalLink("fencing.club/pages/faq")).toBe("https://fencing.club/pages/faq")
    expect(normalizeSignalLink("http://fencing.club")).toBe("https://fencing.club")
    expect(normalizeSignalLink("/pages/about")).toBe("/pages/about")
    expect(normalizeSignalLink("")).toBe("")
  })
})

describe("signalProblems", () => {
  it("accepts a complete signal", () => {
    expect(signalProblems(signal({}), false)).toEqual([])
  })

  it("names each field that stops a save", () => {
    const problems = signalProblems(
      signal({
        text: "Free {return_day}-day returns",
        link: "refund policy",
        places: [],
        countries: [],
        startsAt: "2026-12-10T08:00:00Z",
        endsAt: "2026-12-01T08:00:00Z"
      }),
      true
    )
    expect(problems).toEqual([
      { field: "text", problem: "unknownValue", name: "return_day" },
      { field: "link", problem: "notALink" },
      { field: "places", problem: "missing" },
      { field: "countries", problem: "missing" },
      { field: "endsAt", problem: "beforeStart" }
    ])
  })

  it("accepts a bare path, since saving adds its slash", () => {
    expect(signalProblems(signal({ link: "policies/refund-policy" }), false)).toEqual([])
  })

  it("needs a sentence no longer than 120 characters", () => {
    expect(signalProblems(signal({ text: " " }), false)).toEqual([{ field: "text", problem: "missing" }])
    expect(signalProblems(signal({ text: "a".repeat(121) }), false)).toEqual([{ field: "text", problem: "tooLong" }])
  })
})
