import { describe, expect, it } from "vitest"
import {
  foundFreeRates,
  type FreeShippingForm,
  planActive,
  planFreeShipping,
  type Rate,
  ratesFingerprint,
  readFreeShippingForm,
  savedRateIds,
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

const form = (fields: Partial<FreeShippingForm> = {}): FreeShippingForm => ({
  minimum: 375,
  name: "Free shipping",
  zones: ["United States"],
  ownMinimums: [],
  ...fields
})

const plan = (zones: Zone[], fields: Partial<Parameters<typeof planFreeShipping>[1]> = {}) =>
  planFreeShipping(zones, { form: form(), active: true, currency: "USD", rateIds: [], ...fields })

describe("reading free shipping from the rates", () => {
  it("takes the minimum and name most rates have, and lists a zone that has its own minimum", () => {
    const zones = [
      zone("us", "United States", [rate("a")]),
      zone("ca", "Canada", [rate("b")]),
      zone("row", "Rest of world", [rate("c", { minimum: 500 })])
    ]
    expect(readFreeShippingForm(zones, ["a", "b", "c"])).toEqual({
      minimum: 375,
      name: "Free shipping",
      zones: ["United States", "Canada", "Rest of world"],
      ownMinimums: ["Rest of world"]
    })
  })

  it("takes the lower minimum on a tie", () => {
    const zones = [zone("us", "United States", [rate("a", { minimum: 400 })]), zone("ca", "Canada", [rate("b")])]
    expect(readFreeShippingForm(zones, ["a", "b"]).minimum).toBe(375)
  })

  it("is empty when the rates were deleted", () => {
    expect(readFreeShippingForm([zone("us", "United States", [standard])], ["a"])).toEqual({
      minimum: null,
      name: "",
      zones: [],
      ownMinimums: []
    })
  })
})

describe("finding free rates the page doesn't manage", () => {
  it("groups them by name and leaves out paid and managed rates", () => {
    const zones = [
      zone("us", "United States", [standard, rate("old", { name: "Free over $300", minimum: 300 }), rate("managed")]),
      zone("ca", "Canada", [rate("old-ca", { name: "Free over $300", minimum: 300 })])
    ]
    expect(foundFreeRates(zones, ["managed"])).toEqual([
      { name: "Free over $300", minimum: 300, zones: ["United States", "Canada"], rateIds: ["old", "old-ca"] }
    ])
  })
})

describe("planning the rates", () => {
  it("adds the rate to a chosen zone that doesn't have it", () => {
    const changes = plan([zone("us", "United States", [standard])])
    expect(changes.get("profile-1")).toEqual({
      locationGroupsToUpdate: [
        {
          id: "profile-1-group",
          zonesToUpdate: [
            {
              id: "us",
              methodDefinitionsToCreate: [
                {
                  name: "Free shipping",
                  active: true,
                  rateDefinition: { price: { amount: 0, currencyCode: "USD" } },
                  priceConditionsToCreate: [
                    { criteria: { amount: 375, currencyCode: "USD" }, operator: "GREATER_THAN_OR_EQUAL_TO" }
                  ]
                }
              ]
            }
          ]
        }
      ]
    })
  })

  it("adds it in every shipping profile that has the zone", () => {
    const zones = [zone("us-1", "United States", []), zone("us-2", "United States", [], "profile-2")]
    expect([...plan(zones).keys()]).toEqual(["profile-1", "profile-2"])
  })

  it("changes nothing when the rates already match", () => {
    expect(plan([zone("us", "United States", [rate("a")])], { rateIds: ["a"] }).size).toBe(0)
  })

  it("replaces the minimum's condition when the minimum changes", () => {
    const changes = plan([zone("us", "United States", [rate("a")])], { form: form({ minimum: 300 }), rateIds: ["a"] })
    const profile = changes.get("profile-1")
    expect(profile?.conditionsToDelete).toEqual(["a-condition"])
    expect(profile?.locationGroupsToUpdate?.[0].zonesToUpdate[0].methodDefinitionsToUpdate).toEqual([
      {
        id: "a",
        name: "Free shipping",
        active: true,
        rateDefinition: { id: "a-price", price: { amount: 0, currencyCode: "USD" } },
        priceConditionsToCreate: [
          { criteria: { amount: 300, currencyCode: "USD" }, operator: "GREATER_THAN_OR_EQUAL_TO" }
        ]
      }
    ])
  })

  it("keeps a zone's own minimum while the page keeps it", () => {
    const zones = [zone("row", "Rest of world", [rate("a", { minimum: 500 })])]
    const changes = plan(zones, {
      form: form({ zones: ["Rest of world"], ownMinimums: ["Rest of world"] }),
      rateIds: ["a"]
    })
    expect(changes.size).toBe(0)
  })

  it("renames the rate and turns it off without touching its minimum", () => {
    const changes = plan([zone("us", "United States", [rate("a")])], {
      form: form({ name: "Free US shipping" }),
      active: false,
      rateIds: ["a"]
    })
    const profile = changes.get("profile-1")
    expect(profile?.conditionsToDelete).toBeUndefined()
    expect(profile?.locationGroupsToUpdate?.[0].zonesToUpdate[0].methodDefinitionsToUpdate?.[0]).toMatchObject({
      id: "a",
      name: "Free US shipping",
      active: false
    })
  })

  it("deletes the rate from a zone that's no longer chosen, and a second copy in a zone", () => {
    const zones = [zone("us", "United States", [rate("a"), rate("a2")]), zone("ca", "Canada", [rate("b")])]
    expect(plan(zones, { rateIds: ["a", "a2", "b"] }).get("profile-1")?.methodDefinitionsToDelete).toEqual(["a2", "b"])
  })

  it("turns off found rates the merchant chose to turn off", () => {
    const zones = [zone("us", "United States", [rate("a"), rate("old", { minimum: 300 })])]
    const changes = plan(zones, { rateIds: ["a"], turnOff: ["old"] })
    expect(changes.get("profile-1")?.locationGroupsToUpdate?.[0].zonesToUpdate[0].methodDefinitionsToUpdate).toEqual([
      { id: "old", active: false }
    ])
  })

  it("turns the managed rates on or off for free shipping's dates", () => {
    const zones = [zone("us", "United States", [rate("a", { active: false }), standard])]
    expect(planActive(zones, ["a"], false).size).toBe(0)
    expect(
      planActive(zones, ["a"], true).get("profile-1")?.locationGroupsToUpdate?.[0].zonesToUpdate[0]
        .methodDefinitionsToUpdate
    ).toEqual([{ id: "a", active: true }])
  })
})

describe("after a save", () => {
  it("manages the rate it already managed, or the new one in each chosen zone", () => {
    const zones = [
      zone("us", "United States", [rate("new"), rate("a")]),
      zone("ca", "Canada", [rate("b")]),
      zone("row", "Rest of world", [standard])
    ]
    expect(savedRateIds(zones, form({ zones: ["United States", "Canada"] }), ["a"])).toEqual(["a", "b"])
  })

  it("can tell when free shipping changed in the shipping settings, but not when a rate was only turned off", () => {
    const zones = [zone("us", "United States", [rate("a")])]
    const before = ratesFingerprint(zones, ["a"])
    expect(ratesFingerprint([zone("us", "United States", [rate("a", { active: false })])], ["a"])).toBe(before)
    expect(ratesFingerprint([zone("us", "United States", [rate("a", { minimum: 300 })])], ["a"])).not.toBe(before)
    expect(ratesFingerprint([zone("us", "United States", [rate("a"), rate("other")])], ["a"])).not.toBe(before)
  })
})
