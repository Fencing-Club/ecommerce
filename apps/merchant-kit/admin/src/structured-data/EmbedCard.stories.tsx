import { findByText } from "@testing-library/dom"
import { FirstUse } from "./StructuredDataPage.stories"

export default { title: "Merchant Kit/Structured data/Embed" }

export const ProtectedStore = {
  render: FirstUse.render,
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    await findByText(root, "Check in theme editor")
    await findByText(root, "Review public information")
  }
}

export const ReadyToPublish = {
  render: FirstUse.render,
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const review = await findByText(root, "Review details")
    await findByText(root, "Review your public details before Structured Data adds them to your store.")
    review.click()
  }
}
