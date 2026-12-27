import { findByText } from "@testing-library/dom"
import { fixture, namedButton } from "./BlogWriterPage.stories"

export default { title: "Merchant Kit/Blog writer/Editor toolbar" }
export const Insert = {
  render: () => fixture(),
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const insert = await namedButton(root, "Insert image")
    insert.click()
    const cancel = await namedButton(root, "Cancel")
    await namedButton(root, "Choose image")
    cancel.click()
    const table = await namedButton(root, "Insert table")
    table.click()
    const addRow = await findByText(root, "Add row")
    addRow.click()
    if (root.querySelectorAll("tr").length !== 4) {
      throw new Error("Missing inserted row")
    }
  }
}
