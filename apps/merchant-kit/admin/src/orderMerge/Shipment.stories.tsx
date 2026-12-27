import { findByText, fireEvent, waitFor } from "@testing-library/dom"
import { render } from "preact"
import { exampleShipment, exampleStore } from "../../tests/orderMergeFixture"
import { ShipmentView } from "./Shipment"
export default { title: "Merchant Kit/Order Merge/Review" }
export const RuleBreakdown = {
  render() {
    const root = document.createElement("div")
    root.className = "mk-merge"
    const data = exampleStore(Date.now())
    data.settings.rules = [
      { match: "all", conditions: [{ field: "tag", operator: "is", value: "VIP", scope: "every" }] }
    ]
    const previous = data.orders.slice(0, 2)
    const orders = previous.map((o, i) => (i ? { ...o, service: "Express" } : { ...o, tags: ["VIP"] }))
    render(
      <ShipmentView
        data={data}
        previous={previous}
        orders={orders}
        busy={false}
        timing="Next automatic check"
        back={() => undefined}
        run={() => undefined}
      />,
      root
    )
    return root
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    await findByText(canvasElement, "Excluded from automatic merging")
    await findByText(canvasElement, "Unmatched")
    await findByText(canvasElement, /differs from/)
    await findByText(canvasElement, /Changed fields include shipping service/)
    if (!canvasElement.querySelector(".rule-check s-link")) {
      throw new Error("Expected links to the decisions")
    }
  }
}
export const Pause = {
  render() {
    const canvas = document.createElement("div")
    const data = exampleStore(Date.now())
    const job = exampleShipment(data)
    job.alert = "Stop packing. #1041 was edited. Void any unused label and undo this merge before packing again."
    render(
      <ShipmentView
        data={data}
        orders={data.orders.slice(0, 2)}
        job={job}
        busy={false}
        run={() => undefined}
        back={() => undefined}
      />,
      canvas
    )
    return canvas
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    await findByText(canvasElement, "Recheck shipment")
    if (canvasElement.textContent?.includes("Open merged order")) {
      throw new Error("Packing should be paused")
    }
  }
}
export const TrackingReview = {
  render() {
    const canvas = document.createElement("div")
    const data = exampleStore(Date.now())
    const job = exampleShipment(data)
    job.stage = "shipped"
    job.alert =
      "Stop shipping. Check for canceled labels or tracking changes on the merged order and originals. Confirm which parcels left before sending a replacement."
    job.orders = job.orders.map((r) => ({ ...r, sent: "MKTEST-1042" }))
    render(
      <ShipmentView
        data={data}
        orders={data.orders.slice(0, 2)}
        job={job}
        busy={false}
        run={() => undefined}
        back={() => undefined}
      />,
      canvas
    )
    return canvas
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    await findByText(canvasElement, "Previously synced tracking")
    await findByText(canvasElement, "Check tracking in Shopify")
    if (/All orders fulfilled|Shipment complete|Completed/.test(canvasElement.textContent ?? "")) {
      throw new Error("A tracking conflict must not show a successful shipment")
    }
  }
}
export const LabelApproval = {
  render() {
    const root = document.createElement("div")
    const data = exampleStore(Date.now())
    const job = exampleShipment(data)
    job.stage = "dispatching"
    job.settings = { ...job.settings, refund: "label", autoCap: 0 }
    job.orders = job.orders.map((row, i) => ({ ...row, sent: "TRACK", refund: i ? 375 : 0 }))
    job.label = {
      charges: [500, 500],
      currency: "USD",
      status: "approval",
      quote: { cost: 625, labels: ["example"], tracking: ["TRACK"], source: "timeline" }
    }
    job.alert = "Review the label cost and approve the shipping refund before any money is sent."
    render(
      <ShipmentView
        data={data}
        job={job}
        orders={data.orders.slice(0, 2)}
        busy={false}
        back={() => undefined}
        run={(input) => {
          root.dataset.action = String(input.action)
          root.dataset.amount = String(input.refund)
        }}
      />,
      root
    )
    return root
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    await findByText(canvasElement, "Awaiting approval")
    await findByText(canvasElement, "Label cost from timeline")
    if (canvasElement.textContent?.includes("Shipment recovery")) {
      throw new Error("Synced shipments should only require refund approval")
    }
    const action = await findByText(canvasElement, "Refund $3.75")
    const check = canvasElement.querySelector("s-checkbox")
    if (!check || !action.hasAttribute("disabled")) {
      throw new Error("Approval must be explicit")
    }
    fireEvent.change(check, { target: { checked: true } })
    await waitFor(() => {
      if (action.hasAttribute("disabled")) {
        throw new Error("Approval should enable refund")
      }
    })
    action.click()
    if (canvasElement.dataset.action !== "approveLabel" || canvasElement.dataset.amount !== "375") {
      throw new Error("Wrong refund approval")
    }
  }
}
export const RefundReview = {
  render() {
    const canvas = document.createElement("div")
    const data = exampleStore(Date.now())
    const job = exampleShipment(data)
    job.stage = "dispatching"
    job.orders = job.orders.map((r, i) => ({ ...r, refund: i ? 500 : 0, sent: "MKTEST1039" }))
    job.refundReview = job.orders[1]?.id
    job.alert =
      "Shopify recorded a refund attempt on #1048. Check the payment timeline. Order Merge won’t submit another refund."
    const orders = data.orders.slice(0, 2)
    for (const o of orders) {
      o.items = o.items.map((item) => ({
        ...item,
        variant: "variant",
        title: "Fencing glove",
        sku: "GLOVE-M",
        details: "Right hand, size 8",
        returnable: o === orders[0] ? 0 : 1
      }))
    }
    render(
      <ShipmentView data={data} orders={orders} job={job} busy={false} run={() => undefined} back={() => undefined} />,
      canvas
    )
    return canvas
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    ;(await findByText(canvasElement, "Handle in Shopify")).click()
    await findByText(canvasElement, "Confirm handoff")
    ;(await findByText(canvasElement, "Cancel")).click()
    ;(await findByText(canvasElement, "Find a return")).click()
    await findByText(canvasElement, "0 of 1 returnable")
    await findByText(canvasElement, "1 of 1 returnable")
  }
}
export const Exclusions = {
  render() {
    const canvas = document.createElement("div"),
      data = exampleStore(Date.now())
    render(
      <ShipmentView
        data={data}
        orders={data.orders.slice(-2)}
        busy={false}
        run={() => undefined}
        back={() => undefined}
      />,
      canvas
    )
    return canvas
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    await findByText(canvasElement, "is not fully paid.")
    await findByText(canvasElement, "has fulfillment activity.")
    await findByText(canvasElement, "requires domestic parcel shipping.")
  }
}
export const MergedOrder = {
  render() {
    const canvas = document.createElement("div")
    const data = exampleStore(Date.now())
    const orders = data.orders.slice(0, 2)
    render(
      <ShipmentView
        data={data}
        orders={orders}
        job={exampleShipment(data)}
        busy={false}
        run={() => undefined}
        back={() => undefined}
      />,
      canvas
    )
    return canvas
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    const open = await findByText(canvasElement, "Open merged order")
    if (open.getAttribute("href") !== "shopify:admin/orders/1052") {
      throw new Error("The shipping link must open the combined order")
    }
    await findByText(canvasElement, "Check fulfillment")
  }
}
