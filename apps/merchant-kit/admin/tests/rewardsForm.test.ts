import { describe, expect, it } from "vitest"
import { type CustomGift, emptyRewardsSettings, type ProductGift } from "../../shared/rewards"
import type { GiftProduct } from "../../shared/rewardsAdmin"
import type { Zone } from "../../shared/rewardsShipping"
import {
  checkForm,
  giftSettings,
  giftState,
  offeredList,
  parseAmount,
  type RewardsForm,
  storeTime,
  toForm
} from "../src/rewards/rewardsForm"

const timeZone = "America/Los_Angeles"

const journal: ProductGift = {
  id: "g1",
  type: "product",
  productId: "gid://shopify/Product/1",
  variantId: "gid://shopify/ProductVariant/1",
  name: "Training Journal",
  description: "",
  count: 1,
  on: true
}

const socks: CustomGift = {
  id: "g2",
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

const product = (fields: Partial<GiftProduct> = {}): GiftProduct => ({
  variantId: journal.variantId,
  productId: journal.productId,
  handle: "training-journal",
  productTitle: "Training Journal",
  variantTitle: "Default Title",
  image: null,
  price: 25,
  cost: 8,
  availableForSale: true,
  inventory: 12,
  onlineStore: true,
  ...fields
})

const products = (fields: Partial<GiftProduct> = {}) => new Map([[journal.variantId, product(fields)]])

const zones: Zone[] = [
  {
    profileId: "profile-1",
    locationGroupId: "group-1",
    id: "us",
    name: "United States",
    countries: ["US"],
    rates: [
      {
        id: "free",
        rateDefinitionId: null,
        name: "Free shipping",
        active: true,
        price: 0,
        minimum: 375,
        conditionId: "condition"
      }
    ]
  }
]

const blank = toForm(emptyRewardsSettings, [], timeZone)

const withGifts = (gifts: Partial<RewardsForm["gifts"]>): RewardsForm => ({
  ...blank,
  gifts: { ...blank.gifts, on: true, ...gifts }
})

const messages = (form: RewardsForm, saved = blank, now = Date.parse("2026-12-12T12:00:00Z")) =>
  checkForm(form, saved, timeZone, now).map(({ field, message }) => `${field} ${message}`)

describe("amounts", () => {
  it("reads an amount to the cent, with or without thousands separators", () => {
    expect(parseAmount("1,234.567")).toBe(1234.57)
    expect(parseAmount(" 175 ")).toBe(175)
    expect(parseAmount("")).toBeNull()
    expect(parseAmount("abc")).toBeNull()
  })
})

describe("store times", () => {
  it("turns a date and time in the store's time zone into UTC", () => {
    expect(storeTime("2026-12-01", "00:00", timeZone)).toBe("2026-12-01T08:00:00.000Z")
    expect(storeTime("2026-07-01", "09:30", timeZone)).toBe("2026-07-01T16:30:00.000Z")
  })

  it("lands on the right side of a clock change", () => {
    expect(storeTime("2026-11-01", "03:00", timeZone)).toBe("2026-11-01T11:00:00.000Z")
    expect(storeTime("2026-03-08", "03:00", timeZone)).toBe("2026-03-08T10:00:00.000Z")
  })
})

describe("the form", () => {
  it("shows free shipping from its rates", () => {
    const settings = {
      ...emptyRewardsSettings,
      freeShipping: { ...emptyRewardsSettings.freeShipping, on: true, rateIds: ["free"] }
    }
    expect(toForm(settings, zones, timeZone).freeShipping).toMatchObject({
      on: true,
      minimum: "375.00",
      name: "Free shipping",
      zones: ["United States"]
    })
  })

  it("shows free shipping off once its rate was deleted in the shipping settings", () => {
    const settings = {
      ...emptyRewardsSettings,
      freeShipping: { ...emptyRewardsSettings.freeShipping, on: true, rateIds: ["deleted"] }
    }
    expect(toForm(settings, zones, timeZone).freeShipping.on).toBe(false)
  })

  it("saves the tiers lowest first", () => {
    const form = withGifts({
      tiers: [
        { id: "b", minimum: "275", gifts: [journal] },
        { id: "a", minimum: "175", gifts: [socks] }
      ]
    })
    expect(giftSettings(form.gifts, timeZone).tiers.map(({ id, minimum }) => [id, minimum])).toEqual([
      ["a", 175],
      ["b", 275]
    ])
  })
})

describe("checks before saving", () => {
  it("passes a form with nothing on", () => {
    expect(messages(blank)).toEqual([])
  })

  it("asks for free shipping's minimum, name and zones", () => {
    const form = { ...blank, freeShipping: { ...blank.freeShipping, on: true } }
    expect(messages(form)).toEqual([
      "freeShipping.minimum enterMinimum",
      "freeShipping.name enterRateName",
      "freeShipping.zones chooseZone"
    ])
  })

  it("asks for a tag when the customer rule needs one", () => {
    const form = withGifts({
      customers: { match: "any", tags: [] },
      tiers: [{ id: "a", minimum: "175", gifts: [socks] }]
    })
    expect(messages(form)).toEqual(["gifts.tags enterTag"])
  })

  it("asks for a tier when gifts are on", () => {
    expect(messages(withGifts({}))).toEqual(["gifts.tiers addTier"])
  })

  it("asks each tier for an amount of its own and a gift", () => {
    const form = withGifts({
      tiers: [
        { id: "a", minimum: "175", gifts: [socks] },
        { id: "b", minimum: "175.00", gifts: [journal] },
        { id: "c", minimum: "", gifts: [] }
      ]
    })
    expect(messages(form)).toEqual([
      "tier.b.minimum uniqueAmount",
      "tier.c.minimum enterAmount",
      "tier.c.gifts addGift"
    ])
  })

  it("asks for an end after the start", () => {
    const dates = { set: true, startDate: "2026-12-20", startTime: "00:00", endDate: "2026-12-19", endTime: "00:00" }
    const form = withGifts({ dates, tiers: [{ id: "a", minimum: "175", gifts: [socks] }] })
    expect(messages(form)).toEqual(["gifts.dates endAfterStart"])
  })

  it("asks for an end in the future only when the dates changed", () => {
    const dates = { set: true, startDate: "", startTime: "00:00", endDate: "2026-12-01", endTime: "00:00" }
    const form = withGifts({ dates, tiers: [{ id: "a", minimum: "175", gifts: [socks] }] })
    expect(messages(form)).toEqual(["gifts.dates endInFuture"])
    expect(messages(form, form)).toEqual([])
  })
})

describe("gifts", () => {
  it("says why a gift isn't offered", () => {
    expect(giftState(journal, products())).toBeNull()
    expect(giftState({ ...journal, on: false }, products())).toBe("off")
    expect(giftState(journal, new Map())).toBe("deleted")
    expect(giftState(journal, products({ onlineStore: false }))).toBe("notOnOnlineStore")
    expect(giftState(journal, products({ availableForSale: false }))).toBe("outOfStock")
    expect(giftState(socks, new Map())).toBeNull()
  })

  it("names a tier's offered gifts up to three, then counts them", () => {
    const tier = { id: "a", minimum: "175", gifts: [journal, socks] }
    expect(offeredList(tier, products())).toEqual({ kind: "names", names: ["Training Journal", "Club Socks"] })
    const many = [socks, { ...socks, id: "g3", name: "Stickers" }, { ...socks, id: "g4", name: "Lanyard" }, journal]
    expect(offeredList({ ...tier, gifts: many }, products())).toEqual({ kind: "count", count: 4 })
    expect(offeredList({ ...tier, gifts: [journal] }, new Map())).toBeNull()
  })
})
