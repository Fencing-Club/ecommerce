import { findByText } from "@testing-library/dom"
import { namedButton } from "./BlogWriterPage.stories"
import { workspaceFixture } from "./workspaceFixture"
export default { title: "Merchant Kit/Blog writer/Article type" }
export const ArticleTypeView = {
  render: workspaceFixture,
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    ;(await namedButton(root, "Articles")).click()
    const tab = await namedButton(root, "View ideas (2)")
    tab.click()
    await findByText(root, "Article ideas")
    ;(await namedButton(root, "New brief")).click()
    await findByText(root, "Interview")
    const field = root.querySelector('s-select[label="Article type"]')
    if (!field) {
      throw new Error("Article type unavailable")
    }
    Object.assign(field, { value: "custom" })
    field.dispatchEvent(new Event("change", { bubbles: true }))
    await new Promise<void>((resolve) => queueMicrotask(resolve))
    if (!root.querySelector("s-text-area[required]")) {
      throw new Error("Describe the custom format")
    }
  }
}
