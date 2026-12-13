import { describe, expect, it } from "vitest"
import type { AdminQuery } from "../shared/adminApi"
import { emptyRewardsSettings, type FreeShippingSettings, type GiftSettings } from "../shared/rewards"
import {
  FreeShippingChangedError,
  type RewardsState,
  saveFreeShipping,
  saveGifts,
  StoreLimitError,
  syncGiftsCheckout
} from "../shared/rewardsAdmin"
import { type FreeShippingForm, ratesFingerprint, type Zone } from "../shared/rewardsShipping"

const zones: Zone[] = [
  {
    profileId: "gid://shopify/DeliveryProfile/1",
    locationGroupId: "gid://shopify/DeliveryLocationGroup/1",
    id: "gid://shopify/DeliveryZone/1",
    name: "United States",
    countries: ["US"],
    rates: [
      {
        id: "free",
        rateDefinitionId: "free-price",
        name: "Free shipping",
        active: true,
        price: 0,
        minimum: 375,
        conditionId: "free-condition"
      }
    ]
  }
]

const zonesResponse = (zone: Zone) => ({
  deliveryProfile: {
    profileLocationGroups: [
      {
        locationGroup: { id: zone.locationGroupId },
        locationGroupZones: {
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [
            {
              zone: { id: zone.id, name: zone.name, countries: [{ code: { countryCode: "US", restOfWorld: false } }] },
              methodDefinitions: {
                nodes: zone.rates.map((rate) => ({
                  id: rate.id,
                  name: rate.name,
                  active: rate.active,
                  rateProvider: { id: rate.rateDefinitionId, price: { amount: String(rate.price) } },
                  methodConditions: [
                    {
                      id: rate.conditionId,
                      field: "TOTAL_PRICE",
                      operator: "GREATER_THAN_OR_EQUAL_TO",
                      conditionCriteria: { amount: String(rate.minimum) }
                    }
                  ]
                }))
              }
            }
          ]
        }
      }
    ]
  }
})

type Call = { operation: string; variables: Record<string, unknown> }

/**
 * The Admin API as the save sees it: the shipping zones as given, and each mutation's answer, by operation name. It
 * records the operations in order.
 */
function fakeAdmin(answers: Record<string, unknown> = {}, current: Zone[] = zones) {
  const calls: Call[] = []
  // A JSON body read back, as the Worker's Admin API reads Shopify's answers.
  const respond = (data: unknown) => Response.json({ data }).json()
  const query: AdminQuery = async (document, options) => {
    const operation = /(?:query|mutation) (\w+)/.exec(document)?.[1] ?? ""
    calls.push({ operation, variables: options?.variables ?? {} })
    if (operation === "RewardsProfiles") {
      return respond({
        deliveryProfiles: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [{ id: current[0].profileId }] }
      })
    }
    if (operation === "RewardsZones") {
      return respond(zonesResponse(current[0]))
    }
    const answer = answers[operation]
    if (answer) {
      return respond(answer)
    }
    const field = {
      RewardsDeliveryCreate: "deliveryCustomizationCreate",
      RewardsDeliveryUpdate: "deliveryCustomizationUpdate",
      RewardsDeliveryDelete: "deliveryCustomizationDelete",
      RewardsProfileUpdate: "deliveryProfileUpdate",
      RewardsValidationCreate: "validationCreate",
      RewardsValidationUpdate: "validationUpdate",
      RewardsValidationDelete: "validationDelete",
      RewardsDiscountCreate: "discountAutomaticAppCreate",
      RewardsDiscountUpdate: "discountAutomaticAppUpdate",
      RewardsDiscountDeactivate: "discountAutomaticDeactivate",
      RewardsDiscountDelete: "discountAutomaticDelete"
    }[operation]
    return field ? respond({ [field]: { userErrors: [], deliveryCustomization: { id: "rule" } } }) : {}
  }
  const operations = () => calls.map(({ operation }) => operation).filter((name) => !/Profiles|Zones/.test(name))
  return { query, calls, operations }
}

const freeShipping: FreeShippingSettings = { ...emptyRewardsSettings.freeShipping, on: true, rateIds: ["free"] }

