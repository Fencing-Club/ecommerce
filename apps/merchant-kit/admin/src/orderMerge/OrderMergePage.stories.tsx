import { findByText, findAllByText, within } from "@testing-library/dom"
import { render } from "preact"
import { defaults } from "../../../shared/orderMerge"
import { exampleApi, exampleStore, exampleShipment } from "../../tests/orderMergeFixture"
import { OrderMergePage } from "./OrderMergePage"
export default { title: "Merchant Kit/Order Merge/Suggestions" }
export const FirstVisit = {
  render() {
    const canvas = document.createElement("div")
    render(
      <OrderMergePage
        api={exampleApi}
        read={async () => ({
          ...exampleStore(Date.now()),
          settings: defaults,
          missing: ["read_customers"],
          orders: []
        })}
      />,
      canvas
    )
    return canvas
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    await findByText(canvasElement, "0 of 4")
    if (canvasElement.textContent?.includes("No matches yet")) {
      throw new Error("A store without access cannot have an empty match result.")
    }
    ;(await findByText(canvasElement, "Check access")).click()
    await findByText(canvasElement, "Order permissions")
  }
}
export const SetupProgress = {
  render() {
    const canvas = document.createElement("div")
    render(
      <OrderMergePage api={exampleApi} read={async () => ({ ...exampleStore(Date.now()), settings: defaults })} />,
      canvas
    )
    return canvas
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    const page = within(canvasElement)
    await page.findByText("1 of 4")
    await page.findByText("Choose location")
    await page.findByText("Suggested shipments")
    ;(await page.findByText("Check setup")).click()
    await page.findByText("Shipping workflow")
    await page.findByText("Other merge apps paused")
  }
}
export const FirstMerge = {
  render() {
    const canvas = document.createElement("div")
    const data = exampleStore(Date.now())
    data.shipments = [{ ...exampleShipment(data), id: crypto.randomUUID(), automatic: true }]
    render(<OrderMergePage api={exampleApi} read={async () => data} />, canvas)
    return canvas
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    const page = within(canvasElement)
    const link = await page.findByText("Leave a review")
    if (link.getAttribute("href") !== "https://apps.shopify.com/example#modal-show=WriteReviewModal") {
      throw new Error("The invitation must link to this app’s review form.")
    }
    ;(await page.findByText("Maybe later")).click()
    await page.findByText("Suggested shipments")
    if (page.queryByText("Leave a review")) {
      throw new Error("Deferring a review should hide the invitation.")
    }
  }
}
export const NeedsAttention = {
  render() {
    const canvas = document.createElement("div")
    const data = exampleStore(Date.now())
    data.shipments = [{ ...exampleShipment(data), alert: "Check tracking in Shopify." }]
    render(<OrderMergePage api={exampleApi} read={async () => data} />, canvas)
    return canvas
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    await findByText(canvasElement, "Review shipment")
    if (canvasElement.textContent?.includes("Leave a review")) {
      throw new Error("Resolve the shipment before asking for a review.")
    }
  }
}
export const Suggestions = {
  render() {
    const canvas = document.createElement("div")
    render(<OrderMergePage api={exampleApi} read={async () => exampleStore(Date.now())} />, canvas)
    return canvas
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    const [review] = await findAllByText(canvasElement, "Review")
    if (canvasElement.textContent?.includes("Set up Order Merge")) {
      throw new Error("A verified store should not see the setup checklist.")
    }
    review?.click()
    await findByText(canvasElement, "Review merge")
    await findByText(canvasElement, "One pick list")
  }
}
