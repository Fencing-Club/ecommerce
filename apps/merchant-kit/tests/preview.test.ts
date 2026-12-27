import { describe, expect, it } from "vitest"
import { estimatePack, hasLowerSaving, packPrices } from "../shared/preview"

describe("checking a quantity", () => {
  const packs = [
    { quantity: 5, percent: 10 },
    { quantity: 2, percent: 5 }
  ]
  it("uses the reached tier and the next higher threshold without changing stored order", () => {
    expect(estimatePack(packs, 11.95, 1)).toMatchObject({ total: 11.95, saving: 0, next: packs[1] })
    expect(estimatePack(packs, 11.95, 3)).toEqual({ reached: packs[1], next: packs[0], saving: 1.77, total: 34.08 })
    expect(estimatePack(packs, 11.95, 5)).toEqual({ reached: packs[0], next: undefined, saving: 5.95, total: 53.8 })
    expect(packs[0].quantity).toBe(5)
  })
  it("caps fixed discounts and rejects unusable quantities", () => {
    expect(estimatePack([{ quantity: 2, amount: 50 }], 9.5, 3)).toMatchObject({ total: 0, saving: 28.5 })
    for (const count of [0, -1, 0.5, Infinity, NaN, 1_000_000]) {
      expect(estimatePack(packs, 9.5, count)).toBeUndefined()
    }
  })
  it("warns without changing a decreasing discount", () => {
    expect(hasLowerSaving(packs)).toBe(false)
    expect(
      hasLowerSaving([
        { quantity: 3, amount: 1 },
        { quantity: 2, amount: 2 }
      ])
    ).toBe(true)
  })
})

describe("packPrices", () => {
  it("prices each pack from smallest to biggest, to the cent", () => {
    const packs = [
      { quantity: 5, percent: 15 },
      { quantity: 3, percent: 10 }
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
    const [price] = packPrices([{ quantity: 2, percent: 5 }], 36.95)
    expect(price && [price.each, price.total, price.saving]).toEqual([35.11, 70.22, 3.68])
  })

  it("takes an amount off each item, never more than the item costs", () => {
    const packs = [
      { quantity: 3, amount: 2 },
      { quantity: 5, amount: 20 }
    ]
    expect(packPrices(packs, 12.99).map(({ each, total, saving }) => [each, total, saving])).toEqual([
      [10.99, 32.97, 6],
      [0, 0, 64.95]
    ])
  })
})

it("keeps whole yen and three-place dinars in both price previews", () => {
  const packs = [{ quantity: 2, percent: 10 }]
  expect(packPrices(packs, 109, "JPY")[0]).toMatchObject({ total: 198, saving: 20 })
  expect(estimatePack(packs, 1.235, 2, "KWD")).toMatchObject({ total: 2.224, saving: 0.246 })
})