const state = (fields: Partial<RewardsState> = {}): RewardsState => ({
  shop: { id: "gid://shopify/Shop/1", currency: "USD", timeZone: "America/Los_Angeles", otherCurrencies: [] },
  settings: { ...emptyRewardsSettings, freeShipping },
  copy: null,
  checkout: { discount: null, validation: null, delivery: null },
  zones,
  products: new Map(),
  collections: new Map(),
  stock: new Map(),
  ...fields
})

const form: FreeShippingForm = { minimum: 300, name: "Free shipping", zones: ["United States"], ownMinimums: [] }
const members = { match: "any" as const, tags: ["Member"] }

const save = (admin: ReturnType<typeof fakeAdmin>, fields: Partial<FreeShippingSettings> = {}, from = state()) =>
  saveFreeShipping(admin.query, from, {
    settings: { ...freeShipping, ...fields },
    form,
    fingerprint: ratesFingerprint(zones, ["free"])
  })

describe("saving free shipping", () => {
  it("stops without writing when the rates changed in the shipping settings since the page read them", async () => {
    const changed = [{ ...zones[0], rates: [{ ...zones[0].rates[0], minimum: 250 }] }]
    const admin = fakeAdmin({}, changed)
    await expect(save(admin)).rejects.toBeInstanceOf(FreeShippingChangedError)
    expect(admin.operations()).toEqual([])
  })

  it("writes the customer rule before the rates, so the rate never reaches customers it leaves out", async () => {
    const admin = fakeAdmin()
    const saved = await save(admin, { customers: members })
    expect(admin.operations()).toEqual(["RewardsDeliveryCreate", "RewardsProfileUpdate"])
    expect(saved.rateIds).toEqual(["free"])
  })

  it("deletes the customer rule when free shipping is for everyone", async () => {
    const admin = fakeAdmin()
    await save(
      admin,
      {},
      state({ checkout: { discount: null, validation: null, delivery: { id: "rule", enabled: true } } })
    )
    expect(admin.operations()).toEqual(["RewardsProfileUpdate", "RewardsDeliveryDelete"])
  })

  it("puts the rule's old rate name back when the rates can't save", async () => {
    const admin = fakeAdmin({ RewardsProfileUpdate: { deliveryProfileUpdate: { userErrors: [{ message: "No" }] } } })
    const saving = save(
      admin,
      { customers: members },
      state({
        settings: { ...emptyRewardsSettings, freeShipping: { ...freeShipping, customers: members } },
        checkout: { discount: null, validation: null, delivery: { id: "rule", enabled: true } }
      })
    )
    await expect(saving).rejects.toThrow("No")
    expect(admin.operations()).toEqual(["RewardsDeliveryUpdate", "RewardsProfileUpdate", "RewardsDeliveryUpdate"])
  })

  it("leaves the rates alone when the store has no room for the rule", async () => {
    const admin = fakeAdmin({
      RewardsDeliveryCreate: {
        deliveryCustomizationCreate: {
          deliveryCustomization: null,
          userErrors: [{ message: "Too many", code: "MAXIMUM_ACTIVE_DELIVERY_CUSTOMIZATIONS" }]
        }
      }
    })
    const saving = save(admin, { customers: members })
    await expect(saving).rejects.toEqual(new StoreLimitError("deliveryCustomizations"))
    expect(admin.operations()).toEqual(["RewardsDeliveryCreate"])
  })
})

const gifts: GiftSettings = {
  ...emptyRewardsSettings.gifts,
  on: true,
  tiers: [
    {
      id: "a",
      minimum: 175,
      amounts: {},
      customers: null,
      startsAt: null,
      endsAt: null,
      gifts: [
        {
          id: "g",
          type: "custom",
          name: "Club Socks",
          imageId: null,
          image: null,
          description: "",
          count: 1,
          value: null,
          cost: null,
          on: true
        }
      ]
    }
  ]
}

