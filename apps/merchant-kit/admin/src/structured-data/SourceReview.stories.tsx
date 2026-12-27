import { findByText } from "@testing-library/dom"
import { render } from "preact"
import { SourceReview } from "./SourceReview"
import { exampleApi } from "./StructuredDataPage.stories"
export default { title: "Merchant Kit/Structured data/Review sources" }
export const Prices = {
  render: () => {
    const root = document.createElement("div")
    const api = exampleApi()
    render(
      <SourceReview
        api={api}
        when=""
        t={(key, opts) => api.i18n.translate("structuredData.coverage." + key, opts)}
        report={{
          path: "/products/gear",
          incomplete: false,
          entities: [],
          notices: [],
          sources: [
            { owner: "external", stage: "original" },
            { owner: "external", stage: "added" }
          ]
        }}
        pair={[
          { property: "price", value: "129", currency: "USD", script: 1 },
          {
            property: "price",
            value: "149",
            currency: "USD",
            script: 2,
            excerpt: { type: "Offer", value: "149.00", currency: "USD" }
          }
        ]}
        onCheck={() => undefined}
        onBack={() => undefined}
      />,
      root
    )
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    await findByText(root, "Original page markup")
    await findByText(root, "Added after page load")
    ;(await findByText(root, /View code for .*149/)).click()
    await findByText(root, /JSON-LD block 2 in this check/)
    await findByText(root, "offers.price")
    await findByText(root, "Developer details")
    await findByText(root, /"price": "149.00"/, { selector: "s-modal .sg-highlight" })
    await findByText(root, "Close")
  }
}
