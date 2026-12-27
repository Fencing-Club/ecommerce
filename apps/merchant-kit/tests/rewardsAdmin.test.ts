import { describe, expect, it } from "vitest"
import type { AdminQuery } from "../shared/adminApi"
import { emptyRewardsSettings, type FreeShippingSettings, type GiftSettings } from "../shared/rewards"
import {
  assertCurrentRewards,
  reconcileShipping,
  saveRewardsSettings,
  StaleRewardsError,
  type RewardsState,
  saveFreeShipping,
  saveGifts,
  StoreLimitError,
  syncStorefrontRewards,
  syncGiftsCheckout
} from "../shared/rewardsAdmin"
import { shippingRecovery } from "../shared/rewardsJournal"
import { fetchZones } from "../shared/rewardsProfiles"
import { freeShippingZones, type FreeShippingForm, ratesFingerprint, type Zone } from "../shared/rewardsShipping"
import { FreeShippingChangedError } from "../shared/shippingModel"

const zones: Zone[] = [
  {
    profileName: "General",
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
    name: zone.profileName,
    profileLocationGroups: [
      {
        locationGroup: { id: zone.locationGroupId },
        locationGroupZones: {
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [
            {
              zone: {
                id: zone.id,
                name: zone.name,
                countries: [{ code: { countryCode: "US", restOfWorld: false }, provinces: [] }]
              },
              methodDefinitions: {
                pageInfo: { hasNextPage: false, endCursor: null },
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
    if (operation === "ShippingModel") {
      return respond(answers.ShippingModel ?? { shop: { features: { marketDrivenShipping: false } } })
    }
    calls.push({ operation, variables: options?.variables ?? {} })
    if (operation === "RewardsProfiles") {
      return respond(
        answers.RewardsProfiles ?? {
          deliveryProfiles: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [{ id: current[0].profileId }] }
        }
      )
    }
    if (operation === "RewardsZones") {
      return respond(answers.RewardsZones ?? zonesResponse(current[0]))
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

const form: FreeShippingForm = {
  minimum: 300,
  name: "Free shipping",
  zones: [[zones[0].profileId, zones[0].locationGroupId, zones[0].id].join("|")],
  ownMinimums: []
}
const members = { match: "any" as const, tags: ["Member"] }

describe("Rewards concurrent edits", () => {
  const current = {
    id: state().shop.id,
    currencyCode: "USD",
    ianaTimezone: state().shop.timeZone,
    enabledPresentmentCurrencies: ["USD"],
    settings: { compareDigest: "saved" }
  }
  it("checks the shop, currency and settings fingerprint before the first side effect", async () => {
    for (const shop of [
      current,
      { ...current, id: "other" },
      { ...current, currencyCode: "JPY" },
      { ...current, enabledPresentmentCurrencies: ["USD", "GBP"] }
    ]) {
      const admin = fakeAdmin({ RewardsShop: { shop } })
      await expect(
        assertCurrentRewards(admin.query, state({ digest: shop === current ? "old" : "saved" }))
      ).rejects.toBeInstanceOf(StaleRewardsError)
      expect(admin.operations()).toEqual(["RewardsShop"])
    }
  })
  it("requires the original digest again on the settings write", async () => {
    const admin = fakeAdmin({
      RewardsShop: { shop: current },
      RewardsMetafieldsSet: { metafieldsSet: { userErrors: [] } }
    })
    const initial = state({ digest: "saved" })
    await assertCurrentRewards(admin.query, initial)
    await saveRewardsSettings(admin.query, initial, initial.settings)
    expect(admin.calls[1].variables.metafields).toMatchObject([{ compareDigest: "saved", ownerId: current.id }])
  })
  it("blocks a retry when a competing writer wins after the preflight", async () => {
    const admin = fakeAdmin({
      RewardsMetafieldsSet: { metafieldsSet: { userErrors: [{ code: "STALE_OBJECT", message: "Edited elsewhere" }] } }
    })
    await expect(saveRewardsSettings(admin.query, state(), state().settings)).rejects.toBeInstanceOf(StaleRewardsError)
  })
})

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

  it("blocks new and existing title-based restrictions before any mutation", async () => {
    const admin = fakeAdmin()
    await expect(save(admin, { customers: members })).rejects.toBeInstanceOf(FreeShippingChangedError)
    await expect(
      save(
        admin,
        {},
        state({ checkout: { discount: null, validation: null, delivery: { id: "rule", enabled: true } } })
      )
    ).rejects.toBeInstanceOf(FreeShippingChangedError)
    expect(admin.operations()).toEqual([])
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

  it("publishes exact variant references with the copy even when the JSON is already current", async () => {
    const admin = fakeAdmin({ RewardsMetafieldsSet: { metafieldsSet: { userErrors: [] } } })
    const variantId = "gid://shopify/ProductVariant/251"
    const productId = "gid://shopify/Product/21"
    const product = {
      variantId,
      productId,
      handle: "journal",
      productTitle: "Journal",
      variantTitle: "Blue",
      image: null,
      price: 8,
      cost: 3,
      availableForSale: true,
      inventory: 5,
      onlineStore: true
    }
    const choice = {
      type: "product" as const,
      variantId,
      productId,
      id: "book",
      description: "",
      count: 1,
      on: true,
      name: "Journal"
    }
    const current = state({
      products: new Map([[variantId, product]]),
      settings: { ...settings, gifts: { ...gifts, tiers: [{ ...gifts.tiers[0], gifts: [choice] }] } },
      checkout: await saved(gifts, now)
    })
    current.copy = await syncStorefrontRewards(admin.query, current)
    await syncStorefrontRewards(admin.query, current)
    expect(admin.calls[1].variables.metafields).toMatchObject([
      { key: "storefront-rewards" },
      {
        key: "rewards-variants",
        type: "list.variant_reference",
        value: JSON.stringify([variantId]),
        compareDigest: null
      }
    ])
    current.variantRefs = { jsonValue: [variantId], compareDigest: "current" }
    await syncStorefrontRewards(admin.query, current)
    expect(admin.calls).toHaveLength(2)
  })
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
    expect(configOf(admin.calls.at(-1)).tiers[0].customGifts).toEqual(["g"])
  })
})

describe("shipping save recovery", () => {
  const pendingShipping = {
    pending: true,
    started: 1,
    baseline: zones,
    save: { settings: freeShipping, form, fingerprint: ratesFingerprint(zones, ["free"]) },
    active: true,
    digest: null,
    rule: null
  }
  const edited = (minimum: number) => [{ ...zones[0], rates: [{ ...zones[0].rates[0], minimum }] }]
  const interrupted = (current: Zone[]) =>
    state({ digest: null, shippingDigest: "pending", pendingShipping, zones: current, shippingBlocked: true })
  it("separates failed, completed, recent and conflicting operations", () => {
    expect(shippingRecovery(interrupted(zones), 9)).toBeNull()
    expect(shippingRecovery(interrupted(zones))?.kind).toBe("retry")
    expect(shippingRecovery(interrupted(edited(300)))?.kind).toBe("finish")
    expect(shippingRecovery(interrupted(edited(310)))?.kind).toBe("review")
    const restricted = {
      ...interrupted(edited(300)),
      checkout: { discount: null, validation: null, delivery: { enabled: true, id: "old" } }
    }
    expect(shippingRecovery(restricted)?.kind).toBe("restricted")
  })
  it("rechecks the current profile and clears only the observed journal with a single atomic publication", async () => {
    const current = edited(300)
    const admin = fakeAdmin(
      {
        RewardsShop: {
          shop: {
            id: state().shop.id,
            currencyCode: "USD",
            ianaTimezone: state().shop.timeZone,
            enabledPresentmentCurrencies: ["USD"],
            settings: null,
            shippingSave: { compareDigest: "pending" }
          }
        },
        RewardsMetafieldsSet: { metafieldsSet: { userErrors: [] } }
      },
      current
    )
    await reconcileShipping(admin.query, interrupted(current), "finish")
    expect(admin.operations()).toEqual(["RewardsShop", "RewardsMetafieldsSet"])
    expect(admin.calls.at(-1)?.variables.metafields).toMatchObject([
      { key: "rewards-shipping-save", compareDigest: "pending" },
      { key: "rewards-settings" },
      { key: "storefront-rewards" }
    ])
    await expect(reconcileShipping(admin.query, interrupted(zones), "retry")).rejects.toBeInstanceOf(
      FreeShippingChangedError
    )
  })
  it("reserves a journal before a profile failure and leaves settings untouched", async () => {
    const admin = fakeAdmin({
      RewardsMetafieldsSet: { metafieldsSet: { userErrors: [] } },
      RewardsShop: {
        shop: { id: state().shop.id, shippingSave: { compareDigest: "pending", jsonValue: { pending: true } } }
      },
      RewardsProfileUpdate: { deliveryProfileUpdate: { userErrors: [{ message: "Interrupted" }] } }
    })
    await expect(save(admin)).rejects.toThrow("Interrupted")
    expect(admin.operations()).toEqual(["RewardsMetafieldsSet", "RewardsShop", "RewardsProfileUpdate"])
  })
})

it("never adopts a new matching method after a lost response", () => {
  const baseline = [{ ...zones[0], rates: [] }]
  const settings = { ...freeShipping, rateIds: [] }
  const pendingShipping = {
    pending: true,
    started: 1,
    baseline,
    active: true,
    digest: null,
    rule: null,
    save: { settings, form: { ...form, minimum: 375 }, fingerprint: ratesFingerprint(baseline, []) }
  }
  const current = state({
    settings: { ...emptyRewardsSettings, freeShipping: settings },
    digest: null,
    pendingShipping
  })
  expect(shippingRecovery(current)?.kind).toBe("review")
})

it("keeps provincial coverage out of country and wildcard estimates and invalidates a reviewed save", async () => {
  const data = zonesResponse(zones[0])
  const country = data.deliveryProfile.profileLocationGroups[0].locationGroupZones.nodes[0].zone.countries[0]
  Object.assign(country, { code: { countryCode: "CA", restOfWorld: false }, provinces: [{ code: "BC" }] })
  const read = () => fetchZones(fakeAdmin({ RewardsZones: data }).query)
  const limited = await read()
  expect(limited[0].regions).toEqual(["CA-BC"])
  expect(freeShippingZones([...limited, { ...zones[0], id: "world", countries: ["*"] }], ["free"])).toEqual([])
  Object.assign(country, { provinces: [] })
  const all = await read()
  expect(freeShippingZones(all, ["free"])).toEqual([{ minimum: 375, countries: ["CA"] }])
  expect(ratesFingerprint(all, ["free"])).not.toBe(ratesFingerprint(limited, ["free"]))
  Object.assign(country.code, { countryCode: null })
  await expect(read()).rejects.toThrow("Incomplete shipping country")
})

it("rejects incomplete shipping connections", async () => {
  for (const pageInfo of [
    undefined,
    {},
    { hasNextPage: true, endCursor: null },
    { hasNextPage: "false", endCursor: null }
  ]) {
    const data = zonesResponse(zones[0])
    const group = data.deliveryProfile.profileLocationGroups[0].locationGroupZones
    Object.assign(group.nodes[0].methodDefinitions, { pageInfo })
    await expect(fetchZones(fakeAdmin({ RewardsZones: data }).query)).rejects.toThrow(/shipping/)
    Object.assign(group.nodes[0].methodDefinitions, { pageInfo: { hasNextPage: false, endCursor: null } })
    Object.assign(group, { pageInfo })
    await expect(fetchZones(fakeAdmin({ RewardsZones: data }).query)).rejects.toThrow(/shipping/)
    await expect(
      fetchZones(fakeAdmin({ RewardsProfiles: { deliveryProfiles: { nodes: [], pageInfo } } }).query)
    ).rejects.toThrow(/shipping/)
  }
})

it("reads each group's zones and each zone's methods with independent cursors", async () => {
  const { query: profiles } = fakeAdmin()
  const calls: string[] = []
  const query: AdminQuery = async (document, options) => {
    if (document.includes("RewardsProfiles") || document.includes("ShippingModel")) {
      return profiles(document, options)
    }
    const { after, methodsAfter } = options?.variables ?? {}
    calls.push(JSON.stringify([after, methodsAfter]))
    const data = zonesResponse(zones[0])
    const groups = data.deliveryProfile.profileLocationGroups
    groups.push(structuredClone(groups[0]))
    for (const [index, group] of groups.entries()) {
      group.locationGroup.id = "group-" + index
      const page = group.locationGroupZones
      const row = page.nodes[0]
      const nextZone = "zones-" + index
      const id = after === nextZone ? "next-" + index : "first-" + index
      row.zone.id = id
      const nextMethod = "methods-" + id
      row.methodDefinitions.nodes[0].id = methodsAfter === nextMethod ? "more-" + id : "rate-" + id
      Object.assign(page.pageInfo, { hasNextPage: after !== nextZone, endCursor: nextZone })
      Object.assign(row.methodDefinitions.pageInfo, { hasNextPage: methodsAfter !== nextMethod, endCursor: nextMethod })
    }
    return Response.json({ data }).json()
  }
  const found = await fetchZones(query)
  expect(found.map((z) => z.id)).toEqual(["first-0", "next-0", "first-1", "next-1"])
  expect(found.every((z) => z.rates.length === 2 && z.rates[1].id === "more-" + z.id)).toBe(true)
  expect(calls).toHaveLength(7)
})
