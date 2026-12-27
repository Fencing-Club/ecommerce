import { findByText } from "@testing-library/dom"
import { namedButton } from "./BlogWriterPage.stories"
import { workspaceFixture } from "./workspaceFixture"
export default { title: "Merchant Kit/Blog writer/Library" }
export const LibraryView = {
  render: workspaceFixture,
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const tab = await namedButton(root, "Articles")
    tab.click()

    await findByText(root, "Article library")
  }
}
