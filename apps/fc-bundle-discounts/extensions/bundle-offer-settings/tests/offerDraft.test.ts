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
    { key: 0, quantity: "10", value: "20", label: "Best value" },
    { key: 1, quantity: "3", value: "10", label: "" },
    { key: 2, quantity: " 5 ", value: "15", label: " Most popular " }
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
          { quantity: 3, percent: 10, label: "" },
          { quantity: 5, percent: 15, label: "Most popular" },
          { quantity: 10, percent: 20, label: "Best value" }
        ],
        count: "offer",
        defaultQuantity: 5,
        includeCollectionIds: ["gid://shopify/Collection/1"],
        includeProductIds: ["gid://shopify/Product/2"],
        excludeCollectionIds: [],
        excludeProductIds: ["gid://shopify/Product/3"]
      }
    })
  })

  it("saves no preselected pack when none is chosen", () => {
    const check = checkDraft({ ...smallParts, defaultKey: null })
    expect(check.ok && check.config.defaultQuantity).toBeNull()
  })

  it.each(["", "1", "2.5", "-3", "three"])("rejects a pack quantity of %j", (quantity) => {
    const packs = [{ key: 7, quantity, value: "10", label: "" }]
    expect(problemsOf({ ...smallParts, packs })?.packs.get(7)).toEqual({ quantity: "packQuantity" })
  })

  it.each(["", "0", "100", "12.5"])("rejects a percent off of %j", (percent) => {
    const packs = [{ key: 7, quantity: "3", value: percent, label: "" }]
    expect(problemsOf({ ...smallParts, packs })?.packs.get(7)).toEqual({ value: "packPercent" })
  })

  it("rejects a badge too long to fit", () => {
    const packs = [{ key: 7, quantity: "3", value: "10", label: "Our most popular pack!" }]
    expect(problemsOf({ ...smallParts, packs })?.packs.get(7)).toEqual({ label: "packLabel" })
  })

  it("flags the second pack with a quantity already used", () => {
    const packs = [
      { key: 0, quantity: "3", value: "10", label: "" },
      { key: 1, quantity: "3", value: "15", label: "" }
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
    expect(addPackRow(smallParts).packs.at(-1)).toEqual({ key: 3, quantity: "", value: "", label: "" })
  })

  it("preselects no pack once the preselected row is removed", () => {
    expect(removePackRow(smallParts, 2)).toMatchObject({ defaultKey: null, packs: [{ key: 0 }, { key: 1 }] })
    expect(removePackRow(smallParts, 0).defaultKey).toBe(2)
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
          { quantity: 3, percent: 10, label: "" },
          { quantity: 5, percent: 15, label: "Most popular" }
        ],
        count: "variant",
        defaultQuantity: 5,
        includeCollectionIds: ["gid://shopify/Collection/1", "gid://shopify/Collection/2"],
        includeProductIds: ["gid://shopify/Product/9"],
        excludeCollectionIds: [],
        excludeProductIds: ["gid://shopify/Product/3"]
      },
      titles
    )
    expect(draft).toEqual({
      discountType: "percentage",
      packs: [
        { key: 0, quantity: "3", value: "10", label: "" },
        { key: 1, quantity: "5", value: "15", label: "Most popular" }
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
        packs: [{ quantity: 3, amount: 2.5, label: "" }],
        count: "product",
        defaultQuantity: null,
        includeCollectionIds: [],
        includeProductIds: [],
        excludeCollectionIds: [],
        excludeProductIds: []
      },
      new Map()
    )
    expect(draft).toMatchObject({ discountType: "amount", packs: [{ quantity: "3", value: "2.50" }] })
  })
})

describe("previewPacks", () => {
  it("previews the rows that are complete, skipping repeated quantities", () => {
    const packs = [
      { key: 0, quantity: "3", value: "2", label: "" },
      { key: 1, quantity: "", value: "4", label: "" },
      { key: 2, quantity: "3", value: "5", label: "" }
    ]
    expect(previewPacks({ ...smallParts, discountType: "amount", packs })).toEqual([
      { quantity: 3, amount: 2, label: "" }
    ])
  })
})
