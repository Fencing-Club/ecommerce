import { findByText, findAllByText } from "@testing-library/dom"
import { render } from "preact"
import { exampleApi } from "../StructuredDataPage.stories"
import { IssuesPage } from "./IssuesPage"

export default { title: "Merchant Kit/Structured data/Issues" }

export const LongList = {
  render: () => {
    const root = document.createElement("div")
    render(<IssuesPage api={exampleApi()} />, root)
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const [open] = await findAllByText(root, "Review pages", { selector: "s-button" })
    const frequency = root.querySelector('s-select[label="Frequency"]')
    if (
      !root.querySelector('s-checkbox[label="Email me a summary of open issues"]') ||
      Array.from(frequency?.querySelectorAll("s-option") ?? [], (option) => option.textContent).join(",") !==
        "Daily,Weekly,Monthly"
    ) {
      throw new Error("Missing email report settings")
    }
    open.click()
    await findByText(root, "1–10 of 251")
    const next = await findByText(root, "Next")
    next.click()
    await findByText(root, "11–20 of 251")
    await findByText(root, "Socks 11")
    const coverage = await findByText(root, "What was checked")
    coverage.click()
    await findByText(root, "product.alt (250)")
    await findByText(root, "Remove saved password")
  }
}
