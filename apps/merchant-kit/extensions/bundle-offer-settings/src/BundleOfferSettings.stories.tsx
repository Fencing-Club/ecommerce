import { findByText, waitFor } from "@testing-library/dom"
import { render } from "preact"
import en from "../locales/en.default.json"
import { BundleOfferSettings } from "./BundleOfferSettings"

export default { title: "Merchant Kit/Bundle and save/Discount settings" }

function settings(invalid: boolean) {
  const root = document.createElement("div")
  render(
    <BundleOfferSettings
      api={{
        data: {
          id: "gid://shopify/DiscountAutomaticApp/1",
          metafields: invalid ? [{ key: "function-configuration", value: "{}" }] : []
        },
        discounts: {
          discountMethod: { value: "automatic", subscribe: () => () => undefined },
          discountClasses: { value: ["product"] },
          updateDiscountClasses: () => {
            throw new Error("Unexpected class change")
          }
        },
        auth: { idToken: async () => null },
        query: async () => {
          throw new Error("Offline")
        },
        resourcePicker: async () => {
          throw new Error("Unexpected picker")
        },
        applyMetafieldChange: async () => {
          throw new Error("Unexpected save")
        },
        i18n: {
          translate: (key) =>
            Object.entries(en)
              .find(([name]) => name === key)?.[1]
              ?.toString() ?? key,
          formatCurrency: String
        }
      }}
    />,
    root
  )
  return root
}

export const InvalidSettings = {
  render: () => settings(true),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await findByText(canvasElement, en.loadHelp)
    const retry = await findByText(canvasElement, en.retry)
    retry.click()
    await findByText(canvasElement, en.loadHelp)
    if (canvasElement.querySelector("s-money-field,s-number-field")) {
      throw new Error("An unreadable configuration must stay locked")
    }
  }
}

export const PackLabels = {
  render: () => settings(false),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => {
      const fields = canvasElement.querySelectorAll("s-text-field:not([name])")
      if (fields.length < 2) {
        throw new Error("A pack and Buy 1 each need a label field")
      }
      const remove = canvasElement.querySelector("s-button[icon=delete]")
      if (!remove?.getAttribute("accessibilityLabel")) {
        throw new Error("Missing accessible pack removal button")
      }
    })
  }
}
