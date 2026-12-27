import { findByRole, findByText, waitFor } from "@testing-library/dom"
import { namedButton } from "./BlogWriterPage.stories"
import { workspaceFixture } from "./workspaceFixture"
export default { title: "Merchant Kit/Blog writer/Ideas" }
export const IdeaList = {
  render: () => workspaceFixture(),
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    ;(await namedButton(root, "Articles")).click()
    ;(await namedButton(root, "View ideas (2)")).click()
    const toggle = await findByRole(root, "button", { name: /Why this idea/ })
    toggle.click()
    await findByText(root, "Top pick")
    toggle.click()
    await waitFor(() => {
      if (toggle.getAttribute("aria-expanded") !== "false") {
        throw new Error("Explanation still open")
      }
    })
    const keywords = await findByRole(root, "button", { name: "View keywords" })
    if (keywords.lastElementChild?.getAttribute("type") !== "arrow-right") {
      throw new Error("Forward arrow must follow the label")
    }
    keywords.click()
    await namedButton(root, "Keywords")
  }
}
