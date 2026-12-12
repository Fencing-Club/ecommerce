import { describe, expect, it } from "vitest"
import { createI18n } from "../src/adminApi"
import { createFormat } from "../src/rewards/format"
import { resultCost, unknownNote } from "../src/rewards/results"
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
