import { findByRole } from "@testing-library/dom"
import gift from "lucide-static/icons/gift.svg"
import { render } from "preact"
import { Icon } from "./Icon"

export default { title: "Merchant Kit/Icon" }

export const WithLabel = {
  render: () => {
    const canvas = document.createElement("div")
    render(
      <button type="button">
        <Icon src={gift} size={20} /> Add gift
      </button>,
      canvas
    )
    return canvas
  },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const button = await findByRole(canvasElement, "button", { name: "Add gift" })
    if (!button.querySelector('[aria-hidden="true"]')) {
      throw new Error("The decorative icon must stay hidden")
    }
  }
}
