import { describe, expect, it } from "vitest"
import { setupSteps, themeSetup } from "../src/vacation/vacationSetup"

const notice = (disabled: boolean) => ({
  type: "shopify://apps/merchant-kit/blocks/vacation-notice/0b4c",
  disabled
})

const settingsData = (blocks: object) =>
  `/*\n * IMPORTANT: The contents of this file are auto-generated.\n */\n${JSON.stringify({ current: { blocks } })}`

const productTemplate = (blocks: object) =>
  JSON.stringify({ sections: { main: { type: "main-product", blocks }, related: { type: "related" } } })

describe("the live theme's blocks", () => {
  it("finds the notice switched on, below Shopify's comment", () => {
    expect(themeSetup("Horizon", settingsData({ a: notice(false) }), "").notice).toBe(true)
  })

  it("doesn't count the notice while it's switched off", () => {
    expect(themeSetup("Horizon", settingsData({ a: notice(true) }), "").notice).toBe(false)
  })

  it("reads the settings from a preset when the theme uses one", () => {
    const data = JSON.stringify({ current: "Dawn", presets: { Dawn: { blocks: { a: notice(false) } } } })
    expect(themeSetup("Dawn", data, "").notice).toBe(true)
  })

  it("finds the Ship date block in the product template", () => {
    const blocks = { b: { type: "shopify://apps/merchant-kit/blocks/vacation-ship-date/9f2e" } }
    expect(themeSetup("Horizon", "", productTemplate(blocks)).shipDate).toBe(true)
    expect(themeSetup("Horizon", "", productTemplate({ b: { type: "price" } })).shipDate).toBe(false)
  })

  it("finds nothing in files it can't read", () => {
    expect(themeSetup("Horizon", "{", "not json")).toEqual({ name: "Horizon", notice: false, shipDate: false })
  })
})

describe("the setup guide", () => {
  const state = {
    saved: true,
    orders: "keep" as const,
    theme: { name: "Horizon", notice: false, shipDate: true },
    themeDraws: { notice: false, shipDate: false },
    deliveryDatesEnabled: true
  }

  it("checks each step against the store", () => {
    expect(setupSteps(state)).toEqual([
      { step: "dates", done: true },
      { step: "notice", done: false },
      { step: "shipDate", done: true },
      { step: "deliveryDates", done: false }
    ])
  })

  it("counts the notice done when the theme draws its own", () => {
    expect(setupSteps({ ...state, themeDraws: { notice: true, shipDate: false } })[1]).toEqual({
      step: "notice",
      done: true
    })
  })

  it("counts the Ship date done when the theme draws its own, without the block", () => {
    const theme = { name: "Fencing Club", notice: false, shipDate: false }
    expect(setupSteps({ ...state, theme })[2]).toEqual({ step: "shipDate", done: false })
    expect(setupSteps({ ...state, theme, themeDraws: { notice: false, shipDate: true } })[2]).toEqual({
      step: "shipDate",
      done: true
    })
  })

  it("leaves out delivery dates while orders are paused", () => {
    expect(setupSteps({ ...state, orders: "pause" }).map(({ step }) => step)).toEqual(["dates", "notice", "shipDate"])
  })

  it("leaves the theme steps to do when the theme can't be read", () => {
    const steps = setupSteps({ ...state, theme: null, deliveryDatesEnabled: false })
    expect(steps.filter(({ done }) => !done).map(({ step }) => step)).toEqual(["notice", "shipDate"])
  })
})
