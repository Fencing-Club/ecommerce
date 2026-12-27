import { findByText, findByRole } from "@testing-library/dom"
import { render } from "preact"
import { GoogleSetup } from "./GoogleSetup"
import { exampleApi } from "./StructuredDataPage.stories"
export default { title: "Merchant Kit/Structured data/Google sign-in" }
export const Blocked = {
  render: () => {
    const root = document.createElement("div")
    render(
      <GoogleSetup api={exampleApi()} service="merchant" popup={null} reuse={false} onClose={() => undefined} />,
      root
    )
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    await findByText(root, /Allow pop-ups/)
    await findByText(root, "Use another Google account")
  }
}

export const Accounts = {
  render: () => {
    const root = document.createElement("div")
    render(<GoogleSetup api={exampleApi()} service="merchant" reuse onClose={() => undefined} />, root)
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const radio = await findByRole(root, "radio", { name: /Sample store/ })
    await findByText(root, /outlet.example/)
    if (!radio.matches(":checked") || root.querySelectorAll('input[type="radio"]').length !== 1) {
      throw new Error("Only the eligible account should be selectable")
    }
    ;(await findByText(root, "Continue")).click()
    await findByText(root, "Change Merchant Center account")
  }
}
