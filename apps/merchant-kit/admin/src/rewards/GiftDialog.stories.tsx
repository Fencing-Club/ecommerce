import { findByText } from "@testing-library/dom"
import { renderRewards, visit } from "../../tests/rewardsStory"
export default { title: "Merchant Kit/Rewards/GiftDialog" }
export const EditGift = {
  render: () => renderRewards("saved"),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await visit(canvasElement, "Gifts")

    const gift = await findByText(canvasElement, "Gift 1")
    gift.click()
    await findByText(canvasElement, /This changes the wording only/)
  }
}
