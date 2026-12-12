import { beforeEach, describe, expect, it } from "vitest"
import type { AdminQuery } from "../../shared/adminApi"
import {
  forgetGiftTakes,
  forgetShopGiftStock,
  parseStockChanges,
  readGiftStock,
  returnGiftStock,
  setGiftStock,
  takeGiftStock
} from "../src/giftStock"
import { otherShop, shop, testEnv } from "./fakes"

const socks = { id: "g1", type: "custom", name: "Club Socks", imageId: null, image: null, description: "" }
const hat = { ...socks, id: "g2", name: "Club Hat" }

/** Rewards with a $175 tier offering Club Socks and a $275 tier offering Club Hat. */
const rewardsSettings = {
  gifts: {
    on: true,
    startsAt: null,
    endsAt: null,
    customers: null,
    oncePerCustomer: false,
    addCustomGiftsToOrders: false,
    tiers: [
      { id: "t1", minimum: 175, gifts: [{ ...socks, count: 1, value: null, cost: null, on: true }] },
      { id: "t2", minimum: 275, gifts: [{ ...hat, count: 1, value: null, cost: null, on: true }] }
    ]
  },
  freeShipping: { on: false, startsAt: null, endsAt: null, customers: null, rateIds: [] }
}

const order = (number: number) => `gid://shopify/Order/${number}`
const socksChosen = { "Free gift at $175": "Club Socks" }

/** The gifts each order's shopper chose, by order ID. */
const chosen: Record<string, Record<string, string>> = {
  [order(1)]: socksChosen,
  [order(2)]: socksChosen,
  [order(3)]: { ...socksChosen, "Free gift at $275": "Club Hat" },
  [order(4)]: { "Free gift at $175": "Club Hat" }
}

/** How many times the Admin API was read. */
let reads = 0

/** The Admin API for the orders above. */
const query: AdminQuery = async (_document, options) => {
  reads += 1
  const attributes = chosen[String(options?.variables?.id)]
  const order = attributes
    ? { customAttributes: Object.entries(attributes).map(([key, value]) => ({ key, value })) }
    : null
  const data = { shop: { currencyCode: "USD", rewardsSettings: { jsonValue: rewardsSettings } }, order }
  return Response.json({ data }).json()
}

let env: Awaited<ReturnType<typeof testEnv>>

beforeEach(async () => {
  env = await testEnv()
  reads = 0
})

const left = async (forShop = shop) => Object.fromEntries(await readGiftStock(env, forShop))

describe("custom gifts' stock", () => {
  it("takes one of each tracked gift an order chose, never below 0, and gives the gifts that ran out", async () => {
    await setGiftStock(env, shop, { g1: 1 })
    expect(await takeGiftStock(env, shop, query, order(3))).toEqual(["g1"])
    expect(await takeGiftStock(env, shop, query, order(1))).toEqual([])
    expect(await left()).toEqual({ g1: 0 })
  })

  it("leaves alone a gift an order named for the wrong tier, since shoppers can set cart attributes", async () => {
    await setGiftStock(env, shop, { g2: 4 })
    await takeGiftStock(env, shop, query, order(4))
    expect(await left()).toEqual({ g2: 4 })
  })

  it("reads no order for a shop that tracks no stock", async () => {
    await setGiftStock(env, otherShop, { g1: 4 })
    expect(await takeGiftStock(env, shop, query, order(1))).toEqual([])
    expect(reads).toBe(0)
  })

  it("puts back only what a cancelled order took, once, and gives the gifts that came back from 0", async () => {
    await setGiftStock(env, shop, { g1: 1 })
    await takeGiftStock(env, shop, query, order(1))
    await takeGiftStock(env, shop, query, order(2))
    expect(await returnGiftStock(env, shop, order(2))).toEqual([])
    expect(await returnGiftStock(env, shop, order(1))).toEqual(["g1"])
    expect(await returnGiftStock(env, shop, order(1))).toEqual([])
    expect(await left()).toEqual({ g1: 1 })
  })

  it("sets the counts staff enter, and puts nothing back for orders from before a gift was untracked", async () => {
    await setGiftStock(env, shop, { g1: 5, g2: 2 })
    await takeGiftStock(env, shop, query, order(1))
    await setGiftStock(env, shop, { g1: null, g2: 7 })
    expect(await left()).toEqual({ g2: 7 })
    await setGiftStock(env, shop, { g1: 3 })
    await returnGiftStock(env, shop, order(1))
    expect(await left()).toEqual({ g1: 3, g2: 7 })
  })

  it("forgets redacted orders' takes, and a redacted shop's stock", async () => {
    await setGiftStock(env, shop, { g1: 2 })
    await setGiftStock(env, otherShop, { g1: 2 })
    await takeGiftStock(env, shop, query, order(1))
    await forgetGiftTakes(env, shop, [order(1)])
    await returnGiftStock(env, shop, order(1))
    expect(await left()).toEqual({ g1: 1 })

    await forgetShopGiftStock(env, shop)
    expect(await left()).toEqual({})
    expect(await left(otherShop)).toEqual({ g1: 2 })
  })

  it("accepts whole counts from 0 up, or null to stop tracking", () => {
    expect(parseStockChanges({ g1: 0, g2: null, g3: 40 })).toEqual({ g1: 0, g2: null, g3: 40 })
    expect(parseStockChanges({ g1: -1 })).toBeNull()
    expect(parseStockChanges({ g1: 1.5 })).toBeNull()
    expect(parseStockChanges({ g1: "4" })).toBeNull()
    expect(parseStockChanges({ g1: 2_000_000 })).toBeNull()
    expect(parseStockChanges([4])).toBeNull()
  })
})
