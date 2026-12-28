import { findByRole, findByText } from "@testing-library/dom"
import { namedButton } from "./BlogWriterPage.stories"
import { publishingFixture } from "./Publishing.stories"
export default { title: "Merchant Kit/Blog writer/IdeaEvidence" }
export const Suggestion = {
  render: () => publishingFixture(true),
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    ;(await namedButton(root, "Articles")).click()
    ;(await namedButton(root, "View ideas (1)")).click()
    ;(await findByRole(root, "button", { name: /Why this idea/ })).click()
    await findByText(root, "410")
    await findByText(root, "4.4%")
    await findByText(root, "120")
    ;(await namedButton(root, "Review update brief")).click()
    await findByText(root, "Saving this brief leaves the published article unchanged.")
    await findByText(root, "Start with the smallest batch you brew at home.")
    ;(await namedButton(root, "Cancel")).click()
    ;(await namedButton(root, "Dismiss")).click()
    ;(await findByRole(root, "button", { name: "Dismissed ideas" })).click()
    await namedButton(root, "Restore idea")
  }
}
