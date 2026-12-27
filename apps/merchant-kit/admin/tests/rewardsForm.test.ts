import { describe, expect, it } from "vitest"
import { type CustomGift, emptyRewardsSettings, type ProductGift } from "../../shared/rewards"
import type { GiftProduct } from "../../shared/rewardsCatalog"
import type { Zone } from "../../shared/rewardsShipping"
import {
  checkForm,
  datesOverlap,
  type FormSources,
  giftSettings,
  giftState,
  newTier,
  hiddenTierReasons,
  offeredList,
  parseAmount,
  type RewardsForm,
  ruleChecks,
  stockChanges,
  storeTime,
  type TierField,
  toForm
} from "../src/rewards/rewardsForm"

const timeZone = "America/Los_Angeles"
const sources: FormSources = { timeZone, otherCurrencies: [], collections: new Map(), stock: new Map() }

/** A tier as typed, with no rules or amounts of its own. */
const tier = (id: string, minimum: string, gifts: TierField["gifts"], fields: Partial<TierField> = {}): TierField => ({
  ...newTier(),
  id,
  minimum,
  gifts,
  ...fields
})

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

const blank = toForm(emptyRewardsSettings, [], sources)

const withGifts = (gifts: Partial<RewardsForm["gifts"]>): RewardsForm => ({
  ...blank,
  gifts: { ...blank.gifts, on: true, ...gifts }
})

const now = Date.parse("2026-12-12T12:00:00Z")

const messages = (form: RewardsForm, saved = blank, otherCurrencies: string[] = []) =>
  checkForm(form, saved, { timeZone, otherCurrencies }, now).map(({ field, message }) => `${field} ${message}`)

describe("amounts", () => {
  it("preserves inactive market overrides by tier id and permits clearing an active one", () => {
    const field = toForm(emptyRewardsSettings, [], sources).gifts
    field.tiers = [tier("t1", "175", [socks], { amounts: { CAD: "", JPY: "30000" } })]
    const saved = giftSettings(field, timeZone)
    field.tiers[0].amounts = { CAD: "" }
    expect(giftSettings(field, timeZone, saved, ["CAD"]).tiers[0].amounts).toEqual({ JPY: 30000 })
  })
  it("rejects ambiguous or exponential threshold input", () => {
    for (const value of ["1,23", "1e3", "0xff", "1,2,3", "Infinity"]) {
      expect(parseAmount(value)).toBeNull()
    }
  })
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
    expect(toForm(settings, zones, sources).freeShipping).toMatchObject({
      on: true,
      minimum: "375.00",
      name: "Free shipping",
      zones: ["profile-1|group-1|us"]
    })
  })

  it("shows free shipping off once its rate was deleted in the shipping settings", () => {
    const settings = {
      ...emptyRewardsSettings,
      freeShipping: { ...emptyRewardsSettings.freeShipping, on: true, rateIds: ["deleted"] }
    }
    expect(toForm(settings, zones, sources).freeShipping.on).toBe(false)
  })

  it("saves the tiers lowest first", () => {
    const form = withGifts({ tiers: [tier("b", "275", [journal]), tier("a", "175", [socks])] })
    expect(giftSettings(form.gifts, timeZone).tiers.map(({ id, minimum }) => [id, minimum])).toEqual([
      ["a", 175],
      ["b", 275]
    ])
  })

  it("saves a tier's own amounts, customers and dates, leaving out blank amounts", () => {
    const club = tier("a", "175", [socks], {
      amounts: { CAD: "250", EUR: "", GBP: "0" },
      customers: { match: "any", tags: ["Club member"] },
      dates: { set: true, startDate: "2026-12-01", startTime: "00:00", endDate: "", endTime: "00:00" }
    })
    expect(giftSettings(withGifts({ tiers: [club] }).gifts, timeZone).tiers[0]).toMatchObject({
      amounts: { CAD: 250 },
      customers: { match: "any", tags: ["Club member"] },
      startsAt: "2026-12-01T08:00:00.000Z",
      endsAt: null
    })
  })

  it("saves what counts toward tiers, with all products as no rule", () => {
    const counting = { mode: "except" as const, collections: [{ id: "gid://shopify/Collection/9", title: "Sale" }] }
    expect(giftSettings(withGifts({ counting }).gifts, timeZone).counting).toEqual({
      mode: "except",
      collectionIds: ["gid://shopify/Collection/9"]
    })
    expect(giftSettings(withGifts({ counting: { ...counting, mode: "all" } }).gifts, timeZone).counting).toBeNull()
  })

  it("shows the saved counting collections that still exist and amounts for currencies the store still sells in", () => {
    const settings = {
      ...emptyRewardsSettings,
      gifts: {
        ...emptyRewardsSettings.gifts,
        counting: {
          mode: "only" as const,
          collectionIds: ["gid://shopify/Collection/9", "gid://shopify/Collection/8"]
        },
        tiers: [
          {
            id: "a",
            minimum: 175,
            amounts: { CAD: 250, JPY: 30000 },
            customers: null,
            startsAt: null,
            endsAt: null,
            gifts: [socks]
          }
        ]
      }
    }
    const collections = new Map([["gid://shopify/Collection/9", { id: "gid://shopify/Collection/9", title: "Sale" }]])
    const form = toForm(settings, [], {
      ...sources,
      otherCurrencies: ["CAD"],
      collections,
      stock: new Map([["g2", 4]])
    })
    expect(form.gifts.counting).toEqual({
      mode: "only",
      collections: [{ id: "gid://shopify/Collection/9", title: "Sale" }]
    })
    expect(form.gifts.tiers[0].amounts).toEqual({ CAD: "250.00" })
    expect(form.gifts.stock).toEqual({ g2: 4 })
  })
})

