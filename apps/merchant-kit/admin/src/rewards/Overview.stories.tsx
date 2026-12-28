import { findByText } from "@testing-library/dom"
import { renderRewards } from "../../tests/rewardsStory"
export default { title: "Merchant Kit/Rewards/Overview" }
export const Thresholds = {
  render: () => renderRewards("saved"),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await findByText(canvasElement, "Rewards by amount")
    await findByText(canvasElement, "Test thresholds")
    await findByText(canvasElement, "$100.00")
    const gift = await findByText(canvasElement, "Gift 1")
    if (!gift.closest("button")?.querySelector('s-icon[type="product"]')) {
      throw new Error("A gift without a photo needs the Shopify product icon")
    }
    const rule = await findByText(canvasElement, "Checkout rule")
    const row = rule.parentElement
    if (!row?.querySelector('s-icon[type="alert-triangle"][tone="warning"]') || !row.textContent?.includes("Off")) {
      throw new Error("A disabled checkout rule needs a warning and a visible status")
    }
    const input = canvasElement.querySelector("s-money-field")
    if (input?.getAttribute("currencyCode") !== "USD" && input?.currencyCode !== "USD") {
      throw new Error("The example amount needs the shop currency")
    }
  }
}
