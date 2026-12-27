import { findByText } from "@testing-library/dom"
import { FirstUse, openEditorSection } from "./StructuredDataPage.stories"

export default { title: "Merchant Kit/Structured data/Returns" }

export const NewPolicy = {
  render: FirstUse.render,
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    await openEditorSection(root, "Returns")
    const add = await findByText(root, "Add return policy")
    add.click()
    await findByText(root, "Remove return policy")
    await openEditorSection(root, "Shipping")
    await findByText(root, "Add closure", { selector: "s-button[commandFor]" })
    await openEditorSection(root, "Returns")
    await findByText(root, "Remove return policy")
  }
}
