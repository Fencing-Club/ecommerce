import { waitFor } from "@testing-library/dom"
import { render } from "preact"
import { useState } from "preact/hooks"
import { SectionSwitcher } from "./SectionSwitcher"

export default { title: "Merchant Kit/Section switcher" }

function Example() {
  const [view, setView] = useState("overview")
  return (
    <SectionSwitcher
      label="Rewards"
      selected={view}
      onSelect={setView}
      selectedLabel={(label) => label + ", selected"}
      options={[
        { id: "overview", label: "Overview" },
        { id: "gifts", label: "Gifts" }
      ]}
    />
  )
}
export const Sections = {
  render: () => {
    const canvas = document.createElement("div")
    render(<Example />, canvas)
    return canvas
  },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const buttons = canvasElement.querySelectorAll("s-button")
    buttons[1]?.click()
    await waitFor(() => {
      if (buttons[0]?.getAttribute("aria-pressed") !== "false" || buttons[1]?.getAttribute("aria-pressed") !== "true") {
        throw new Error("Select the second section and release the first")
      }
    })
  }
}
