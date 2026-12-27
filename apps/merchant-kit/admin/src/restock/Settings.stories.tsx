import { findByText } from "@testing-library/dom"
import { render } from "preact"
import { defaultRestockSettings } from "../../../shared/restockSettings"
import { createI18n, type AdminApi } from "../adminApi"
import { Context } from "./components"
import type { Desk } from "./model"
import { Checks, Setup } from "./Settings"

export default { title: "Merchant Kit/Back in stock/Signup" }
type Canvas = { canvasElement: HTMLElement }
function example(mode: "install" | "visible" | "submitted") {
  const api: AdminApi = {
    i18n: createI18n("en-US"),
    appId: "example",
    intents: {},
    loading: () => undefined,
    toast: { show: () => undefined },
    idToken: async () => "test",
    saveBar: { show: async () => undefined, hide: async () => undefined, leaveConfirmation: async () => undefined },
    pickVariant: async () => null,
    pickCollections: async () => null,
    query: async () => ({ errors: [{ message: "offline" }] })
  }
  const sample = {
    id: "gid://shopify/ProductVariant/101",
    productId: "gid://shopify/Product/1",
    productTitle: "Stoneware mug",
    variantTitle: "Blue",
    sku: "BLUE",
    stock: 0,
    levels: [],
    imageUrl: null,
    published: true,
    url: "https://shop.example/products/mug",
    templateSuffix: "mugs"
  }
  const proof =
    mode === "install"
      ? undefined
      : {
          themeId: "theme",
          variantId: sample.id,
          template: "product.mugs",
          updatedAt: "today",
          country: "CA",
          path: "/apps/merchant-kit",
          stage: mode
        }
  const desk: Desk = {
    settings: defaultRestockSettings,
    form: !!proof,
    sample,
    theme: {
      id: "theme",
      updatedAt: "today",
      template: "product.mugs",
      sample: sample.id,
      placements: [{ template: "product.mugs", target: "mainSection", installed: proof ? "app" : null }]
    },
    shop: { name: "Shop", ianaTimezone: "UTC", currencyCode: "CAD" },
    lists: [],
    entries: [],
    now: Date.now(),
    activity: {
      sender: "alerts@example.com",
      verified: false,
      tracking: false,
      configured: false,
      rounds: [],
      evidence: [],
      collection: true,
      checks: [{ at: Date.now(), inventory: true, sender: false, form: !!proof, proof }]
    }
  }
  const canvas = document.createElement("div")
  canvas.className = "bis"
  render(
    <Context.Provider
      value={{
        desk,
        api,
        route: { view: mode === "install" ? "setup" : "checks" },
        busy: false,
        go: () => undefined,
        refresh: async () => undefined,
        back: () => undefined,
        sales: null,
        days: 30,
        setDays: () => undefined,
        mobile: false,
        pending: undefined,
        run: () => undefined
      }}
    >
      {mode === "install" ? <Setup /> : <Checks />}
    </Context.Provider>,
    canvas
  )
  return canvas
}
export const Install = {
  render: () => example("install"),
  play: async ({ canvasElement }: Canvas) => {
    const editor = await findByText(canvasElement, "Open theme editor")
    if (
      !editor
        .getAttribute("href")
        ?.includes("template=product.mugs&addAppBlockId=example/back-in-stock&target=mainSection")
    ) {
      throw new Error("Wrong template")
    }
  }
}
function check(stage: "visible" | "submitted", message: string) {
  return {
    render: () => example(stage),
    play: async ({ canvasElement }: Canvas) => {
      await findByText(canvasElement, message, { selector: "output strong" })
      const link = await findByText(canvasElement, "Open product page")
      if (!link.getAttribute("href")?.endsWith("?variant=101")) {
        throw new Error("Wrong variant")
      }
      await findByText(canvasElement, "Run setup test")
    }
  }
}
export const Visible = check("visible", "Form visible")
export const Confirmed = check("submitted", "Signup confirmed")
