import { describe, it, expect } from "vitest"
import { emptyStoreFacts, type StoreFacts } from "../shared/storeFacts"
import { estimate, shopClock } from "../shared/trustEstimate"
import {
  type TrustSignal,
  fillValues,
  signalProblems,
  translationProblems,
  toStoredTrustSignals
} from "../shared/trustSignals"
import { validSubmission } from "../shared/trustSignalWrite"
const signal: TrustSignal = {
  kind: "custom",
  id: "a",
  places: ["product"],
  icon: null,
  text: "{{ product.title }}",
  detail: "",
  link: "",
  translations: {},
  startsAt: null,
  endsAt: null,
  countries: [],
  enabled: true
}
const facts: StoreFacts = {
  ...emptyStoreFacts,
  shipping: {
    cutoff: "14:00",
    days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    fulfillmentDays: 0,
    zones: [
      { name: "Domestic", id: "a", countries: ["US"], rates: [], checkoutRates: false, transit: { min: 5, max: 8 } }
    ]
  },
  closures: [{ name: "Closed", startsOn: "2026-12-25", endsOn: "2026-12-25" }]
}
describe("Trust signal outputs", () => {
  it("accepts only known paths and exactly matching translations", () => {
    for (const text of [
      "{{ customer.email }}",
      "{{ product.title | upcase }}",
      "{% render 'x' %}",
      "{{ __proto__ }}",
      "{{ product.metafields.a.secret.value }}",
      "{{ return_days }}"
    ]) {
      expect(signalProblems({ ...signal, text }, false)).not.toHaveLength(0)
    }
    expect(signalProblems(signal, false)).toEqual([])
    expect(
      translationProblems(signal, { text: "{{ shop.name }}", detail: "", sourceText: signal.text, sourceDetail: "" })
    ).toHaveLength(1)
    expect(
      fillValues("{{ product.title }} {return_days} {{ mk.return_days }}", {
        "product.title": "{return_days}",
        return_days: "30"
      })
    ).toBe("{return_days} 30 30")
    expect(fillValues(signal.text, {})).toBeUndefined()
  })
  it("rejects bad types, incompatible placements and duplicate routing", () => {
    const origin = { location: "7", display: "city", variants: ["33"] } as const
    const data = toStoredTrustSignals([signal])
    expect(validSubmission(data)).toEqual([signal])
    for (const change of [
      { kind: "unknown" },
      { origins: [origin, origin] },
      { origins: [{ ...origin, location: "0" }] },
      { places: ["thank_you"] },
      { showOrigin: "yes" },
      { id: "x y" }
    ]) {
      expect(validSubmission({ ...data, signals: [{ ...signal, ...change }] })).toBeUndefined()
    }
  })
  it("handles weekends, exact cutoffs, closures and missing transit", () => {
    const calc = (when: string, country = "US") => estimate(facts, null, when, country, "en")
    expect(calc("2026-12-12T10:00")).toMatchObject({
      dispatch: "2026-12-14",
      arrival: "Dec 21 – Dec 24",
      shipDay: "Monday"
    })
    expect(calc("2026-12-14T12:40").countdown).toBe("1h 20m")
    expect(calc("2026-12-14T14:00")).toMatchObject({ dispatch: "2026-12-15", arrival: "Dec 22 – Dec 28" })
    expect(calc("2026-12-14T14:00", "GB").arrival).toBeUndefined()
    expect(shopClock(new Date("2026-03-08T10:30:00Z"), "America/Los_Angeles")).toBe("2026-03-08T03:30")
  })
})
it("accepts assignments past variant 250 but rejects oversized lists", () => {
  const list = (size: number) =>
    validSubmission(
      toStoredTrustSignals([
        {
          ...signal,
          origins: [{ display: "city", location: "1", variants: Array.from({ length: size }, (_, i) => String(i + 1)) }]
        }
      ])
    )
  expect(list(301)?.[0].origins?.[0].variants).toHaveLength(301)
  expect(list(1001)).toBeUndefined()
})
it("never promises the horizon for long, ambiguous or regional transit", () => {
  const shipping = facts.shipping!
  const zone = shipping.zones[0]
  for (const zones of [
    [{ ...zone, withheld: true }],
    [zone, zone],
    [{ ...zone, regions: ["MA"] }],
    [{ ...zone, transit: { min: 2, max: 49 } }]
  ]) {
    const result = estimate({ ...facts, shipping: { ...shipping, zones } }, null, "2026-03-06T14:00", "US", "en")
    expect(result.dispatch).toBe("2026-03-09")
    expect(result.arrival).toBeUndefined()
  }
})
