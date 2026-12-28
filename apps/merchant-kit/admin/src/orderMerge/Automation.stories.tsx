import { findByText, queryByText } from "@testing-library/dom"
import { render } from "preact"
import { exampleApi, exampleStore } from "../../tests/orderMergeFixture"
import { Automation } from "./Automation"
export default { title: "Merchant Kit/Order Merge/Automation" }
export const Pausing = {
  render() {
    const root = document.createElement("div")
    render(
      <Automation
        api={exampleApi}
        data={{ ...exampleStore(Date.now()), active: 1 }}
        edit={() => undefined}
        run={() => undefined}
        busy={false}
        save={() => undefined}
      />,
      root
    )
    return root
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    ;(await findByText(canvasElement, "Pause automation")).click()
    ;(await findByText(canvasElement, "Keep running")).click()
    ;(await findByText(canvasElement, "Preview results")).click()
    await findByText(canvasElement, "Before activation")
    ;(await findByText(canvasElement, "Custom")).click()
    const run = await findByText(canvasElement, "Run preview")
    const from = canvasElement.querySelector('s-date-field[label="From"]')
    if (!from || queryByText(canvasElement, "90 days")) {
      throw new Error("Offer the last 60 days only")
    }
    Object.assign(from, { value: "2020-01-01" })
    from.dispatchEvent(new Event("change", { bubbles: true }))
    await findByText(canvasElement, "Choose a start date in the last 60 days.")
    if (!run.hasAttribute("disabled")) {
      throw new Error("Block a preview of older orders")
    }
  }
}
