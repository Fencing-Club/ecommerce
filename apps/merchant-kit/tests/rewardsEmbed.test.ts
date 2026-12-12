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
type Reward = { startsAt: string | null; endsAt: string | null }
/** A tier as Liquid prints it: `own` is its amount in the cart's currency, in cents, when it has one. */
type Tier = Reward & { id: string; minimum: number; own: number | null; attribute: string; gifts: Gift[] }
type Counting = { mode: "except" | "only"; ids: string[]; titles: string[]; url: string }
type Data = {
  rate: number
  shipping: (Reward & { minimum: number }) | null
  gifts: (Reward & { counting: Counting | null; skip: Record<string, boolean>; tiers: Tier[] }) | null
  text?: Record<string, string>
}
type Item = {
  key: string
  product_id: number
  variant_id: number
  quantity: number
  original_line_price: number
  properties: object
  gift_card?: boolean
}
type Cart = { total_price: number; items: Item[]; attributes: Record<string, string> }
type Stop = { kind: string; amount: number; total: number }
type Plan = { updates: Record<string, number>; attributes: Record<string, string>; add: object[] }
/** What the gift script's note and lookup read from the page. */
type Context = {
  data: Data
  cart: Cart
  locale: string
  escape: (value: string) => string
  nativeFetch: (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>
}
type Api = {
  progress: (data: Data, cart: Cart, now: number) => { stops: Stop[]; next: Stop | null; fill: number }
  giftWords: (gifts: Gift[], text: Record<string, string>, locale: string, forMessage: boolean) => string
  gifts: {
    syncPlan: (data: Data, cart: Cart, now: number) => Plan
    choosePlan: (tier: Tier, gift: Gift, cart: Cart) => Plan
    chosenGift: (tier: Tier, cart: Cart) => Gift | null
    note: (ctx: Context) => string
    learn: (ctx: Context) => Promise<boolean>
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

const always = { startsAt: null, endsAt: null, own: null }
const tier175: Tier = { ...always, id: "t1", minimum: 175, attribute: "Free gift at $175", gifts: [protectors] }
const tier275: Tier = { ...always, id: "t2", minimum: 275, attribute: "Free gift at $275", gifts: [journal] }
const choiceTier: Tier = { ...always, id: "t3", minimum: 100, attribute: "Free gift at $100", gifts: [socks, tape] }

/** Gifts as Liquid prints them, with these tiers, counting every product. */
const giftsWith = (tiers: Tier[], startsAt: string | null = null) => ({
  startsAt,
  endsAt: null,
  counting: null,
  skip: {},
  tiers
})

const data = (overrides: Partial<Data> = {}): Data => ({
  rate: 1,
  shipping: { minimum: 375, startsAt: null, endsAt: null },
  gifts: giftsWith([tier175, tier275]),
  ...overrides
})
const item = (key: string, price: number, properties: object = {}, variant = 1, product = variant): Item => ({
  key,
  product_id: product,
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
    const { stops } = plain(
      api.progress(data({ shipping: ended, gifts: giftsWith([tier175, soldOut]) }), cart([item("a", 100)]), now)
    )

    expect(stops.map(({ amount }) => amount)).toEqual([17500])
  })

  it("leaves out a tier outside its own dates", () => {
    const later = { ...tier275, startsAt: "2026-12-26T08:00:00Z" }
    const { stops } = plain(api.progress(data({ shipping: null, gifts: giftsWith([tier175, later]) }), cart([]), now))

    expect(stops.map(({ amount }) => amount)).toEqual([17500])
  })

  it("uses a tier's own amount in the cart's currency in place of converting", () => {
    const own = { ...tier175, own: 25000 }
    const setup = data({ rate: 1.35, shipping: null, gifts: giftsWith([own, tier275]) })
    const { stops } = plain(api.progress(setup, cart([item("a", 100)]), now))

    expect(stops.map(({ amount }) => amount)).toEqual([25000, 37125])
  })

  it("leaves products that don't count out of the gifts' total, but not free shipping's", () => {
    const gifts = { ...giftsWith([tier175]), skip: { "7": true, "1": false } }
    const lines = [item("a", 10000), item("sale", 20000, {}, 70, 7)]
    const { stops } = plain(api.progress(data({ gifts }), cart(lines), now))

    expect(stops.find(({ kind }) => kind === "gift")?.total).toBe(10000)
    expect(stops.find(({ kind }) => kind === "shipping")?.total).toBe(30000)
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
    const setup = data({ gifts: giftsWith([choiceTier]) })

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
    const later = data({ gifts: giftsWith([tier175, tier275], "2027-01-01T00:00:00Z") })
    const lines = [item("a", 30000), item("gift", 1500, { _reward: "t2" }, 11)]

    expect(sync(lines, { "Free gift at $175": "Point Protectors" }, later)).toEqual({
      updates: { gift: 0 },
      attributes: { "Free gift at $175": "" },
      add: []
    })
  })

  it("removes the gift of a tier outside its own dates, and of a tier products that don't count fall short of", () => {
    const ended = { ...tier275, endsAt: "2026-12-01T00:00:00Z" }
    const lines = [item("a", 30000), item("gift", 1500, { _reward: "t2" }, 11)]
    expect(sync(lines, {}, data({ gifts: giftsWith([ended]) })).updates).toEqual({ gift: 0 })

    const sale = { ...giftsWith([tier275]), skip: { "7": true } }
    const onSale = [item("a", 30000, {}, 70, 7), item("gift", 1500, { _reward: "t2" }, 11)]
    expect(sync(onSale, {}, data({ gifts: sale })).updates).toEqual({ gift: 0 })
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

describe("what counts toward gifts", () => {
  const counting = (mode: Counting["mode"]): Counting => ({
    mode,
    ids: ["9", "10"],
    titles: ["Sale", "Clearance"],
    url: "/apps/merchant-kit/rewards-cart"
  })
  const words = {
    countExcept: "[collections] items don't count toward free gifts.",
    countOnly: "Only [collections] items count toward free gifts."
  }
  const context = (setup: Data, lines: Item[], found: Record<string, number[]> = {}): Context => ({
    data: setup,
    cart: cart(lines),
    locale: "en",
    escape: (value) => value,
    nativeFetch: async () => ({ ok: true, json: async () => found })
  })

  it("notes the collections that don't count while the cart has one of their products", () => {
    const gifts = { ...giftsWith([tier175]), counting: counting("except"), skip: { "7": true, "1": false } }
    const setup = data({ gifts, text: words })

    expect(api.gifts.note(context(setup, [item("sale", 2000, {}, 70, 7)]))).toContain(
      "Sale and Clearance items don't count toward free gifts."
    )
    expect(api.gifts.note(context(setup, [item("a", 2000)]))).toBe("")
  })

  it("notes the only collections that count", () => {
    const gifts = { ...giftsWith([tier175]), counting: counting("only"), skip: { "1": true } }
    const note = api.gifts.note(context(data({ gifts, text: words }), [item("a", 2000)]))

    expect(note).toContain("Only Sale and Clearance items count toward free gifts.")
  })

  it("learns whether products added since the page was drawn count", async () => {
    const lines = [item("a", 2000), item("sale", 2000, {}, 70, 7), item("mask", 2000, {}, 80, 8)]
    const found = { "7": [3, 9], "8": [3] }
    const except = { ...giftsWith([tier175]), counting: counting("except"), skip: { "1": false } }
    const only = { ...giftsWith([tier175]), counting: counting("only"), skip: { "1": true } }

    const ctx = context(data({ gifts: except }), lines, found)
    expect(await api.gifts.learn(ctx)).toBe(true)
    expect(plain(except.skip)).toEqual({ "1": false, "7": true, "8": false })
    expect(await api.gifts.learn(ctx)).toBe(false)

    await api.gifts.learn(context(data({ gifts: only }), lines, found))
    expect(plain(only.skip)).toEqual({ "1": true, "7": false, "8": true })
  })
})
