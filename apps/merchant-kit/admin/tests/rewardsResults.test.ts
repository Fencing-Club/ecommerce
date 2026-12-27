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
      text: "$144.10 in the 90 days before Rewards",
      change: "Up 8.4%",
      trend: "up"
    })
    expect(orderValueLine(store(139.78, 144.1), 30, format)).toEqual({
      text: "$144.10 in the 90 days before Rewards",
      change: "Down 3.0%",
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

describe("Rewards placement evidence", () => {
  it("reports enabled embed separately, including named presets", () => {
    expect(themeShowsRewards([embed(false)])).toMatchObject({ embed: true, choice: false, bar: false })
    expect(themeShowsRewards([embed(true)]).embed).toBe(false)
    const content = JSON.stringify({
      current: "Default",
      presets: { Default: JSON.parse(embed(false).content).current }
    })
    expect(themeShowsRewards([{ filename: "config/settings_data.json", content }]).embed).toBe(true)
  })
  it("distinguishes an active cart bar from a choice, foreign handles, disabled blocks and product placements", () => {
    expect(themeShowsRewards([cart(bar)])).toMatchObject({ bar: true, choice: false })
    const choice = { type: bar.type.replace("rewards-bar", "gift-choice") }
    expect(themeShowsRewards([cart(choice)]).choice).toBe(true)
    expect(
      themeShowsRewards([
        cart({ ...choice, disabled: true }),
        cart({ type: choice.type.replace("merchant-kit", "foreign") }),
        { ...cart(choice), filename: "templates/product.json" }
      ]).choice
    ).toBe(false)
  })
  it("requires an active group and ignores commented native code", () => {
    const group = {
      ...cart({ type: bar.type.replace("rewards-bar", "gift-choice") }),
      filename: "sections/overlay-group.json"
    }
    const section = { filename: "sections/main-cart.liquid", content: "<cart-drawer>" }
    expect(themeShowsRewards([group, section]).drawer).toBeNull()
    const layout = { filename: "layout/theme.liquid", content: "{% sections 'overlay-group' %}" }
    expect(themeShowsRewards([layout, group, section]).drawer).toBe(true)
    expect(
      themeShowsRewards([{ ...layout, content: "{% comment %}" + layout.content + "{% endcomment %}" }, group, section])
        .drawer
    ).toBeNull()
  })
  it("requires a real opted-in renderer independent of filenames", () => {
    const section = {
      filename: "sections/main-cart.liquid",
      content:
        "<div data-mk-rewards-slot='page-bar'>{% render 'progress-strip' %}</div><div data-mk-rewards-slot='page-choice'>{% render 'customer-bonus' %}</div>"
    }
    const renderer = { filename: "snippets/progress-strip.liquid", content: "<progress></progress>" }
    const gifts = { filename: "snippets/customer-bonus.liquid", content: "<fieldset></fieldset>" }
    expect(themeShowsRewards([cart({ type: "text" }), section, renderer, gifts])).toMatchObject({
      bar: true,
      choice: true,
      drawer: null
    })
    expect(themeShowsRewards([cart({ type: "text" }), section, gifts])).toMatchObject({ bar: false, choice: true })
    expect(
      themeShowsRewards([
        cart({ type: "text" }),
        { ...section, content: "{% if false %}" + section.content + "{% endif %}" },
        renderer,
        gifts
      ])
    ).toMatchObject({ bar: false, choice: false })
    expect(themeShowsRewards([cart(bar), section])).toMatchObject({ bar: true, choice: false })
  })
  it("respects a drawer setting and unverified group", () => {
    const layout = { filename: "layout/theme.liquid", content: "{% sections 'layer' %}" }
    const group = { ...cart({ type: "text" }), filename: "sections/layer.json" }
    const section = {
      filename: "sections/main-cart.liquid",
      content:
        "<aside data-mk-rewards-if='mode:flyout'><div data-mk-rewards-slot='drawer-choice'>{% render 'bonus' %}</div></aside>"
    }
    const renderer = { filename: "snippets/bonus.liquid", content: "<fieldset></fieldset>" }
    const check = (mode: string) =>
      themeShowsRewards([
        layout,
        group,
        section,
        renderer,
        { filename: "config/settings_data.json", content: JSON.stringify({ current: { mode } }) }
      ])
    expect(check("page").drawer).toBeNull()
    expect(check("flyout").drawer).toBe(true)
  })
})
