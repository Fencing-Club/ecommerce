import { describe, expect, it } from "vitest"
import { emptyStoreFacts, type StoreFacts } from "../../shared/storeFacts"
import { createI18n } from "../src/adminApi"
import {
  closingTimes,
  closureErrors,
  contactErrors,
  contactDraft,
  contactFrom,
  dayRuns,
  draftErrors,
  draftFrom,
  factsFrom,
  newReturns,
  nextShipDay,
  openingTimes,
  parseVacation
} from "../src/structured-data/factsForm"
import type { ShopDetails } from "../src/structured-data/structuredDataApi"
import { daysLabel, ratesLabel, summaryLines, timeLabel } from "../src/structured-data/summary"

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] as const

const facts: StoreFacts = {
  ...emptyStoreFacts,
  returns: {
    window: "days",
    days: 30,
    countries: ["US", "CA"],
    methods: ["mail", "inStore"],
    fee: "customer",
    defectsFree: true,
    label: "customer",
    conditions: ["new"],
    refunds: ["full"]
  },
  shipping: {
    cutoff: "13:00",
    days: [...weekdays],
    fulfillmentDays: 1,
    zones: [
      {
        id: "gid://shopify/DeliveryZone/1",
        name: "Domestic",
        countries: ["US"],
        rates: [{ amount: "0.00", currencyCode: "USD", minOrder: { amount: "375.00", currencyCode: "USD" } }],
        checkoutRates: true,
        transit: { min: 2, max: 5 }
      }
    ]
  },
  closures: [{ name: "Christmas", startsOn: "2026-12-24", endsOn: "2026-12-26" }],
  hours: [{ day: "Saturday", opens: "10:00", closes: "16:00" }]
}

const shop: ShopDetails = {
  name: "Example Store",
  email: "help@example.com",
  url: "https://example.com",
  timeZone: "America/Los_Angeles",
  currencyCode: "USD",
  address: { lines: ["1 Main St", "Springfield"], city: "Springfield", phone: "+15555550100", countryCode: "US" },
  policies: ["REFUND_POLICY"],
  vacation: undefined
}

const i18n = createI18n("en-US")

describe("the facts form", () => {
  it("saves what it loaded unchanged", () => {
    expect(factsFrom(draftFrom(facts), facts, "USD")).toEqual(facts)
  })

  it("starts a store with no facts with no dispatch days or return policy, and weekday hours", () => {
    const draft = draftFrom(emptyStoreFacts)
    expect(draft.returns).toBeUndefined()
    expect(draft.shippingDays).toEqual([])
    expect(factsFrom(draft, emptyStoreFacts, "USD").shipping?.days).toBeUndefined()
    expect(draft.visitable).toBe(false)
    expect(draft.hours.filter(({ open }) => open).map(({ day }) => day)).toEqual(weekdays)
  })

  it("starts a new return policy from the countries the store ships to", () => {
    expect(newReturns(["US", "CA"])).toMatchObject({ window: "days", days: "30", countries: ["US", "CA"] })
  })

  it("keeps the flat return fee in the store's currency", () => {
    const draft = draftFrom(facts)
    const returns = { ...newReturns(["US"]), fee: "flat" as const, flatFee: "8.50" }
    expect(factsFrom({ ...draft, returns }, facts, "CAD").returns?.flatFee).toEqual({
      amount: "8.50",
      currencyCode: "CAD"
    })
  })

  it("drops a zone's transit time when either end is empty", () => {
    const draft = draftFrom(facts)
    const saved = factsFrom(
      { ...draft, transit: { "gid://shopify/DeliveryZone/1": { min: "2", max: "" } } },
      facts,
      "USD"
    )
    expect(saved.shipping?.zones[0]).not.toHaveProperty("transit")
  })

  it("leaves out opening hours when customers can't visit", () => {
    expect(factsFrom({ ...draftFrom(facts), visitable: false }, facts, "USD").hours).toEqual([])
  })

  it("asks for a return window, countries and a refund when the store takes returns", () => {
    const returns = { ...newReturns([]), days: "400", refunds: [] }
    expect(draftErrors({ ...draftFrom(facts), returns })).toEqual({
      "returns.days": "errors.returnDays",
      "returns.countries": "errors.countries",
      "returns.refunds": "errors.refunds"
    })
  })

  it("asks for nothing more when the store takes no returns", () => {
    const returns = { ...newReturns([]), window: "none" as const, refunds: [] }
    expect(draftErrors({ ...draftFrom(facts), returns })).toEqual({})
  })

  it("rejects transit times that run backwards", () => {
    const draft = { ...draftFrom(facts), transit: { zone: { min: "5", max: "2" } } }
    expect(draftErrors(draft)).toEqual({ "transit.zone": "errors.transit" })
  })

  it("rejects opening hours that close before they open", () => {
    const draft = draftFrom(facts)
    const hours = draft.hours.map((day) => (day.day === "Saturday" ? { ...day, closes: "09:00" } : day))
    expect(draftErrors({ ...draft, hours })).toEqual({ "hours.Saturday": "errors.hours" })
  })

  it("offers times every half hour, closing at midnight last", () => {
    expect(openingTimes.slice(0, 3)).toEqual(["00:00", "00:30", "01:00"])
    expect(closingTimes.at(-1)).toBe("23:59")
    expect(closingTimes).not.toContain("00:00")
  })
})

