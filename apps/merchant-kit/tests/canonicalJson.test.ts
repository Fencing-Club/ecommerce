import { expect, it } from "vitest"
import { canonicalJson } from "../shared/canonicalJson"

it("compares nested settings as stored by Shopify, ignoring key order and absent optional properties", () => {
  const saved = { tiers: [{ minimum: 75, options: ["a", "b"], label: undefined }], active: false }
  const loaded = { active: false, tiers: [{ options: ["a", "b"], minimum: 75 }] }
  expect(canonicalJson(saved)).toBe(canonicalJson(loaded))
})

it("distinguishes clearing a threshold, omitting it and changing the order of options", () => {
  const before = { minimum: null, options: ["a", "b"] }
  expect(canonicalJson(before)).not.toBe(canonicalJson({ options: before.options }))
  expect(canonicalJson(before)).not.toBe(canonicalJson({ ...before, minimum: 0 }))
  expect(canonicalJson(before)).not.toBe(canonicalJson({ ...before, options: ["b", "a"] }))
})
