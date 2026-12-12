import { describe, expect, it } from "vitest"
import { createI18n } from "../src/adminApi"
import { createFormat } from "../src/rewards/format"
import { resultCost, unknownNote } from "../src/rewards/results"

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
