import { findByText } from "@testing-library/dom"
import { render } from "preact"
import { CoverageSection } from "./CoverageSection"
import { exampleApi } from "./StructuredDataPage.stories"
export default { title: "Merchant Kit/Structured data/Coverage" }
export const Inspect = {
  render: () => {
    const root = document.createElement("div")
    render(<CoverageSection api={exampleApi()} />, root)
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    await findByText(root, "Page coverage")
    await findByText(root, /Check page|Try again/)
  }
}
