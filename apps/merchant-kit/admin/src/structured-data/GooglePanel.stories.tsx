import { findByText } from "@testing-library/dom"
import { render } from "preact"
import { GooglePanel } from "./GooglePanel"
import { exampleApi } from "./StructuredDataPage.stories"
export default { title: "Merchant Kit/Structured data/Google connections" }
export const Connected = {
  render: () => {
    const root = document.createElement("div")
    render(<GooglePanel api={exampleApi()} zone="UTC" dirty={false} onCoverage={() => undefined} />, root)
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    await findByText(root, "Total variants")
    await findByText(root, "128")
    await findByText(root, "74")
    ;(await findByText(root, "Review pages")).click()
    await findByText(root, "Search Console pages")
  }
}
