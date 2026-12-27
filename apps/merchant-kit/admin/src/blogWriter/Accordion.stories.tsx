import { getByRole } from "@testing-library/dom"
import { render } from "preact"
import { Accordion } from "./Accordion"
export default { title: "Merchant Kit/Blog writer/Accordion" }
export const Feedback = {
  render: () => {
    const root = document.createElement("div")
    render(
      <Accordion label="Reader value" value="9 of 10">
        Explain how to weigh the water.
      </Accordion>,
      root
    )
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const button = getByRole(root, "button", { name: /Reader value/ })
    const panel = root.querySelector("section")
    if (!panel || button.getAttribute("aria-controls") !== panel.id || !panel.hidden) {
      throw new Error("Missing collapsed panel")
    }
    for (const expanded of [true, false]) {
      button.click()
      await new Promise<void>((resolve) => queueMicrotask(resolve))
      if (panel.hidden === expanded || button.getAttribute("aria-expanded") !== String(expanded)) {
        throw new Error("Accordion state mismatch")
      }
    }
  }
}
