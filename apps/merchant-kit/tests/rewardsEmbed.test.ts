import { readFileSync } from "node:fs"
import { createContext, runInContext } from "node:vm"
import { describe, expect, it } from "vitest"

type Gift = {
  id: string
  type: "product" | "custom"
  name: string
  count: number
  available: boolean
  variantId?: string
  value?: number | null
}
type Tier = { id: string; minimum: number; attribute: string; gifts: Gift[] }
type Reward = { startsAt: string | null; endsAt: string | null }
type Data = {
  rate: number
  shipping: (Reward & { minimum: number }) | null
  gifts: (Reward & { tiers: Tier[] }) | null
}
type Item = {
  key: string
  variant_id: number
  quantity: number
  original_line_price: number
  properties: object
  gift_card?: boolean
}
type Cart = { total_price: number; items: Item[]; attributes: Record<string, string> }
type Stop = { kind: string; amount: number; total: number }
type Plan = { updates: Record<string, number>; attributes: Record<string, string>; add: object[] }
type Api = {
  progress: (data: Data, cart: Cart, now: number) => { stops: Stop[]; next: Stop | null; fill: number }
  giftWords: (gifts: Gift[], text: Record<string, string>, locale: string, forMessage: boolean) => string
  gifts: {
    syncPlan: (data: Data, cart: Cart, now: number) => Plan
    choosePlan: (tier: Tier, gift: Gift, cart: Cart) => Plan
    chosenGift: (tier: Tier, cart: Cart) => Gift | null
  }
}

const isApi = (value: unknown): value is Api =>
  typeof value === "object" && value !== null && "progress" in value && "gifts" in value

/** The storefront scripts as the browser runs them, without a page: only their pure parts load. */
function loadScripts() {
  const context = createContext({})
  for (const file of ["rewards.js", "rewards-gifts.js"]) {
    runInContext(readFileSync(new URL(`../extensions/storefront/assets/${file}`, import.meta.url), "utf8"), context)
  }
  const api: unknown = context.MerchantKitRewards
  if (!isApi(api)) {
    throw new Error("The scripts didn't set MerchantKitRewards")
  }
  return api
}

const api = loadScripts()
/** Results from the scripts' own realm, as plain values. */
const plain = <T>(value: T): T => structuredClone(value)

const text = {
  freeGift: "a free [gift]",
  freeGiftSet: "free [gift]",
  freeGiftChoice: "a free gift: [gifts]",
  freeGiftChoiceMany: "a choice of [total] free gifts",
  giftChoice: "Choice of [total] gifts"
}
const now = Date.parse("2026-12-12T12:00:00Z")
const journal: Gift = { id: "g1", type: "product", name: "Journal", count: 1, available: true, variantId: "11" }
const protectors: Gift = { id: "g2", type: "custom", name: "Point Protectors", count: 3, available: true, value: 12 }
const socks: Gift = { id: "g3", type: "custom", name: "Club Socks", count: 1, available: true, value: null }
const tape: Gift = { id: "g4", type: "product", name: "Point Tape", count: 1, available: true, variantId: "12" }

const tier175: Tier = { id: "t1", minimum: 175, attribute: "Free gift at $175", gifts: [protectors] }
const tier275: Tier = { id: "t2", minimum: 275, attribute: "Free gift at $275", gifts: [journal] }
const choiceTier: Tier = { id: "t3", minimum: 100, attribute: "Free gift at $100", gifts: [socks, tape] }

const data = (overrides: Partial<Data> = {}): Data => ({
  rate: 1,
  shipping: { minimum: 375, startsAt: null, endsAt: null },
  gifts: { startsAt: null, endsAt: null, tiers: [tier175, tier275] },
  ...overrides
})
const item = (key: string, price: number, properties: object = {}, variant = 1): Item => ({
  key,
  variant_id: variant,
  quantity: 1,
  original_line_price: price,
  properties
})
const cart = (items: Item[], total?: number, attributes: Record<string, string> = {}): Cart => ({
  items,
  total_price:
    total ?? items.reduce((sum, line) => sum + (Object.keys(line.properties).length ? 0 : line.original_line_price), 0),
  attributes
})

