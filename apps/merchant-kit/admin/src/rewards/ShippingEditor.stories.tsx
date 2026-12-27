import { findByText, queryByText } from "@testing-library/dom"
import { renderRewards, visit } from "../../tests/rewardsStory"

export default { title: "Merchant Kit/Rewards/Shipping editor" }

export const IncompleteMarkets = {
  render: () => renderRewards("incomplete"),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await visit(canvasElement, "Free shipping")
    await findByText(canvasElement, /Shopify returned incomplete shipping details/)
    if (queryByText(canvasElement, /Allow Rewards to change/) || canvasElement.querySelector("#free-shipping-on")) {
      throw new Error("An incomplete response must not offer access or editing")
    }
    await visit(canvasElement, "Gifts")
    await findByText(canvasElement, "Add tier")
  }
}
