import { describe, expect, it } from "vitest"
import {
  foundFreeRates,
  freeShippingZones,
  type FreeShippingForm,
  planActive,
  planFreeShipping,
  type Rate,
  ratesFingerprint,
  readFreeShippingForm,
  savedRateIds,
  zoneKey,
  type Zone
} from "../shared/rewardsShipping"

const rate = (id: string, fields: Partial<Rate> = {}): Rate => ({
  id,
  rateDefinitionId: `${id}-price`,
  name: "Free shipping",
  active: true,
  price: 0,
  minimum: 375,
  conditionId: `${id}-condition`,
  ...fields
})

const zone = (id: string, name: string, rates: Rate[], profileId = "profile-1"): Zone => ({
  profileId,
  locationGroupId: `${profileId}-group`,
  id,
  name,
  countries: name === "Rest of world" ? ["*"] : ["US"],
  rates
})

const standard = rate("standard", { name: "Standard", price: 8, minimum: null, conditionId: null })

const domestic = zone("us", "Domestic", [standard, rate("other", { name: "Standard", minimum: 250 })])
const canada = { ...zone("ca", "Domestic", [], "profile-2"), countries: ["CA"] }
const form: FreeShippingForm = { minimum: 75, name: "Standard", zones: [zoneKey(domestic)], ownMinimums: [] }
const input = { form, rateIds: [], active: true, currency: "USD" }
describe("shipping ownership", () => {
  it("withholds partial, conflicting, inactive and ambiguous country coverage", () => {
    const first = zone("a", "Domestic", [rate("one")])
    const second = zone("b", "Domestic", [rate("two")], "p2")
    expect(freeShippingZones([first, second], ["one"])).toEqual([])
    expect(freeShippingZones([first, second], ["one", "two"])).toEqual([{ minimum: 375, countries: ["US"] }])
    for (const change of [{ minimum: 200 }, { active: false }, { price: 10 }]) {
      expect(freeShippingZones([first, { ...second, rates: [rate("two", change)] }], ["one", "two"])).toEqual([])
    }
    expect(freeShippingZones([first, { ...first, id: "duplicate" }], ["one"])).toEqual([])
    expect(freeShippingZones([first, zone("row", "Rest of world", [rate("all")])], ["all"])).toEqual([])
  })
  it("creates only in the chosen profile and adopts no existing same-name method", () => {
    const before = [domestic, canada]
    const changes = planFreeShipping(before, input)
    expect([...changes.keys()]).toEqual(["profile-1"])
    const added = rate("new", { name: "Standard", minimum: 75 })
    const after = { ...domestic, rates: [...domestic.rates, added] }
    expect(savedRateIds([after, canada], form, [], before, true)).toEqual(["new"])
    expect(() => savedRateIds(before, form, [], before, true)).toThrow("Shipping changes need review")
    expect(() =>
      savedRateIds([{ ...after, rates: [...after.rates, { ...added, id: "second" }] }], form, [], before, true)
    ).toThrow("Shipping changes need review")
    expect(() =>
      savedRateIds([{ ...after, rates: [...domestic.rates, { ...added, minimum: 99 }] }], form, [], before, true)
    ).toThrow("Shipping changes need review")
  })
  it("keeps adoption, schedule and rename scoped to explicit IDs", () => {
    const zones = [domestic, canada]
    expect(foundFreeRates(zones, [])).toEqual([
      { name: "Standard", minimum: 250, zones: [zoneKey(domestic)], rateIds: ["other"] }
    ])
    const selected = readFreeShippingForm(zones, ["other"])
    expect(selected.zones).toEqual([zoneKey(domestic)])
    expect(planActive(zones, ["other"], false).size).toBe(1)
    expect(planFreeShipping(zones, { ...input, form: selected, rateIds: ["other"] }).size).toBe(0)
    const renamed = planFreeShipping(zones, { ...input, form: { ...selected, name: "New" }, rateIds: ["other"] })
    expect(JSON.stringify([...renamed])).not.toContain('"standard"')
    expect(ratesFingerprint(zones, [])).not.toBe(ratesFingerprint([{ ...domestic, countries: ["CA"] }, canada], []))
  })
})
