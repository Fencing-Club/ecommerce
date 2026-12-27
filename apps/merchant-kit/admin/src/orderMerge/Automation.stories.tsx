import { findByText } from "@testing-library/dom"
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
    await findByText(canvasElement, "Run preview")
  }
}