describe("stock changes", () => {
  const saved = withGifts({ tiers: [tier("a", "175", [socks])], stock: { g2: 40 } }).gifts

  it("sends only counts staff changed, so orders taken meanwhile aren't overwritten", () => {
    expect(stockChanges(saved, saved)).toEqual({})
    expect(stockChanges({ ...saved, stock: { g2: 12 } }, saved)).toEqual({ g2: 12 })
  })

  it("stops tracking a gift that's untracked or no longer in a tier", () => {
    expect(stockChanges({ ...saved, stock: {} }, saved)).toEqual({ g2: null })
    expect(stockChanges({ ...saved, tiers: [tier("a", "175", [journal])] }, saved)).toEqual({ g2: null })
  })

  it("starts tracking a new custom gift", () => {
    const hat = { ...socks, id: "g9", name: "Club Hat" }
    const added = { ...saved, tiers: [tier("a", "175", [socks, hat])], stock: { g2: 40, g9: 5 } }
    expect(stockChanges(added, saved)).toEqual({ g9: 5 })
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
    const form = withGifts({ customers: { match: "any", tags: [] }, tiers: [tier("a", "175", [socks])] })
    expect(messages(form)).toEqual(["gifts.tags enterTag"])
  })

  it("asks for a collection when only some products count", () => {
    const counting = { mode: "only" as const, collections: [] }
    expect(messages(withGifts({ counting, tiers: [tier("a", "175", [socks])] }))).toEqual([
      "gifts.collections chooseCollection"
    ])
  })

  it("asks for a tier when gifts are on", () => {
    expect(messages(withGifts({}))).toEqual(["gifts.tiers addTier"])
  })

  it("links duplicate amounts to the edited tier even if the unchanged one comes last", () => {
    const saved = withGifts({ tiers: [tier("a", "175", [socks]), tier("b", "275", [journal])] })
    const form = withGifts({ tiers: [tier("a", "275.00", [socks]), tier("b", "275", [journal])] })
    expect(messages(form, saved)).toEqual(["tier.a.minimum uniqueAmount"])
    expect(messages({ ...form, gifts: { ...form.gifts, on: false } }, saved)).toEqual(["tier.a.minimum uniqueAmount"])
  })

  it("asks each tier for an amount of its own and a gift", () => {
    const form = withGifts({
      tiers: [tier("a", "175", [socks]), tier("b", "175.00", [journal]), tier("c", "", [])]
    })
    expect(messages(form)).toEqual([
      "tier.b.minimum uniqueAmount",
      "tier.c.minimum enterAmount",
      "tier.c.gifts addGift"
    ])
  })

  it("asks for an end after the start", () => {
    const dates = { set: true, startDate: "2026-12-20", startTime: "00:00", endDate: "2026-12-19", endTime: "00:00" }
    const form = withGifts({ dates, tiers: [tier("a", "175", [socks])] })
    expect(messages(form)).toEqual(["gifts.dates endAfterStart"])
  })

  it("asks for an end in the future only when the dates changed", () => {
    const dates = { set: true, startDate: "", startTime: "00:00", endDate: "2026-12-01", endTime: "00:00" }
    const form = withGifts({ dates, tiers: [tier("a", "175", [socks])] })
    expect(messages(form)).toEqual(["gifts.dates endInFuture"])
    expect(messages(form, form)).toEqual([])
  })

  it("checks a tier's own customers and dates the same way", () => {
    const dates = { set: true, startDate: "2026-12-20", startTime: "00:00", endDate: "2026-12-19", endTime: "00:00" }
    const club = tier("a", "175", [socks], { customers: { match: "any", tags: [] }, dates })
    expect(messages(withGifts({ tiers: [club] }))).toEqual(["tier.a.rules enterTag", "tier.a.rules endAfterStart"])
    expect(ruleChecks(club, club.dates, timeZone, now)).toEqual([
      { field: "tags", message: "enterTag" },
      { field: "dates", message: "endAfterStart" }
    ])
  })

  it("asks each currency's amounts to rise with the tiers, naming the lower tier's", () => {
    const form = withGifts({
      tiers: [
        tier("b", "275", [journal], { amounts: { CAD: "240" } }),
        tier("a", "175", [socks], { amounts: { CAD: "250", EUR: "170" } }),
        tier("c", "375", [socks], { amounts: { EUR: "", CAD: "abc" } })
      ]
    })
    const problems = checkForm(form, blank, { timeZone, otherCurrencies: ["CAD", "EUR"] }, now)
    expect(problems.map(({ field, message }) => `${field} ${message}`)).toEqual([
      "currency.CAD.b moreThanTier",
      "currency.CAD.c enterAmount"
    ])
    expect(problems[0].before).toEqual({ currency: "CAD", amount: 250, minimum: 175 })
  })

  it("asks for 100 tags or fewer across every rule, on the rule that goes past it", () => {
    const tags = (from: number, count: number) => Array.from({ length: count }, (_, index) => `Tag ${from + index}`)
    const club = (id: string, tagged: string[]) =>
      tier(id, id === "a" ? "175" : "275", [socks], { customers: { match: "any", tags: tagged } })
    const form = withGifts({
      customers: { match: "none", tags: tags(0, 60) },
      tiers: [club("a", tags(30, 40)), club("b", tags(70, 31))]
    })
    expect(messages(form)).toEqual(["tier.b.rules tooManyTags"])
    expect(messages(withGifts({ ...form.gifts, tiers: [club("a", tags(30, 40)), club("b", tags(0, 31))] }))).toEqual([])
  })

  it("keeps all selected recipient tags and rejects empty, duplicate and invalid choices", () => {
    const form = withGifts({ oncePerCustomer: true, tiers: [tier("a", "175", [socks])] })
    expect(form.gifts.exclusionTags).toEqual(["Rewards gift"])
    for (const exclusionTags of [[], [" "], ["VIP", "vip"], ["a,b"], ["x".repeat(256)]]) {
      expect(messages(withGifts({ ...form.gifts, exclusionTags }))).toEqual([
        "gifts.exclusionTags invalidExclusionTags"
      ])
    }
    const selected = ["Rewards gift", "Club recipient"]
    const gifts = giftSettings({ ...form.gifts, exclusionTags: selected }, timeZone)
    expect(gifts.exclusionTags).toEqual(selected)
    expect(toForm({ ...emptyRewardsSettings, gifts }, [], sources).gifts.exclusionTags).toEqual(selected)
  })

  it("blocks unfinished tags even when the merchant already selected a valid tag", () => {
    const form = withGifts({
      customers: { match: "any", tags: ["Member"], pendingTag: "Partner" },
      oncePerCustomer: true,
      pendingExclusionTag: "Unfinished,",
      tiers: [tier("a", "175", [socks])]
    })
    expect(messages(form)).toEqual(["gifts.tags pendingTag", "gifts.exclusionTags invalidTag"])
    expect(messages(withGifts({ ...form.gifts, pendingExclusionTag: " rewards GIFT " }))).toEqual([
      "gifts.tags pendingTag",
      "gifts.exclusionTags duplicateTag"
    ])
    expect(ruleChecks(form.gifts, form.gifts.dates, timeZone, now)).toEqual([{ field: "tags", message: "pendingTag" }])
  })

  it("counts each distinct recipient tag toward the 100", () => {
    const form = withGifts({
      customers: { match: "any", tags: Array.from({ length: 100 }, (_, index) => `Tag ${index}`) },
      tiers: [tier("a", "175", [socks])]
    })
    expect(messages(form)).toEqual([])
    expect(messages({ ...form, gifts: { ...form.gifts, oncePerCustomer: true } })).toEqual([
      "gifts.exclusionTags tooManyTags"
    ])
  })

  it("leaves blank currency amounts alone, since they convert", () => {
    const form = withGifts({ tiers: [tier("a", "175", [socks], { amounts: { CAD: "" } })] })
    expect(messages(form, blank, ["CAD"])).toEqual([])
  })
})

