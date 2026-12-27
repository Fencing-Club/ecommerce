import { findByText } from "@testing-library/dom"
import { namedButton } from "./BlogWriterPage.stories"
import { workspaceFixture } from "./workspaceFixture"
export default { title: "Merchant Kit/Blog writer/Planner" }
export const PlannerView = {
  render: workspaceFixture,
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    ;(await namedButton(root, "Articles")).click()
    const tab = await namedButton(root, "View ideas (2)")
    tab.click()

    await findByText(root, "Article ideas")
    ;(await namedButton(root, "Find ideas")).click()
    await findByText(root, "Recent activity")
  }
}
