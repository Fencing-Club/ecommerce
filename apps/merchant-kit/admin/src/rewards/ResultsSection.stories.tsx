import { findByText } from "@testing-library/dom"
import { renderRewards, visit } from "../../tests/rewardsStory"
export default { title: "Merchant Kit/Rewards/ResultsSection" }
export const AboutResults = {
  render: () => renderRewards("saved"),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await visit(canvasElement, "Results")
    await findByText(canvasElement, "About these results")
  }
}
