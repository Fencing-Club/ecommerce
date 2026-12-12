import { describe, expect, it } from "vitest"
import { packPrices } from "../shared/preview"

describe("packPrices", () => {
  it("prices each pack from smallest to biggest, to the cent", () => {
    const packs = [
      { quantity: 5, percent: 15, label: "" },
      { quantity: 3, percent: 10, label: "" }
    ]
    expect(
      packPrices(packs, 12.99).map(({ pack, each, total, saving }) => [pack.quantity, each, total, saving])
    ).toEqual([
      [3, 11.7, 35.1, 3.87],
      [5, 11.05, 55.25, 9.7]
    ])
  })

  it("takes a percentage off each item rounded down to the cent, as checkout does", () => {
    // 5% of $36.95 is $1.8475, so checkout takes $1.84 off each and charges $70.22 for two.
    const [price] = packPrices([{ quantity: 2, percent: 5, label: "" }], 36.95)
    expect(price && [price.each, price.total, price.saving]).toEqual([35.11, 70.22, 3.68])
  })

  it("takes an amount off each item, never more than the item costs", () => {
    const packs = [
      { quantity: 3, amount: 2, label: "" },
      { quantity: 5, amount: 20, label: "" }
    ]
    expect(packPrices(packs, 12.99).map(({ each, total, saving }) => [each, total, saving])).toEqual([
      [10.99, 32.97, 6],
      [0, 0, 64.95]
    ])
  })
})
