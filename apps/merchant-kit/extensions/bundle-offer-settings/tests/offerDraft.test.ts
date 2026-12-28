import { describe, expect, it } from "vitest"
import {
  addPackRow,
  checkDraft,
  draftFromConfig,
  type OfferDraft,
  previewPacks,
  removePackRow
} from "../src/offerDraft"

const collection = (id: number) => ({ id: `gid://shopify/Collection/${id}`, title: `Collection ${id}` })
const product = (id: number) => ({ id: `gid://shopify/Product/${id}`, title: `Product ${id}` })

const smallParts: OfferDraft = {
  discountType: "percentage",
  packs: [
    { key: 0, quantity: "10", value: "20", label: " Club box " },
    { key: 1, quantity: "3", value: "10" },
    { key: 2, quantity: " 5 ", value: "15" }
  ],
  count: "offer",
  defaultKey: 2,
  includeCollections: [collection(1)],
  includeProducts: [product(2)],
  excludeCollections: [],
  excludeProducts: [product(3)]
}

const problemsOf = (draft: OfferDraft) => {
  const check = checkDraft(draft)
  return check.ok ? undefined : check.problems
}

describe("checkDraft", () => {
  it("gives the config to save, with packs from smallest to biggest", () => {
    expect(checkDraft(smallParts)).toEqual({
      ok: true,
      config: {
        packs: [
          { quantity: 3, percent: 10 },
          { quantity: 5, percent: 15 },
          { quantity: 10, percent: 20, label: "Club box" }
        ],
        count: "offer",
        defaultQuantity: 5,
        popularQuantity: null,
        includeCollectionIds: ["gid://shopify/Collection/1"],
        includeProductIds: ["gid://shopify/Product/2"],
        excludeCollectionIds: [],
        excludeProductIds: ["gid://shopify/Product/3"]
      }
    })
  })

  it("keeps custom and single-item labels with their quantities and trims whitespace", () => {
    const result = checkDraft({
      ...smallParts,
      singleLabel: " Sample ",
      packs: [{ key: 2, quantity: "7", value: "10", label: "  " }, ...smallParts.packs.slice(0, 2)],
      defaultKey: null
    })
    expect(result.ok && result.config).toMatchObject({
      singleLabel: "Sample",
      popularQuantity: null,
      defaultQuantity: null
    })
    expect(result.ok && result.config.packs).toEqual([
      { quantity: 3, percent: 10 },
      { quantity: 7, percent: 10 },
      { quantity: 10, percent: 20, label: "Club box" }
    ])
  })

  it("reports invalid labels, including the regular price option", () => {
    const problems = problemsOf({
      ...smallParts,
      singleLabel: "a".repeat(41),
      packs: [{ key: 0, quantity: "2", value: "5", label: "Two\nlines" }]
    })
    expect(problems?.offer).toContain("packLabel")
    expect(problems?.packs.get(0)?.label).toBe("packLabel")
  })

  it.each(["", "1", "2.5", "-3", "three"])("rejects a pack quantity of %j", (quantity) => {
    const packs = [{ key: 7, quantity, value: "10" }]
    expect(problemsOf({ ...smallParts, packs })?.packs.get(7)).toEqual({ quantity: "packQuantity" })
  })

  it.each(["", "0", "100", "12.5"])("rejects a percent off of %j", (percent) => {
    const packs = [{ key: 7, quantity: "3", value: percent }]
    expect(problemsOf({ ...smallParts, packs })?.packs.get(7)).toEqual({ value: "packPercent" })
  })

  it("flags the second pack with a quantity already used", () => {
    const packs = [
      { key: 0, quantity: "3", value: "10" },
      { key: 1, quantity: "3", value: "15" }
    ]
    const problems = problemsOf({ ...smallParts, packs })
    expect(problems?.packs.get(0)).toBeUndefined()
    expect(problems?.packs.get(1)).toEqual({ quantity: "packRepeated" })
  })

  it("needs a pack and something to apply to", () => {
    expect(problemsOf({ ...smallParts, packs: [], includeCollections: [], includeProducts: [] })?.offer).toEqual([
      "noPacks",
      "noTargets"
    ])
  })

  it("applies to products alone, or collections alone", () => {
    expect(checkDraft({ ...smallParts, includeCollections: [] }).ok).toBe(true)
    expect(checkDraft({ ...smallParts, includeProducts: [] }).ok).toBe(true)
  })

  it("holds at most 100 collections in a list", () => {
    const excludeCollections = Array.from({ length: 101 }, (_, index) => collection(index + 10))
    expect(problemsOf({ ...smallParts, excludeCollections })?.lists).toEqual({
      excludeCollections: "tooManyCollections"
    })
  })

  it("rejects an offer too big for the function to read", () => {
    const includeProducts = Array.from({ length: 300 }, (_, index) => product(9_000_000_000_000 + index))
    expect(problemsOf({ ...smallParts, includeProducts })?.offer).toEqual(["tooLarge"])
  })
})

