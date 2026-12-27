import { findByText } from "@testing-library/dom"
import { render } from "preact"
import { Accordion } from "./Accordion"

export default { title: "Merchant Kit/Structured data/Accordion" }

export const PublicInformation = {
  render: () => {
    const root = document.createElement("div")
    render(<Accordion label="Review public information">Example shop</Accordion>, root)
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const toggle = await findByText(root, "Review public information", { selector: "summary" })
    const panel = toggle.closest("details")
    if (!panel || panel.open) {
      throw new Error("Expected the review to start closed")
    }
    toggle.click()
    if (!panel.open) {
      throw new Error("The review did not open")
    }
    toggle.click()
    if (panel.open) {
      throw new Error("The review did not close")
    }
  }
}
