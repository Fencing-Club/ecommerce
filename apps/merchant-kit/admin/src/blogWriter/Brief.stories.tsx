import { findByRole, findByText, waitFor } from "@testing-library/dom"
import { namedButton } from "./BlogWriterPage.stories"
import { publishingFixture } from "./Publishing.stories"
export default { title: "Merchant Kit/Blog writer/Brief" }
export const ManualNotes = {
  render: () => publishingFixture(),
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    ;(await namedButton(root, "New brief")).click()
    await findByRole(root, "textbox", { name: "What would you like to write?" })
    ;(await findByRole(root, "button", { name: "Choose keywords" })).click()
    ;(await namedButton(root, "filter coffee")).click()
    const field = root.querySelector('s-text-field[label="Working title (optional)"]')
    if (!field) {
      throw new Error("Working title missing")
    }
    Object.assign(field, { value: "A morning with our coffee roaster" })
    field.dispatchEvent(new Event("input", { bubbles: true }))
    await waitFor(async () => {
      if ((await namedButton(root, "Save brief")).hasAttribute("disabled")) {
        throw new Error("Notes incomplete")
      }
    })
    ;(await namedButton(root, "Save brief")).click()
    await findByText(root, "A morning with our coffee roaster")
    await findByText(root, "Brief ready", { selector: "s-badge" })
  }
}
