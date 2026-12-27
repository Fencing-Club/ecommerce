import { describe, expect, it } from "vitest"
import type { BundleDiscount } from "../shared/adminApi"
import { conflicts, datesMeet, freePacks, type Member, resolveConflict } from "../shared/coverage"
import type { OfferConfig } from "../shared/offer"
import { liveOffers } from "../shared/storefrontOffers"

const weaponParts = "gid://shopify/Collection/1"
const branded = "gid://shopify/Collection/2"
const cord = "gid://shopify/Product/10"

const config = (changes: Partial<OfferConfig>): OfferConfig => ({
  packs: [{ quantity: 2, percent: 5 }],
  count: "variant",
  defaultQuantity: null,
  popularQuantity: null,
  includeCollectionIds: [],
  includeProductIds: [],
  excludeCollectionIds: [],
  excludeProductIds: [],
  ...changes
})

const discount = (id: number, title: string, createdAt: string, offer: OfferConfig): BundleDiscount => ({
  id: `gid://shopify/DiscountAutomaticNode/${id}`,
  discountId: `gid://shopify/DiscountAutomaticApp/${id}`,
  title,
  status: "ACTIVE",
  startsAt: "2026-12-01T00:00:00Z",
  endsAt: null,
  createdAt,
  updatedAt: createdAt,
  usageCount: 0,
  functionId: "function",
  combinesWithShipping: true,
  combinesWithOrderDiscounts: false,
  config: offer
})

const member = (id: string, title: string, collectionIds: string[], price = 10): Member => ({
  id,
  title,
  price,
  collectionIds: new Set(collectionIds)
})

const standardConfig = config({ includeProductIds: [cord] })
const bulkConfig = config({ includeCollectionIds: [weaponParts] })
const brandedConfig = config({ includeCollectionIds: [branded] })
const standard = discount(1, "Standard", "2026-12-01T00:00:00Z", standardConfig)
const bulk = discount(2, "Bulk", "2026-12-02T00:00:00Z", bulkConfig)
const brandedOffer = discount(3, "Branded", "2026-12-03T00:00:00Z", brandedConfig)

describe("conflicts", () => {
  it("finds a picked product that sits in another offer's collection, newest offer first", () => {
    const found = conflicts(liveOffers([standard, bulk]), [member(cord, "Body cord", [weaponParts])])
    expect(found.map(({ product, offers }) => [product.title, offers.map((o) => o.discount.title)])).toEqual([
      ["Body cord", ["Bulk", "Standard"]]
    ])
  })

  it("finds a product in two offers' different collections", () => {
    const screws = member("gid://shopify/Product/11", "Tip screws", [weaponParts, branded])
    const found = conflicts(liveOffers([bulk, brandedOffer]), [screws])
    expect(found.map(({ offers }) => offers.map((o) => o.discount.title))).toEqual([["Branded", "Bulk"]])
  })

  it("leaves out a product that one of the offers excludes", () => {
    const excluding = discount(
      4,
      "Bulk without cords",
      "2026-12-04T00:00:00Z",
      config({ includeCollectionIds: [weaponParts], excludeProductIds: [cord] })
    )
    expect(conflicts(liveOffers([standard, excluding]), [member(cord, "Body cord", [weaponParts])])).toEqual([])
  })

  it("ignores offers that have ended", () => {
    const ended: BundleDiscount = { ...bulk, status: "EXPIRED" }
    expect(conflicts(liveOffers([standard, ended]), [member(cord, "Body cord", [weaponParts])])).toEqual([])
  })
})

describe("resolveConflict", () => {
  const tipScrew = member("gid://shopify/Product/20", "Tip screw", [weaponParts, branded])
  const brandedSpring = member("gid://shopify/Product/21", "Branded spring", [weaponParts, branded])
  const plainSpring = member("gid://shopify/Product/22", "Spring", [weaponParts])
  const bodyCord = member(cord, "Body cord", [weaponParts])

  it("excludes a product the kept offer picked", () => {
    const scope = resolveConflict(standardConfig, bulkConfig, [bodyCord], [bodyCord, plainSpring])
    expect(scope).toMatchObject({ excludeCollectionIds: [], excludeProductIds: [cord] })
  })

  it("takes a picked product off the other offer's list instead of excluding it", () => {
    const scope = resolveConflict(bulkConfig, standardConfig, [bodyCord], [bodyCord])
    expect(scope).toMatchObject({ includeProductIds: [], excludeCollectionIds: [], excludeProductIds: [] })
  })

  it("excludes the kept offer's whole collection when it covers all of it", () => {
    const members = [tipScrew, brandedSpring, plainSpring]
    const scope = resolveConflict(brandedConfig, bulkConfig, [tipScrew, brandedSpring], members)
    expect(scope).toMatchObject({ excludeCollectionIds: [branded], excludeProductIds: [] })
  })

  it("excludes products one by one when the kept offer leaves some of its collection out", () => {
    const keep = config({ includeCollectionIds: [branded], excludeProductIds: [brandedSpring.id] })
    const scope = resolveConflict(keep, bulkConfig, [tipScrew], [tipScrew, brandedSpring, plainSpring])
    expect(scope).toMatchObject({ excludeCollectionIds: [], excludeProductIds: [tipScrew.id] })
  })
})

describe("freePacks", () => {
  const screw = member("gid://shopify/Product/30", "Tip screw", [weaponParts], 1.5)
  const grip = member("gid://shopify/Product/31", "Grip", [weaponParts], 6.45)

  it("finds every pack that gives products away, smallest first", () => {
    const packs = [
      { quantity: 10, amount: 7 },
      { quantity: 5, amount: 2 }
    ]
    expect(freePacks(packs, [screw, grip])).toEqual([
      { pack: packs[1], products: [screw] },
      { pack: packs[0], products: [screw, grip] }
    ])
  })

  it("finds nothing for percentages or amounts below every price", () => {
    expect(freePacks([{ quantity: 5, percent: 99 }], [screw])).toEqual([])
    expect(freePacks([{ quantity: 5, amount: 1.49 }], [screw])).toEqual([])
  })
})

describe("datesMeet", () => {
  const dates = (startsAt: string, endsAt: string | null = null) => ({ startsAt, endsAt })

  it("tells offers that run at the same time from one that replaces another", () => {
    const regular = dates("2026-12-01T00:00:00Z", "2027-01-01T00:00:00Z")
    expect(datesMeet(regular, dates("2027-01-01T00:00:00Z"))).toBe(false)
    expect(datesMeet(regular, dates("2026-12-20T00:00:00Z"))).toBe(true)
    expect(datesMeet(dates("2026-12-01T00:00:00Z"), dates("2030-01-01T00:00:00Z"))).toBe(true)
  })

  it("leaves out an offer that never runs alongside the others", () => {
    const sale = discount(4, "Sale", "2026-12-04T00:00:00Z", bulkConfig)
    const found = conflicts(
      liveOffers([
        { ...sale, startsAt: "2027-01-01T00:00:00Z" },
        { ...bulk, endsAt: "2027-01-01T00:00:00Z" }
      ]),
      [member(cord, "Body cord", [weaponParts])]
    )
    expect(found).toEqual([])
  })
})