describe("the rewards bar", () => {
  it("orders the rewards by amount and names the next one the cart hasn't reached", () => {
    const { stops, next, fill } = plain(api.progress(data(), cart([item("a", 20000)]), now))

    expect(stops.map(({ kind, amount }) => [kind, amount])).toEqual([
      ["gift", 17500],
      ["gift", 27500],
      ["shipping", 37500]
    ])
    expect(next).toMatchObject({ kind: "gift", amount: 27500, total: 20000 })
    expect(fill).toBeCloseTo((20000 * 100) / 37500)
  })

  it("counts gifts before discounts and free shipping after them, leaving gift lines out", () => {
    const lines = [item("a", 37000), item("gift", 1500, { _reward: "t2" }, 11)]
    const { stops } = plain(api.progress(data(), cart(lines, 33000), now))

    expect(stops.find(({ kind }) => kind === "shipping")?.total).toBe(33000)
    expect(stops.find(({ kind }) => kind === "gift")?.total).toBe(37000)
  })

  it("counts gift cards toward free shipping but not toward gifts", () => {
    const lines = [item("a", 10000), { ...item("card", 20000), gift_card: true }]
    const { stops } = plain(api.progress(data(), cart(lines), now))

    expect(stops.find(({ kind }) => kind === "shipping")?.total).toBe(30000)
    expect(stops.find(({ kind }) => kind === "gift")?.total).toBe(10000)
  })

  it("converts amounts at the cart's rate and fills the track once every reward is reached", () => {
    const { stops, next, fill } = plain(api.progress(data({ rate: 1.35 }), cart([item("a", 60000)]), now))

    expect(stops.map(({ amount }) => amount)).toEqual([23625, 37125, 50625])
    expect(next).toBeNull()
    expect(fill).toBe(100)
  })

  it("leaves out rewards outside their dates and tiers whose gifts are all unavailable", () => {
    const ended = { minimum: 375, startsAt: null, endsAt: "2026-12-01T00:00:00Z" }
    const soldOut = { ...tier275, gifts: [{ ...journal, available: false }] }
    const gifts = { startsAt: null, endsAt: null, tiers: [tier175, soldOut] }
    const { stops } = plain(api.progress(data({ shipping: ended, gifts }), cart([item("a", 100)]), now))

    expect(stops.map(({ amount }) => amount)).toEqual([17500])
  })

  it.each([
    [[journal], "a free Journal", "Journal"],
    [[protectors], "free Point Protectors", "Point Protectors"],
    [[journal, protectors], "a free gift: Journal or Point Protectors", "Journal or Point Protectors"],
    [
      [journal, protectors, socks],
      "a free gift: Journal, Point Protectors, or Club Socks",
      "Journal, Point Protectors, or Club Socks"
    ],
    [[journal, protectors, socks, tape], "a choice of 4 free gifts", "Choice of 4 gifts"]
  ])("words a tier of %# gifts by its gifts and their count", (gifts, message, marker) => {
    expect(api.giftWords(gifts, text, "en", true)).toBe(message)
    expect(api.giftWords(gifts, text, "en", false)).toBe(marker)
  })
})

describe("keeping gifts in step with the cart", () => {
  const sync = (lines: Item[], attributes: Record<string, string> = {}, setup = data()) =>
    plain(api.gifts.syncPlan(setup, cart(lines, undefined, attributes), now))

  it("adds a reached tier's only gift: a product as a gift line, a custom gift as the tier's attribute", () => {
    expect(sync([item("a", 30000)])).toEqual({
      updates: {},
      attributes: { "Free gift at $175": "Point Protectors" },
      add: [{ id: 11, quantity: 1, properties: { _reward: "t2" } }]
    })
  })

  it("removes gifts the cart no longer reaches", () => {
    const lines = [item("a", 20000), item("gift", 1500, { _reward: "t2" }, 11)]

    expect(sync(lines, { "Free gift at $175": "Point Protectors" })).toEqual({
      updates: { gift: 0 },
      attributes: {},
      add: []
    })
    expect(sync([item("a", 10000)], { "Free gift at $175": "Point Protectors" })).toEqual({
      updates: {},
      attributes: { "Free gift at $175": "" },
      add: []
    })
  })

  it("keeps one unit of one gift line per tier", () => {
    const lines = [
      item("a", 30000),
      { ...item("gift", 3000, { _reward: "t2" }, 11), quantity: 2 },
      item("again", 1500, { _reward: "t2" }, 11)
    ]

    expect(sync(lines, { "Free gift at $175": "Point Protectors" }).updates).toEqual({ gift: 1, again: 0 })
  })

  it("removes gift lines of tiers that are gone and clears their attributes", () => {
    const lines = [item("a", 10000), item("old", 1500, { _reward: "t9" }, 11)]

    expect(sync(lines, { "Free gift at $500": "Club Socks", Note: "Gift wrap" })).toEqual({
      updates: { old: 0 },
      attributes: { "Free gift at $500": "" },
      add: []
    })
  })

  it("waits for the shopper to choose when a reached tier has a choice, and keeps the choice", () => {
    const setup = data({ gifts: { startsAt: null, endsAt: null, tiers: [choiceTier] } })

    expect(sync([item("a", 15000)], {}, setup)).toEqual({ updates: {}, attributes: {}, add: [] })
    expect(sync([item("a", 15000)], { "Free gift at $100": "Club Socks" }, setup)).toEqual({
      updates: {},
      attributes: {},
      add: []
    })
    expect(sync([item("a", 15000)], { "Free gift at $100": "Grip Tape" }, setup).attributes).toEqual({
      "Free gift at $100": ""
    })
  })

  it("removes every gift while gifts are outside their dates", () => {
    const later = data({ gifts: { startsAt: "2027-01-01T00:00:00Z", endsAt: null, tiers: [tier175, tier275] } })
    const lines = [item("a", 30000), item("gift", 1500, { _reward: "t2" }, 11)]

    expect(sync(lines, { "Free gift at $175": "Point Protectors" }, later)).toEqual({
      updates: { gift: 0 },
      attributes: { "Free gift at $175": "" },
      add: []
    })
  })

  it("swaps the tier's gift when the shopper chooses another", () => {
    const fromProduct = cart([item("a", 15000), item("gift", 900, { _reward: "t3" }, 12)])
    expect(plain(api.gifts.choosePlan(choiceTier, socks, fromProduct))).toEqual({
      updates: { gift: 0 },
      attributes: { "Free gift at $100": "Club Socks" },
      add: []
    })

    const fromCustom = cart([item("a", 15000)], undefined, { "Free gift at $100": "Club Socks" })
    expect(plain(api.gifts.choosePlan(choiceTier, tape, fromCustom))).toEqual({
      updates: {},
      attributes: { "Free gift at $100": "" },
      add: [{ id: 12, quantity: 1, properties: { _reward: "t3" } }]
    })
    expect(api.gifts.chosenGift(choiceTier, fromCustom)?.name).toBe("Club Socks")
  })
})
