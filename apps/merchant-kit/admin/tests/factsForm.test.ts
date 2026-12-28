import { describe, expect, it } from "vitest"
import { emptyStoreFacts, type StoreFacts } from "../../shared/storeFacts"
import { publicIdentity } from "../../shared/storeFactsSync"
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
  midnight,
  newReturns,
  nextShipDay,
  openingTimes
} from "../src/structured-data/factsForm"
import type { ShopDetails } from "../src/structured-data/structuredDataApi"
import {
  daysLabel,
  publicationGroups,
  ratesLabel,
  returnWindow,
  summaryGroups,
  timeLabel
} from "../src/structured-data/summary"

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
  vacation: null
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

  it("still requires a country when the store takes no returns", () => {
    const returns = { ...newReturns([]), window: "none" as const, refunds: [] }
    expect(draftErrors({ ...draftFrom(facts), returns })).toEqual({ "returns.countries": "errors.countries" })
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
})

describe("wording", () => {
  it("reviews every public contact and groups withheld shipping without exposing private locations", () => {
    const zone = facts.shipping?.zones[0]
    if (!zone) {
      throw new Error("Expected shipping")
    }
    const groups = publicationGroups(
      i18n,
      {
        ...facts,
        hours: [],
        location: { latitude: 10, longitude: 10 },
        contacts: [
          { type: "sales", name: "Team orders", email: "sales@example.test", phone: "+15555550101", hours: facts.hours }
        ],
        shipping: {
          ...facts.shipping,
          zones: [
            { ...zone, withheld: true },
            { ...zone, id: "2", name: "Canada", withheld: true }
          ]
        }
      },
      publicIdentity(shop, false)
    )
    expect(groups.find((group) => group.title === "Sales")?.details.map((row) => row.value)).toEqual([
      "Team orders",
      "sales@example.test",
      "+15555550101",
      "Saturday",
      "10:00 AM to 4:00 PM"
    ])
    expect(groups.find((group) => group.title === "Shipping")?.details).toEqual([
      { label: "Excluded zones", value: "Domestic and Canada" }
    ])
    expect(groups.find((group) => group.title === "Returns")?.details[0]).toEqual({
      label: "Return countries",
      value: "United States and Canada"
    })
    expect(groups.some((group) => group.title === "Store visits")).toBe(false)
  })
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
    expect(zone && ratesLabel(i18n, zone)).toBe("Free from $375.00. Rates worked out at checkout aren't shared")
  })

  it("separates values, exceptions, dispatch days and public hours", () => {
    const groups = summaryGroups(i18n, facts, shop, { logo: true, socialProfiles: 4 }, new Date("2026-12-12T12:00:00Z"))
    expect(groups.map((group) => group.title)).toEqual([
      "Example Store",
      "Returns",
      "Shipping",
      "Next closure",
      "Contacts",
      "Store visits"
    ])
    const rows = groups.flatMap((group) => group.details)
    expect(rows).toEqual(
      expect.arrayContaining([
        { label: "Social profiles", value: "4" },
        { label: "Window", value: "30 days from delivery" },
        { label: "Methods", value: "By mail or in store" },
        { label: "Shipping", value: "Customer pays" },
        { label: "Faulty items", value: "Free shipping" },
        { label: "Order cutoff", value: "1:00 PM Pacific Time" },
        { label: "Dispatch days", value: "Monday to Friday" },
        { label: "Address", value: "Public" },
        { label: "Open", value: "Saturday" },
        { label: "Hours", value: "10:00 AM to 4:00 PM" }
      ])
    )
    expect(returnWindow(i18n, undefined)).not.toBe("No returns")
    expect(facts.returns && returnWindow(i18n, { ...facts.returns, window: "none" })).toBe("No returns")
  })

  it("reflects time-only edits and preserves different daily opening times", () => {
    const hours: StoreFacts["hours"] = [...facts.hours, { day: "Sunday", opens: "11:00", closes: midnight }]
    const preview = (closes: string) =>
      summaryGroups(
        i18n,
        {
          ...facts,
          hours,
          supportHours: weekdays.map((day) => ({ day, opens: "09:00", closes }))
        },
        shop,
        { logo: false, socialProfiles: 0 }
      ).flatMap((group) => group.details)
    expect(preview("17:00")).toContainEqual({ label: "Support hours", value: "9:00 AM to 5:00 PM" })
    expect(preview("18:00")).toEqual(
      expect.arrayContaining([
        { label: "Support days", value: "Monday to Friday" },
        { label: "Support hours", value: "9:00 AM to 6:00 PM" },
        { label: "Saturday", value: "10:00 AM to 4:00 PM" },
        { label: "Sunday", value: `11:00 AM to ${timeLabel(i18n, midnight)}` }
      ])
    )
  })

  it("summarizes all configured transit ranges without inventing times for other zones", () => {
    const zone = facts.shipping?.zones[0]
    if (!zone) {
      throw new Error("Missing example zone")
    }
    const shipping = {
      ...facts.shipping,
      zones: [
        zone,
        { ...zone, id: "2", name: "Other", transit: { min: 1, max: 1 } },
        { ...zone, id: "3", transit: undefined }
      ]
    }
    const groups = summaryGroups(i18n, { ...facts, shipping, hours: [] }, shop, { logo: false, socialProfiles: 0 })
    const rows = groups.flatMap((group) => group.details)
    expect(rows.filter((row) => row.zoneId)).toEqual([
      { label: "Domestic transit", zoneId: zone.id, value: "2 to 5 business days" },
      { label: "Other transit", zoneId: "2", value: "1 business day" }
    ])
    expect(rows).toContainEqual({ label: "Address", value: "Hidden" })
    expect(rows.some((row) => row.value === shop.address.city)).toBe(false)
  })

  it("claims no dispatch days a store hasn't given", () => {
    const shipping = { ...facts.shipping, days: undefined, fulfillmentDays: undefined, zones: [] }
    const unsaid = summaryGroups(i18n, { ...facts, shipping }, shop, { logo: false, socialProfiles: 0 })
    expect(unsaid.find((group) => group.icon === "delivery")?.details).toEqual([
      { label: "Order cutoff", value: "1:00 PM Pacific Time" }
    ])
    const nothing = summaryGroups(i18n, { ...facts, shipping: { ...shipping, cutoff: undefined } }, shop, {
      logo: false,
      socialProfiles: 0
    })
    expect(nothing.some((group) => group.icon === "delivery")).toBe(false)
  })
})