describe("pack rows", () => {
  it("adds an empty row with a key no other row has", () => {
    expect(addPackRow(smallParts).packs.at(-1)).toEqual({ key: 3, quantity: "", value: "" })
  })

  it("preselects no pack once the preselected row is removed", () => {
    expect(removePackRow(smallParts, 2)).toMatchObject({ defaultKey: null, packs: [{ key: 0 }, { key: 1 }] })
    expect(removePackRow(smallParts, 0).defaultKey).toBe(2)
  })

  it("drops only the label on the row that is removed", () => {
    expect(previewPacks(removePackRow(smallParts, 0)).some((p) => p.label)).toBe(false)
    expect(previewPacks(removePackRow(smallParts, 2))[0]?.label).toBe("Club box")
  })
})

describe("draftFromConfig", () => {
  it("shows a saved offer and leaves out collections and products deleted since", () => {
    const titles = new Map([
      ["gid://shopify/Collection/1", "Points"],
      ["gid://shopify/Product/3", "Tip screws"]
    ])
    const draft = draftFromConfig(
      {
        packs: [
          { quantity: 3, percent: 10 },
          { quantity: 5, percent: 15 }
        ],
        count: "variant",
        defaultQuantity: 5,
        popularQuantity: 3,
        includeCollectionIds: ["gid://shopify/Collection/1", "gid://shopify/Collection/2"],
        includeProductIds: ["gid://shopify/Product/9"],
        excludeCollectionIds: [],
        excludeProductIds: ["gid://shopify/Product/3"]
      },
      titles,
      "Most popular"
    )
    expect(draft).toEqual({
      discountType: "percentage",
      packs: [
        { key: 0, quantity: "3", value: "10", label: "Most popular" },
        { key: 1, quantity: "5", value: "15" }
      ],
      count: "variant",
      defaultKey: 1,
      includeCollections: [{ id: "gid://shopify/Collection/1", title: "Points" }],
      includeProducts: [],
      excludeCollections: [],
      excludeProducts: [{ id: "gid://shopify/Product/3", title: "Tip screws" }]
    })
  })

  it("shows amounts off to the cent", () => {
    const draft = draftFromConfig(
      {
        packs: [{ quantity: 3, amount: 2.5 }],
        count: "product",
        defaultQuantity: null,
        popularQuantity: null,
        includeCollectionIds: [],
        includeProductIds: [],
        excludeCollectionIds: [],
        excludeProductIds: []
      },
      new Map(),
      "Most popular"
    )
    expect(draft).toMatchObject({ discountType: "amount", packs: [{ quantity: "3", value: "2.50" }] })
  })
})

describe("previewPacks", () => {
  it("previews the rows that are complete, skipping repeated quantities", () => {
    const packs = [
      { key: 0, quantity: "3", value: "2" },
      { key: 1, quantity: "", value: "4" },
      { key: 2, quantity: "3", value: "5" }
    ]
    expect(previewPacks({ ...smallParts, discountType: "amount", packs })).toEqual([{ quantity: 3, amount: 2 }])
  })
})

it("rejects ambiguous amounts and fractional yen without changing the two-place offer format", () => {
  const amount = (value: string): OfferDraft => ({
    ...smallParts,
    defaultKey: null,
    discountType: "amount",
    packs: [{ key: 0, quantity: "2", value }]
  })
  for (const value of ["1,000", "2,55", "1.234", "1e2", "1 250"]) {
    expect(checkDraft(amount(value), "USD").ok).toBe(false)
  }
  expect(checkDraft(amount("2.5"), "JPY").ok).toBe(false)
  expect(checkDraft(amount("2.00"), "JPY").ok).toBe(true)
  expect(previewPacks(amount("2.5"), "JPY")).toEqual([])
})
