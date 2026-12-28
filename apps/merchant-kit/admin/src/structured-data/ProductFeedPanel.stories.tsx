import { findByText, waitFor } from "@testing-library/dom"
import { render } from "preact"
import { createI18n } from "../adminApi"
import { ProductFeedPanel } from "./ProductFeedPanel"

export default { title: "Merchant Kit/Structured data/Product feed" }
export const Compare = {
  render: () => {
    const root = document.createElement("div")
    const i18n = createI18n("en-US")
    const feed = {
      url: "https://shop.example/products/shirt",
      country: "US",
      offers: [
        { variant: "42", price: "12", currency: "USD", availability: "InStock", condition: "NewCondition", gtin: "" }
      ]
    }
    render(
      <ProductFeedPanel feed={feed} t={(key, values) => i18n.translate("structuredData.coverage." + key, values)} />,
      root
    )
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const trigger = await findByText(root, "Compare a product feed", { selector: "button" })
    const target = root.querySelector('s-drop-zone[label="Choose a product feed"]')
    if (!trigger || !target) {
      throw new Error("Missing feed controls")
    }
    const check = (expanded: boolean) =>
      waitFor(() => {
        const panel = target.closest("[id='" + trigger.getAttribute("aria-controls") + "']")
        if (
          !panel ||
          panel.hasAttribute("hidden") === expanded ||
          trigger.getAttribute("aria-expanded") !== String(expanded)
        ) {
          throw new Error("The panel and its trigger must agree")
        }
      })
    await check(false)
    trigger.click()
    await check(true)
    trigger.click()
    await check(false)
    trigger.click()
    await check(true)
  }
}
