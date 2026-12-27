import { findByText } from "@testing-library/dom"
import { renderRewards, visit } from "../../tests/rewardsStory"
export default { title: "Merchant Kit/Rewards/Summary" }
export const GiftSummary = {
  render: () => renderRewards("saved"),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await visit(canvasElement, "Free shipping")

    await findByText(canvasElement, "Summary")
    await findByText(canvasElement, /At \$100.00/)
  }
}
