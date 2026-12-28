import { findByText, fireEvent, waitFor } from "@testing-library/dom"
import { renderRewards, visit } from "../../tests/rewardsStory"
export default { title: "Merchant Kit/Rewards/GiftsSection" }
export const TenTiers = {
  render: () => renderRewards("large"),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await visit(canvasElement, "Gifts")
    await findByText(canvasElement, "Gift 10")
    await findByText(canvasElement, "Gift rules")
    const toggle = canvasElement.querySelector('s-checkbox[label="Exclude previous gift recipients"]')
    if (!toggle) {
      throw new Error("Gift exclusion control missing")
    }
    Object.assign(toggle, { checked: true })
    fireEvent.change(toggle)
    await findByText(canvasElement, "Rewards gift")
    const field = canvasElement.querySelector("#gifts-exclusion-tags")
    if (!field || field.parentElement?.querySelector("s-clickable-chip")) {
      throw new Error("Recipient tags must be entered manually")
    }
    Object.assign(field, { value: "Club recipient" })
    fireEvent.input(field)
    const add = await findByText(canvasElement, "Add Club recipient")
    add.click()
    await waitFor(() => {
      const chosen = canvasElement.querySelectorAll("s-chip[removable]")
      if (chosen.length !== 2 || chosen[1]?.textContent !== "Club recipient") {
        throw new Error("Adding a recipient tag must keep the first tag selected")
      }
    })
    Object.assign(field, { value: "Previous recipient" })
    fireEvent.input(field)
    await Promise.resolve()
    fireEvent.keyDown(field, { key: "Enter" })
    await findByText(canvasElement, "Previous recipient", { selector: "s-chip" })
  }
}
