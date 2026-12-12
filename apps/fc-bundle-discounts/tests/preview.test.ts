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
      [3, 11.69, 35.07, 3.9],
      [5, 11.04, 55.21, 9.74]
    ])
  })
})
