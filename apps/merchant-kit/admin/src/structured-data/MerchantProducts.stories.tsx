import { findByText } from "@testing-library/dom"
import { render } from "preact"
import { googleExample } from "./googleExamples"
import { words } from "./googleUi"
import { MerchantProducts } from "./MerchantProducts"
import { exampleApi } from "./StructuredDataPage.stories"
export default { title: "Merchant Kit/Structured data/Merchant Center products" }
export const Products = {
  render: () => {
    const root = document.createElement("div")
    const api = exampleApi()
    const { overview, merchant } = googleExample()
    render(
      <MerchantProducts
        api={api}
        zone="UTC"
        overview={overview}
        merchant={merchant}
        busy={false}
        t={words(api)}
        onBack={() => undefined}
        onCoverage={() => undefined}
        onRefresh={() => undefined}
      />,
      root
    )
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    ;(await findByText(root, "Review")).click()
    await findByText(root, "Review page coverage")
    await findByText(root, "Different")
  }
}
