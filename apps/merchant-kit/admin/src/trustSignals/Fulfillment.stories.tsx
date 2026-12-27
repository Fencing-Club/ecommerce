import { getByText } from "@testing-library/dom"
import { render } from "preact"
import { createI18n } from "../adminApi"
import { scoped } from "./copy"
import { Fulfillment } from "./Fulfillment"
import { preset } from "./sources"

export default { title: "Merchant Kit/Trust signals/Fulfillment" }
export const LocalDelivery = {
  render: () => {
    const root = document.createElement("div")
    const t = scoped(createI18n("en").translate)
    const data = {
      shopId: "example",
      signals: [],
      digest: null,
      rewards: null,
      facts: null,
      shopEmail: "",
      shopPhone: "",
      shopCountry: "US",
      currency: "USD",
      timeZone: "UTC",
      countries: [],
      locales: []
    }
    render(
      <Fulfillment
        i18n={createI18n("en")}
        t={t}
        draft={preset("example", "local-delivery", t, false)}
        data={data}
        update={() => undefined}
        query={async () => ({})}
      />,
      root
    )
    return root
  },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    getByText(canvasElement, "Shipping and delivery")
    getByText(canvasElement, "Shopify policies")
  }
}
