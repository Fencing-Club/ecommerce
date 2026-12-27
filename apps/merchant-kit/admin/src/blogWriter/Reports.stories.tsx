import { findByRole, findByText } from "@testing-library/dom"
import { namedButton } from "./BlogWriterPage.stories"
import { publishingFixture } from "./Publishing.stories"
export default { title: "Merchant Kit/Blog writer/Reports" }
export const OverviewReports = {
  render: () => publishingFixture(true),
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    await findByText(root, "What needs your attention")
    await findByText(root, "Sources (0)")
    ;(await namedButton(root, "Competitors")).click()
    await findByText(root, "roaster.example")
    ;(await namedButton(root, "Keywords")).click()
    await findByText(root, "5 behind")
    ;(await namedButton(root, "Compare rankings")).click()
    await findByText(root, "Your pages")
    ;(await namedButton(root, "Performance")).click()
    await findByText(root, "Published articles")
    await findByText(root, "How to clean a burr grinder")
    ;(await findByRole(root, "button", { name: "View report, Choosing a grinder for filter coffee" })).click()
    await findByText(root, "Organic search (20)")
    ;(await namedButton(root, "View in Keywords")).click()
    await findByText(root, "Your pages")
    await findByText(root, "https://example.test/blogs/journal/coffee-grinder")
  }
}
