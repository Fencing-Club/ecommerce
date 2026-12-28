import { describe, expect, it } from "vitest"
import { amountFor, breakdown, type Channel, type Cost, costGroups } from "../src/components/marketing/profit-data"

const stores = ["amazon", "shopify", "ebay"] as const

describe("the sample month's profit", () => {
  it.each<[Channel, number, number]>([
    ["all", 71_340, 39],
    ["amazon", 39_000, 32],
    ["shopify", 26_490, 52],
    ["ebay", 5850, 48]
  ])("comes to the same for %s as its sales less every cost", (channel, profit, margin) => {
    const month = breakdown(channel)
    expect(month.profit).toBe(profit)
    expect(Math.round((month.profit / month.sales) * 100)).toBe(margin)
    expect(month.sales - month.groups.reduce((sum, { amount }) => sum + amount, 0)).toBe(profit)
    expect(month.groups.at(-1)?.left).toBe(profit)
  })

  it("adds up across the stores", () => {
    const all = breakdown("all")
    const each = stores.map(breakdown)
    expect(each.reduce((sum, { sales }) => sum + sales, 0)).toBe(all.sales)
    for (const [i, group] of all.groups.entries()) {
      expect(each.reduce((sum, { groups }) => sum + (groups[i]?.amount ?? 0), 0)).toBe(group.amount)
    }
  })

  it("charges a store's own costs to that store alone", () => {
    const costs: Cost[] = costGroups.flatMap((group) => [...group.costs])
    const own = costs.flatMap((cost) => (cost.from ? [{ cost, from: cost.from }] : []))
    expect(own).not.toHaveLength(0)
    for (const { cost, from } of own) {
      expect(amountFor(cost, "all")).toBe(amountFor(cost, from))
      expect(amountFor(cost, from)).not.toBe(0)
    }
  })
})
