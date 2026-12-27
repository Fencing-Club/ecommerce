import { afterEach, expect, it, vi } from "vitest"
import { sameRewardsShop, StaleRewardsError } from "../../shared/rewardsAdmin"
import { toForm } from "../src/rewards/rewardsForm"
import { readRewards, saveRewardsDraft } from "../src/rewards/rewardsSave"
import { rewardsApi } from "./rewardsStory"

afterEach(() => vi.unstubAllGlobals())

async function editor() {
  vi.stubGlobal("fetch", async () => Response.json({ stock: {} }))
  const api = rewardsApi("empty")
  const state = await readRewards(api)
  const saved = toForm(state.settings, state.zones, {
    ...state.shop,
    stock: state.stock,
    collections: state.collections
  })
  const form = structuredClone(saved)
  form.gifts.addCustomGiftsToOrders = !form.gifts.addCustomGiftsToOrders
  return { api, state, form, saved, products: state.products, takeOver: null, fingerprint: "" }
}

it("refuses stale drafts before writing stock or checkout", async () => {
  const draft = await editor()
  draft.state.digest = "another revision"
  const query = vi.spyOn(draft.api, "query")
  await expect(saveRewardsDraft(draft)).rejects.toThrow(StaleRewardsError)
  expect(query.mock.calls.some(([op]) => op.includes("mutation "))).toBe(false)
})

it("keeps gift edits and reports a stale settings write", async () => {
  const draft = await editor()
  const read = draft.api.query
  draft.api.query = async (op, options) =>
    op.includes("mutation RewardsMetafieldsSet")
      ? Response.json({
          data: { metafieldsSet: { userErrors: [{ code: "STALE_OBJECT", message: "Changed" }] } }
        }).json()
      : read(op, options)
  const result = await saveRewardsDraft(draft)
  expect(result.error).toBe("stale")
  expect(result.keep).toEqual({ gifts: draft.form.gifts })
})

it("keeps the gift draft if the stock service is unavailable", async () => {
  const draft = await editor()
  vi.stubGlobal(
    "fetch",
    vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ stock: {} }))
  )
  const query = vi.spyOn(draft.api, "query")
  const result = await saveRewardsDraft(draft)
  expect(result.error).toBe("failed")
  expect(result.keep).toEqual({ gifts: draft.form.gifts })
  expect(query.mock.calls.some(([op]) => op.includes("mutation "))).toBe(false)
})

it("rejects a different store on the read after saving, before refreshing the editor or storefront", async () => {
  const draft = await editor()
  const read = draft.api.query
  let written = false
  draft.api.query = async <Data>(op: string, options?: Parameters<typeof read>[1]) => {
    if (op.includes("mutation RewardsMetafieldsSet")) {
      written = true
    }
    const result = await read<Data>(op, options)
    if (written && op.includes("query RewardsShop")) {
      const response = await Response.json(result).json()
      response.data.shop.id = "other"
      return response
    }
    return result
  }
  await expect(saveRewardsDraft(draft)).rejects.toThrow(StaleRewardsError)
  expect(written).toBe(true)
})

it("compares shop context independently of the order of the currencies", () => {
  const shop = { id: "one", timeZone: "UTC", currency: "USD", otherCurrencies: ["NZD", "EUR"] }
  expect(sameRewardsShop(shop, { ...shop, otherCurrencies: ["EUR", "NZD"] })).toBe(true)
  expect(sameRewardsShop(shop, { ...shop, otherCurrencies: ["CAD", "NZD"] })).toBe(false)
  expect(sameRewardsShop(shop, { ...shop, timeZone: "America/Toronto" })).toBe(false)
  expect(sameRewardsShop(shop, { ...shop, currency: "CAD" })).toBe(false)
})
