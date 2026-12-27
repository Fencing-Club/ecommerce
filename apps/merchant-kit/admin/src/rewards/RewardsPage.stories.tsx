import { findByText } from "@testing-library/dom"
import { renderRewards } from "../../tests/rewardsStory"
export default { title: "Merchant Kit/Rewards/RewardsPage" }
export const FirstUse = {
  render: () => renderRewards("empty"),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await findByText(canvasElement, "Set up your first reward")
  }
}
export const Retry = {
  render: () => renderRewards("denied"),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const retry = await findByText(canvasElement, "Try again")
    retry.click()
    await findByText(canvasElement, "Rewards by amount")
  }
}
