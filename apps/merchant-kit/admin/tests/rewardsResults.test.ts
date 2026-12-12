import { describe, expect, it } from "vitest"
import { createI18n } from "../src/adminApi"
import { createFormat } from "../src/rewards/format"
import { belowTierNote, orderValueLine, resultCost, rewardCost, unknownNote } from "../src/rewards/results"
import { themeShowsRewards } from "../src/rewards/themeRewards"

const format = createFormat(createI18n("en-US"), "USD", "America/Los_Angeles")

describe("the Results words", () => {
  it("counts the orders whose cost is unknown, and why", () => {
    const unknown = {
      orders: 3,
      reasons: [
        { reason: "carrier-shipping" as const, orders: 2 },
        { reason: "gift-without-cost" as const, orders: 1 }
      ]
    }
    expect(unknownNote(unknown, format)).toBe(
      "Cost unknown for 3 orders: 2 used carrier-calculated shipping, 1 had a gift with no cost."
    )
    expect(unknownNote({ orders: 1, reasons: [{ reason: "no-other-rate", orders: 1 }] }, format)).toBe(
      "Cost unknown for 1 order: 1 had no other shipping rate."
    )
    expect(unknownNote({ orders: 0, reasons: [] }, format)).toBeNull()
  })

  it("gives a row's cost as a share of its sales, and neither when no cost is known", () => {
    const row = { reward: "free-shipping" as const, minimum: null, orders: 64, sales: 27840 }
    expect(resultCost({ ...row, cost: 1152 }, format)).toEqual({ cost: "$1,152.00", share: "4.1%" })
    expect(resultCost({ ...row, cost: null }, format)).toEqual({ cost: null, share: null })
  })
})

describe("the average order value against the days before Rewards", () => {
  const store = (period: number, before: number, orders = { period: 211, before: 540 }) => ({
    period: { averageOrderValue: period, orders: orders.period, netSales: 13000 },
    beforeRewards: { averageOrderValue: before, orders: orders.before }
  })

  it("says how far it went up or down, as a share of the value before", () => {
    expect(orderValueLine(store(156.2, 144.1), 30, format)).toEqual({
      text: "Up 8.4% from $144.10 in the 90 days before Rewards",
      trend: "up"
    })
    expect(orderValueLine(store(139.78, 144.1), 30, format)).toEqual({
      text: "Down 3.0% from $144.10 in the 90 days before Rewards",
      trend: "down"
    })
  })

  it("says it didn't change when the change rounds to 0.0%", () => {
    expect(orderValueLine(store(144.15, 144.1), 30, format)).toEqual({
      text: "No change from $144.10 in the 90 days before Rewards",
      trend: null
    })
  })

  it("doesn't compare with fewer than 30 orders in the period or the days before", () => {
    const tooFew = { text: "Too few orders in the last 7 days to compare", trend: null }
    expect(orderValueLine(store(156.2, 144.1, { period: 29, before: 540 }), 7, format)).toEqual(tooFew)
    expect(orderValueLine(store(156.2, 144.1, { period: 211, before: 29 }), 7, format)).toEqual(tooFew)
    expect(orderValueLine(store(156.2, 144.1, { period: 30, before: 30 }), 7, format).trend).toBe("up")
  })

  it("says there's nothing to compare when the store had no orders before Rewards", () => {
    expect(orderValueLine(store(156.2, 0, { period: 5, before: 0 }), 30, format)).toEqual({
      text: "No orders before Rewards to compare",
      trend: null
    })
  })
})

describe("the reward cost", () => {
  const rows = [
    { reward: "free-shipping" as const, minimum: null, orders: 64, sales: 27840, cost: 300.1 },
    { reward: "tier" as const, minimum: 175, orders: 112, sales: 25760, cost: 141.9 },
    { reward: "tier" as const, minimum: 275, orders: 41, sales: 13120, cost: null }
  ]

  it("adds up the costs that are known, as a share of all the store's sales", () => {
    expect(rewardCost(rows, 13000, format)).toEqual({ cost: "$442.00", share: "3.4% of all sales" })
  })

  it("gives no share when the store had no sales", () => {
    expect(rewardCost(rows, 0, format).share).toBeNull()
  })
})

describe("the orders refunds took below their tier", () => {
  it("counts them, and says nothing when there are none", () => {
    expect(belowTierNote(2, format)).toBe("Sales are after refunds, which took 2 orders below their tier.")
    expect(belowTierNote(1, format)).toBe("Sales are after refunds, which took 1 order below its tier.")
    expect(belowTierNote(0, format)).toBeNull()
  })
})

const embed = (disabled: boolean) => ({
  filename: "config/settings_data.json",
  content: JSON.stringify({
    current: {
      blocks: { "123": { type: "shopify://apps/merchant-kit/blocks/rewards/abc-123", disabled, settings: {} } }
    }
  })
})
const cart = (block: Record<string, unknown>) => ({
  filename: "templates/cart.json",
  content: JSON.stringify({ sections: { main: { type: "main-cart", blocks: { bar: block } } } })
})
const bar = { type: "shopify://apps/merchant-kit/blocks/rewards-bar/abc-123", settings: {} }

describe("whether the live theme shows Rewards", () => {
  it("does with the Rewards app embed on, and not with it off", () => {
    expect(themeShowsRewards([embed(false)])).toBe(true)
    expect(themeShowsRewards([embed(true)])).toBe(false)
  })

  it("does with a Rewards block in a template, unless it's hidden", () => {
    expect(themeShowsRewards([embed(true), cart(bar)])).toBe(true)
    expect(themeShowsRewards([embed(true), cart({ ...bar, disabled: true })])).toBe(false)
  })

  it("does with code of its own that reads the storefront copy or marks its cart", () => {
    const snippet = (content: string) => ({ filename: "snippets/cart-rewards.liquid", content })
    expect(themeShowsRewards([snippet("{% assign rewards = shop.metafields.app['storefront-rewards'] %}")])).toBe(true)
    expect(themeShowsRewards([snippet('<cart-drawer data-rewards-theme="true">')])).toBe(true)
    expect(themeShowsRewards([snippet("<cart-drawer>"), embed(true)])).toBe(false)
  })

  it("reads the embed from an older theme's named preset", () => {
    const content = JSON.stringify({
      current: "Default",
      presets: { Default: JSON.parse(embed(false).content).current }
    })
    expect(themeShowsRewards([{ filename: "config/settings_data.json", content }])).toBe(true)
  })
})
