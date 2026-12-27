import { findByText } from "@testing-library/dom"
import { renderRewards, visit } from "../../tests/rewardsStory"
export default { title: "Merchant Kit/Rewards/FreeShippingSection" }
export const NoShipping = {
  render: () => renderRewards("saved"),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await visit(canvasElement, "Free shipping")
    await findByText(canvasElement, "Shipping and delivery")
  }
}

export const MarketAccess = {
  render: () => renderRewards("market"),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await visit(canvasElement, "Free shipping")
    await findByText(canvasElement, "Currently free from $85.00. Also applies to Canada.")
    await visit(canvasElement, "Gifts")
    await findByText(canvasElement, "Add tier")
  }
}