describe("gifts", () => {
  it("says why a gift isn't offered", () => {
    expect(giftState(journal, products(), {})).toBeNull()
    expect(giftState({ ...journal, on: false }, products(), {})).toBe("off")
    expect(giftState(journal, new Map(), {})).toBe("deleted")
    expect(giftState(journal, products({ onlineStore: false }), {})).toBe("notOnOnlineStore")
    expect(giftState(journal, products({ availableForSale: false }), {})).toBe("outOfStock")
    expect(giftState(socks, new Map(), {})).toBeNull()
    expect(giftState(socks, new Map(), { g2: 3 })).toBeNull()
    expect(giftState(socks, new Map(), { g2: 0 })).toBe("outOfStock")
  })

  it("names a tier's offered gifts up to three, then counts them", () => {
    const pair = tier("a", "175", [journal, socks])
    expect(offeredList(pair, products(), {})).toEqual({ kind: "names", names: ["Training Journal", "Club Socks"] })
    const many = [socks, { ...socks, id: "g3", name: "Stickers" }, { ...socks, id: "g4", name: "Lanyard" }, journal]
    expect(offeredList({ ...pair, gifts: many }, products(), {})).toEqual({ kind: "count", count: 4 })
    expect(offeredList({ ...pair, gifts: [journal] }, new Map(), {})).toBeNull()
  })

  it("reports every cause only while the whole tier is unavailable", () => {
    const pair = tier("a", "175", [socks, journal])
    expect(hiddenTierReasons(pair, new Map(), {})).toBeNull()
    expect(hiddenTierReasons(tier("a", "175", []), products(), {})).toBeNull()
    expect(hiddenTierReasons(pair, new Map(), { g2: 0 })).toEqual(
      new Map([
        ["outOfStock", 1],
        ["deleted", 1]
      ])
    )
    expect(hiddenTierReasons(pair, products({ availableForSale: false }), { g2: 0 })).toEqual(
      new Map([["outOfStock", 2]])
    )
    expect(
      hiddenTierReasons(tier("a", "175", [{ ...socks, on: false }, journal]), products({ onlineStore: false }), {})
    ).toEqual(
      new Map([
        ["off", 1],
        ["notOnOnlineStore", 1]
      ])
    )
  })

  it("counts a custom gift that ran out as not offered", () => {
    expect(offeredList(tier("a", "175", [socks]), new Map(), { g2: 0 })).toBeNull()
  })
})

describe("tier dates", () => {
  it("tells whether a tier's dates fall within the dates for all gifts", () => {
    const december = { startsAt: "2026-12-01T08:00:00Z", endsAt: "2027-01-01T08:00:00Z" }
    expect(datesOverlap({ startsAt: "2026-12-20T08:00:00Z", endsAt: null }, december)).toBe(true)
    expect(datesOverlap({ startsAt: "2027-01-05T08:00:00Z", endsAt: "2027-01-31T08:00:00Z" }, december)).toBe(false)
    expect(datesOverlap({ startsAt: null, endsAt: null }, december)).toBe(true)
  })
})
