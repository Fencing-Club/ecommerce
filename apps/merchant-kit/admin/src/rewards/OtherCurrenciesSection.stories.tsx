import { findByText } from "@testing-library/dom"
import { renderRewards, visit } from "../../tests/rewardsStory"
export default { title: "Merchant Kit/Rewards/OtherCurrenciesSection" }
export const CustomAmount = {
  render: () => renderRewards("saved"),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await visit(canvasElement, "Currencies")
    await findByText(canvasElement, "Currency amounts")
    await findByText(canvasElement, "Gift 1")
    await findByText(canvasElement, "CAD")
  }
}
