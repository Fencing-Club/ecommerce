import { findByRole, findByText, waitFor } from "@testing-library/dom"
import { namedButton } from "./BlogWriterPage.stories"
import { workspaceFixture } from "./workspaceFixture"
export default { title: "Merchant Kit/Blog writer/EvidencePicker" }
export const EvidencePickerView = {
  render: workspaceFixture,
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    ;(await namedButton(root, "Articles")).click()
    const tab = await namedButton(root, "View ideas (2)")
    tab.click()
    await findByText(root, "Article ideas")
    ;(await namedButton(root, "New brief")).click()

    ;(await findByRole(root, "button", { name: "Add references" })).click()
    ;(await namedButton(root, "Web search")).click()
    const search = await namedButton(root, "Search the web")
    const field = root.querySelector<HTMLElementTagNameMap["s-text-area"]>("s-text-area[label='Research questions']")
    if (!field) {
      throw new Error("Missing research questions")
    }
    field.value = "How can I compare brewing ratios?"
    field.dispatchEvent(new Event("input", { bubbles: true }))
    await waitFor(() => {
      if (search.hasAttribute("disabled")) {
        throw new Error("Search still disabled")
      }
    })
    search.click()
    ;(await namedButton(root, "Pin A guide to brewing ratios")).click()
    ;(await namedButton(root, "Synced sources")).click()
    await namedButton(root, "Remove A guide to brewing ratios")
  }
}