describe("contacts", () => {
  it("needs an email or a phone number", () => {
    expect(contactErrors(contactDraft())).toEqual({ email: "errors.contactWays" })
  })

  it("keeps a phone number's digits and its plus", () => {
    const contact = contactFrom({ ...contactDraft(), type: "sales", phone: "+1 (555) 555-0100" })
    expect(contact).toEqual({ type: "sales", phone: "+15555550100" })
    expect(contactErrors({ ...contactDraft(), phone: "555-0100" })).toEqual({ phone: "errors.phone" })
  })

  it("saves set hours on each chosen day", () => {
    const hours = { set: true, days: ["Monday" as const, "Tuesday" as const], opens: "09:00", closes: "17:00" }
    expect(contactFrom({ ...contactDraft(), email: "sales@example.com", hours }).hours).toEqual([
      { day: "Monday", opens: "09:00", closes: "17:00" },
      { day: "Tuesday", opens: "09:00", closes: "17:00" }
    ])
  })
})

describe("closures", () => {
  it("ship on the next dispatch day that no closure covers", () => {
    // Saturday 26 December ends Christmas; Monday 28 is the next weekday.
    expect(nextShipDay("2026-12-26", weekdays, [])).toBe("2026-12-28")
    expect(nextShipDay("2026-12-26", weekdays, [{ startsOn: "2026-12-28", endsOn: "2026-12-29" }])).toBe("2026-12-30")
    expect(nextShipDay("2026-12-26", [], [])).toBe("2026-12-28")
  })

  it("need a name, an end after the start, and a ship date after the end", () => {
    expect(closureErrors({ name: " ", startsOn: "2026-12-24", endsOn: "2026-12-23", shipsOn: "2026-12-23" })).toEqual({
      name: "errors.closureName",
      endsOn: "errors.endsOn",
      shipsOn: "errors.shipsOn"
    })
  })

  it("read vacation mode's dates, and nothing else", () => {
    const vacation = { version: 1, startsOn: "2027-07-01", endsOn: "2027-07-14", shipsOn: "2027-07-15" }
    expect(parseVacation(vacation)).toEqual({ startsOn: "2027-07-01", endsOn: "2027-07-14", shipsOn: "2027-07-15" })
    expect(parseVacation({ ...vacation, version: 2 })).toBeUndefined()
    expect(parseVacation(null)).toBeUndefined()
  })
})

describe("wording", () => {
  it("groups days that run on", () => {
    expect(dayRuns(["Friday", "Monday", "Tuesday", "Wednesday"])).toEqual([
      ["Monday", "Tuesday", "Wednesday"],
      ["Friday"]
    ])
    expect(daysLabel(i18n, ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"])).toBe("Monday to Friday")
    expect(daysLabel(i18n, ["Monday", "Wednesday"])).toBe("Monday and Wednesday")
  })

  it("writes midnight closing as midnight", () => {
    expect(timeLabel(i18n, "13:00")).toBe("1:00 PM")
    expect(timeLabel(i18n, "23:59")).toBe("Midnight")
  })

  it("says when rates worked out at checkout aren't shared", () => {
    const zone = facts.shipping?.zones[0]
    expect(zone && ratesLabel(i18n, zone)).toBe("Free over $375.00. Rates worked out at checkout aren't shared")
  })

  it("sums up what search engines see", () => {
    const lines = summaryLines(i18n, facts, shop, { logo: true, socialProfiles: 4 }, new Date("2026-12-12T12:00:00Z"))
    expect(lines.map(({ text }) => text)).toEqual([
      "Example Store, with its logo, 4 social profiles, email, and phone",
      "Returns within 30 days of delivery, by mail or in store. Customers pay return shipping, except for faulty items.",
      "Order by 1:00 PM Pacific Time, Monday to Friday. Ships in 1 business day. Delivery takes 2 to 5 business days in the Domestic zone.",
      "Closed December 24 to December 26 for Christmas",
      "Customer service contacts",
      "Shop open 1 day a week in Springfield"
    ])
  })

  it("claims no dispatch days a store hasn't given", () => {
    const shipping = { ...facts.shipping, days: undefined, fulfillmentDays: undefined, zones: [] }
    const unsaid = summaryLines(i18n, { ...facts, shipping }, shop, { logo: false, socialProfiles: 0 })
    expect(unsaid.map(({ text }) => text)).toContain("Order by 1:00 PM Pacific Time.")
    const nothing = summaryLines(i18n, { ...facts, shipping: { ...shipping, cutoff: undefined } }, shop, {
      logo: false,
      socialProfiles: 0
    })
    expect(nothing.some(({ text }) => text.startsWith("Order"))).toBe(false)
  })
})