describe("saving gifts", () => {
  const now = Date.parse("2026-12-12T12:00:00Z")

  it("makes the checkout rule and the discount, starting now", async () => {
    const admin = fakeAdmin()
    await saveGifts(admin.query, state(), gifts, now)
    expect(admin.operations()).toEqual(["RewardsValidationCreate", "RewardsDiscountCreate"])
    expect(admin.calls.at(-1)?.variables).toMatchObject({
      input: {
        title: "Rewards",
        startsAt: "2026-12-12T12:00:00.000Z",
        endsAt: null,
        functionHandle: "rewards-discount"
      }
    })
  })

  it("deactivates the discount and keeps the checkout rule when gifts are turned off", async () => {
    const admin = fakeAdmin()
    const checkout = {
      discount: { id: "discount", status: "ACTIVE" as const, startsAt: "2026-12-01T00:00:00Z", config: null },
      validation: { id: "validation", enabled: true, config: null },
      delivery: null
    }
    await saveGifts(admin.query, state({ checkout }), { ...gifts, on: false }, now)
    expect(admin.operations()).toEqual([
      "RewardsValidationUpdate",
      "RewardsDiscountUpdate",
      "RewardsDiscountDeactivate"
    ])
  })

  it("deletes both once no tier is left", async () => {
    const admin = fakeAdmin()
    const checkout = {
      discount: { id: "discount", status: "ACTIVE" as const, startsAt: "2026-12-01T00:00:00Z", config: null },
      validation: { id: "validation", enabled: true, config: null },
      delivery: null
    }
    await saveGifts(admin.query, state({ checkout }), { ...gifts, tiers: [] }, now)
    expect(admin.operations()).toEqual(["RewardsDiscountDelete", "RewardsValidationDelete"])
  })

  it("gives the automatic discount limit its own error", async () => {
    const admin = fakeAdmin({
      RewardsDiscountCreate: {
        discountAutomaticAppCreate: { userErrors: [{ message: "Too many", code: "MAX_APP_DISCOUNTS" }] }
      }
    })
    await expect(saveGifts(admin.query, state(), gifts, now)).rejects.toEqual(new StoreLimitError("automaticDiscounts"))
  })

  it("leaves a custom gift out of checkout once its stock runs out", async () => {
    const admin = fakeAdmin()
    await saveGifts(admin.query, state({ stock: new Map([["g", 0]]) }), gifts, now)
    const [validation] = admin.calls
    expect(configOf(validation).tiers[0].customGifts).toEqual([])
  })
})

/** The settings a call wrote to a Rewards function. */
const configOf = (call: Call | undefined) => {
  const input = call?.variables.input
  const [metafield] = (input as { metafields: { value: string }[] }).metafields
  return JSON.parse(metafield.value)
}

describe("syncing checkout's gift settings", () => {
  const now = Date.parse("2026-12-12T12:00:00Z")
  const settings = { ...emptyRewardsSettings, gifts }

  /** Checkout as the page saved it at a time, with the settings it wrote. */
  async function saved(from: GiftSettings, at: number) {
    const admin = fakeAdmin()
    await saveGifts(admin.query, state({ settings: { ...settings, gifts: from } }), from, at)
    const [validation, discount] = admin.calls
    return {
      discount: {
        id: "discount",
        status: "ACTIVE" as const,
        startsAt: "2026-12-01T00:00:00Z",
        config: configOf(discount)
      },
      validation: { id: "validation", enabled: true, config: configOf(validation) },
      delivery: null
    }
  }

  it("writes nothing while checkout's settings are current", async () => {
    const admin = fakeAdmin()
    const checkout = await saved(gifts, now)
    expect(await syncGiftsCheckout(admin.query, state({ settings, checkout }), now)).toBe(false)
    expect(admin.operations()).toEqual([])
  })

  it("writes the checkout rule again when a custom gift runs out", async () => {
    const admin = fakeAdmin()
    const out = state({ settings, checkout: await saved(gifts, now), stock: new Map([["g", 0]]) })
    expect(await syncGiftsCheckout(admin.query, out, now)).toBe(true)
    expect(admin.operations()).toEqual(["RewardsValidationUpdate"])
  })

  it("writes the checkout rule again once a tier's own dates start", async () => {
    const tier = { ...gifts.tiers[0], startsAt: "2026-12-20T08:00:00Z", endsAt: "2026-12-25T08:00:00Z" }
    const scheduled = { ...gifts, tiers: [tier] }
    const checkout = await saved(scheduled, now)
    const later = state({ settings: { ...settings, gifts: scheduled }, checkout })
    const admin = fakeAdmin()
    expect(await syncGiftsCheckout(admin.query, later, Date.parse("2026-12-19T00:00:00Z"))).toBe(false)
    expect(await syncGiftsCheckout(admin.query, later, Date.parse("2026-12-21T00:00:00Z"))).toBe(true)
    expect(configOf(admin.calls.at(-1)).tiers[0].customGifts).toEqual(["Club Socks"])
  })
})
