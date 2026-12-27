import { findByText, waitFor } from "@testing-library/dom"
import { FirstUse, openEditorSection } from "./StructuredDataPage.stories"

export default { title: "Merchant Kit/Structured data/Contact and hours" }

export const SupportAndVisits = {
  render: FirstUse.render,
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    await openEditorSection(root, "Contact and hours")
    await findByText(root, "Add contact", { selector: "s-button[commandFor]" })
    const visits = root.querySelector('s-checkbox[label="Customers can visit the shop"]')
    if (!visits) {
      throw new Error("Missing visit controls")
    }
    Object.assign(visits, { checked: true })
    visits.dispatchEvent(new Event("change", { bubbles: true }))
    await waitFor(() => {
      if (!root.querySelector('s-checkbox[label="Monday"]')) {
        throw new Error("Missing weekday controls")
      }
    })
  }
}
