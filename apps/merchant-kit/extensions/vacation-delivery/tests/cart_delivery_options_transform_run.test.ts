import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import type { CartInput } from "../generated/api"
import { cartDeliveryOptionsTransformRun } from "../src/cart_delivery_options_transform_run"

/** The sample cart in tests/inputs, which `shopify app function run` also takes: a store away until Jan 4. */
const awayInput = (): CartInput => JSON.parse(readFileSync(new URL("inputs/away.json", import.meta.url), "utf8"))

/** The vacation in tests/inputs/away.json. */
const vacation = {
  version: 1,
  startsOn: "2026-12-24",
  endsOn: "2027-01-04",
  shipsOn: "2027-01-06",
  timeZone: "America/Los_Angeles",
  orders: "keep",
  notice: { daysBefore: 7, message: "", link: "" },
  email: true
}

const on = (date: string): CartInput => {
  const input = awayInput()
  return { ...input, shop: { ...input.shop, localTime: { date } } }
}

describe("cartDeliveryOptionsTransformRun", () => {
  it("adds when the order goes out to each option but store pickup while the store is away", () => {
    expect(cartDeliveryOptionsTransformRun(awayInput())).toEqual({
      operations: [
        { deliveryOptionRename: { deliveryOptionHandle: "usps-ground", title: "Ground Advantage, ships Jan 6" } },
        { deliveryOptionRename: { deliveryOptionHandle: "usps-priority", title: "Priority Mail, ships Jan 6" } },
        { deliveryOptionRename: { deliveryOptionHandle: "pickup-point", title: "Pickup point, ships Jan 6" } },
        { deliveryOptionRename: { deliveryOptionHandle: "local-delivery", title: "Local delivery, from Jan 6" } }
      ]
    })
  })

  it("renames from the first day away through the last", () => {
    expect(cartDeliveryOptionsTransformRun(on("2026-12-24")).operations).toHaveLength(4)
    expect(cartDeliveryOptionsTransformRun(on("2027-01-04")).operations).toHaveLength(4)
  })

  it("leaves the names alone when orders are paused, as checkout is closed", () => {
    const input = awayInput()
    const paused = { ...vacation, orders: "pause" }
    expect(
      cartDeliveryOptionsTransformRun({ ...input, shop: { ...input.shop, vacation: { jsonValue: paused } } })
    ).toEqual({ operations: [] })
  })

  it("leaves checkout alone before and after the vacation", () => {
    expect(cartDeliveryOptionsTransformRun(on("2026-12-23"))).toEqual({ operations: [] })
    expect(cartDeliveryOptionsTransformRun(on("2027-01-05"))).toEqual({ operations: [] })
  })

  it("leaves checkout alone when the store has no vacation, or one with dates out of order", () => {
    const input = awayInput()
    expect(cartDeliveryOptionsTransformRun({ ...input, shop: { ...input.shop, vacation: null } })).toEqual({
      operations: []
    })
    const backwards = { ...vacation, startsOn: "2027-01-04", endsOn: "2026-12-24" }
    expect(
      cartDeliveryOptionsTransformRun({ ...input, shop: { ...input.shop, vacation: { jsonValue: backwards } } })
    ).toEqual({ operations: [] })
  })

  it("withholds dates for split or non-shipping groups and conflicting dispatch calendars", () => {
    const input = awayInput()
    const group = input.cart.deliveryGroups[0]
    if (!group) {
      throw new Error("Missing group")
    }
    const run = cartDeliveryOptionsTransformRun
    expect(run({ ...input, cart: { deliveryGroups: [group, group] } }).operations).toEqual([])
    expect(run({ ...input, cart: { deliveryGroups: [{ ...group, cartLines: [] }] } }).operations).toEqual([])
    for (const facts of [
      { version: 1, shipping: { days: ["Monday"] } },
      { version: 1, closures: [{ startsOn: "2027-01-06", endsOn: "2027-01-06" }] }
    ]) {
      expect(run({ ...input, shop: { ...input.shop, storeFacts: { jsonValue: facts } } }).operations).toEqual([])
    }
  })
  it("keeps the rate handle and does not double-label a previously renamed rate", () => {
    const input = awayInput()
    const option = input.cart.deliveryGroups[0]?.deliveryOptions[0]
    if (!option) {
      throw new Error("Missing shipping option")
    }
    option.title = "Livraison gratuite, ships Jan 6"
    expect(cartDeliveryOptionsTransformRun(input).operations).toHaveLength(3)
    option.title = "Livraison gratuite"
    expect(cartDeliveryOptionsTransformRun(input).operations[0]).toEqual({
      deliveryOptionRename: { deliveryOptionHandle: option.handle, title: "Livraison gratuite, ships Jan 6" }
    })
  })
})
