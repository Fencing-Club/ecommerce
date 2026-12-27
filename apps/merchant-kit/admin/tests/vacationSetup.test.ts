import { describe, expect, it } from "vitest"
import type { AdminQuery } from "../../shared/adminApi"
import { vacationState } from "../../shared/vacationState"
import { fetchTheme, saveThemeDraws } from "../src/vacation/vacationApi"
import { noticeEditorUrl, placementUrl, setupSteps, themeSetup, themeDraws } from "../src/vacation/vacationSetup"

const id = "gid://shopify/OnlineStoreTheme/12"
const block = (handle: string) => ({ type: "shopify://apps/merchant-kit/blocks/" + handle + "/id" })
const notice = block("vacation-notice")
const ship = block("vacation-ship-date")
const section = (blocks: object, extra: object = {}) => ({ type: "main", blocks, ...extra })
const file = (filename: string, body: object | string) => ({
  filename,
  content: typeof body === "string" ? body : JSON.stringify(body)
})
const template = (name: string, blocks: object, extra: object = {}) =>
  file("templates/" + name + ".json", { sections: { main: section(blocks, extra) } })
const snapshot = {
  id,
  name: "Published",
  updatedAt: "stamp",
  files: [
    file("config/settings_data.json", { current: "A", presets: { A: { blocks: { notice } } } }),
    template("product", { group: section({ nested: ship }) }),
    template("cart", { ship })
  ]
}
const defaults = { notice: null, shipDate: null, cart: null }
const state = {
  saved: true,
  orders: "keep" as const,
  native: defaults,
  deliveryDatesEnabled: true,
  theme: themeSetup(snapshot)
}
const declared = { jsonValue: id, compareDigest: "original" }
const empty = themeSetup({ ...snapshot, files: [file("config/settings_data.json", { current: {} })] })

describe("live vacation placements", () => {
  it("checks enabled, ordered, nested product and cart blocks and a preset embed", () => {
    expect(setupSteps(state)).toEqual([
      { step: "dates", done: true },
      { step: "notice", done: true },
      { step: "shipDate", done: true },
      { step: "cart", done: true },
      { step: "deliveryDates", done: false }
    ])
    expect(setupSteps({ ...state, orders: "pause" })).toHaveLength(4)
  })
  it("keeps missing alternatives and disabled parents out of the ready state", () => {
    const theme = themeSetup({
      ...snapshot,
      files: [
        ...snapshot.files,
        template("product.blue", { group: section({ ship }, { disabled: true }) }),
        template("product.sale", { ship }, { block_order: [] }),
        template("cart.other", { ship: { ...ship, disabled: true } }),
        template("product.wrong", { ship: { type: "shopify://apps/other/blocks/vacation-ship-date/id" } })
      ]
    })
    expect(theme.missing).toEqual({ shipDate: ["product.blue", "product.sale", "product.wrong"], cart: ["cart.other"] })
  })
  it("distinguishes a placed notice from an unused group and disabled embed", () => {
    const group = file("sections/header-group.json", {
      type: "header",
      sections: { nested: section({ a: block("vacation-announcement") }) }
    })
    const files = [
      file("config/settings_data.json", { current: { blocks: { n: { ...notice, disabled: true } } } }),
      group
    ]
    expect(themeSetup({ ...snapshot, files })).toMatchObject({ embed: false, header: false, placed: [] })
    const layout = file("layout/theme.liquid", "{% sections 'header-group' %}")
    expect(themeSetup({ ...snapshot, files: [...files, layout] })).toMatchObject({
      header: true,
      placed: ["header-group"]
    })
    expect(
      themeSetup({
        ...snapshot,
        files: [...files, file("layout/theme.liquid", "{% comment %}" + layout.content + "{% endcomment %}")]
      }).placed
    ).toEqual([])
  })
  it("never treats shop-wide flags or previous themes as evidence", () => {
    const native = { ...defaults, notice: declared, shipDate: declared }
    expect(setupSteps({ ...state, native, theme: empty }).map((s) => s.done)).toEqual([true, true, true, false, false])
    for (const theme of [null, { ...empty, id: "replacement" }]) {
      expect(
        setupSteps({ ...state, native, theme })
          .slice(1, 4)
          .every((s) => !s.done)
      ).toBe(true)
    }
    expect(themeDraws({ native: { ...native, notice: { ...declared, jsonValue: true } } }, empty, "notice")).toBe(false)
  })
  it("links to the correct app surface", () => {
    expect(noticeEditorUrl("app")).toContain("activateAppId=app/vacation-notice")
    expect(placementUrl("app", "index", empty)).toContain("vacation-announcement&target=newAppsSection")
    expect(placementUrl("app", "index", { header: true })).toContain("vacation-announcement&target=sectionGroup:header")
    expect(placementUrl("app", "cart")).toContain(
      "template=cart&addAppBlockId=app/vacation-ship-date&target=newAppsSection"
    )
  })
  it("does not overwrite a theme decision after publish or permission loss", async () => {
    const writes: unknown[] = []
    let current = id
    const query: AdminQuery = async (q, { variables } = {}) => {
      if (q.includes("metafieldsSet")) {
        writes.push(variables)
      }
      return Response.json({
        data: {
          shop: { id: "shop", ianaTimezone: "UTC", themeNotice: declared },
          deliveryPromiseSettings: { deliveryDatesEnabled: false },
          deliveryCustomizations: { nodes: [] },
          validations: { nodes: [] },
          shopifyFunctions: { nodes: [] },
          themes: {
            nodes: [
              {
                id: current,
                name: "Published",
                role: "MAIN",
                processing: false,
                processingFailed: false,
                updatedAt: "stamp",
                files: {
                  nodes: [{ filename: "config/settings_data.json", body: { content: '{"current":{}}' } }],
                  pageInfo: { hasNextPage: false }
                }
              }
            ]
          },
          metafieldsSet: { userErrors: [] }
        }
      }).json()
    }
    const settings = { ...(await vacationState(query)), theme: await fetchTheme(query), ordersWhileAway: null }
    await saveThemeDraws(query, settings, "notice", false)
    expect(writes).toMatchObject([{ metafields: [{ value: "app", compareDigest: "original", ownerId: "shop" }] }])
    current = "replacement"
    await expect(saveThemeDraws(query, settings, "shipDate", true)).rejects.toThrow(/Published theme/)
    expect(writes).toHaveLength(1)
    expect(
      await fetchTheme(async () => {
        throw new Error("Access denied")
      })
    ).toBeNull()
  })
})
