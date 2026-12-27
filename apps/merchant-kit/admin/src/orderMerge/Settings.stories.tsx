import { findByText, fireEvent } from "@testing-library/dom"
import { render } from "preact"
import { exampleStore, exampleApi } from "../../tests/orderMergeFixture"
import { SettingsView, Setup } from "./Settings"
export default { title: "Merchant Kit/Order Merge/Settings" }
export const ReturnAccess = {
  render() {
    const root = document.createElement("div")
    render(<Setup api={exampleApi} data={exampleStore(Date.now())} />, root)
    return root
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    await findByText(canvasElement, "Return quantities")
    await findByText(canvasElement, "Allow return lookup")
  }
}
export const LabelRefundSettings = {
  render() {
    const root = document.createElement("div")
    const data = exampleStore(Date.now())
    data.settings.refund = "label"
    data.currency = "CAD"
    render(
      <SettingsView api={exampleApi} initialPage="Shipping" data={data} busy={false} save={() => undefined} />,
      root
    )
    return root
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    const choices = canvasElement.querySelector("s-choice-list")
    if (!choices || choices.querySelectorAll("s-choice").length !== 3) {
      throw new Error("Choose among three refund policies")
    }
    await findByText(canvasElement, /order timeline first/i)
    const preview = canvasElement.querySelector("output")
    if (!preview) {
      throw new Error("Missing refund example")
    }
    await findByText(preview, /CA\$4\.00/)
    const fields = Array.from(canvasElement.querySelectorAll("s-money-field"))
    const fee = fields.find((field) => field.getAttribute("label") === "Handling fee per shipment")
    if (!fee || !fields.some((field) => field.getAttribute("label")?.startsWith("Automatic refund limit"))) {
      throw new Error("The handling fee and refund limit must be money fields")
    }
    if (fields.some((field) => (field.getAttribute("currencyCode") ?? field.currencyCode) !== "CAD")) {
      throw new Error("Each amount should use the store currency")
    }
    Object.assign(fee, { value: "1.25" })
    fireEvent.input(fee)
    await findByText(preview, /CA\$2\.75/)
    await findByText(canvasElement, /unsaved changes/i)
    fireEvent.change(choices, { target: { values: ["highest"] } })
    await findByText(preview, /CA\$5\.00/)
    if (canvasElement.querySelectorAll("s-money-field").length !== 1) {
      throw new Error("Duplicate refunds only need a limit")
    }
    fireEvent.change(choices, { target: { values: ["keep"] } })
    await findByText(preview, /CA\$0\.00/)
    if (canvasElement.querySelector("s-money-field")) {
      throw new Error("Keeping charges should hide all amounts")
    }
  }
}
export const Verification = {
  render() {
    const root = document.createElement("div")
    render(
      <SettingsView
        api={exampleApi}
        initialPage="Verify"
        data={exampleStore(Date.now())}
        busy={false}
        save={() => undefined}
      />,
      root
    )
    return root
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    await findByText(canvasElement, "Verify Northwind warehouse")
    await findByText(canvasElement, "Complete verification")
  }
}
export const ResetDraft = {
  render() {
    const root = document.createElement("div")
    const data = exampleStore(Date.now())
    data.active = data.now - 60000
    render(<SettingsView api={exampleApi} data={data} busy={false} save={() => undefined} />, root)
    return root
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    const click = async (label: string) => (await findByText(canvasElement, label)).click()
    await click("Restore defaults")
    await click("Cancel")
    await click("Restore defaults")
    await click("Reset draft")
    await findByText(canvasElement, "You have unsaved changes.")
    await click("Undo reset")
    await findByText(canvasElement, "Restore defaults")
  }
}
export const Rules = {
  render() {
    const root = document.createElement("div")
    render(<SettingsView api={exampleApi} data={exampleStore(Date.now())} busy={false} save={() => undefined} />, root)
    return root
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    ;(await findByText(canvasElement, "Order filters")).click()
    ;(await findByText(canvasElement, "Add rule group")).click()
    await findByText(canvasElement, "Add condition")
  }
}

export const StaffAlerts = {
  render() {
    const root = document.createElement("div")
    root.className = "mk-merge"
    const data = exampleStore(Date.now())
    data.senderVerified = true
    render(
      <SettingsView api={exampleApi} data={data} initialPage="Staff alerts" busy={false} save={() => undefined} />,
      root
    )
    return root
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    await findByText(canvasElement, "Failures and stuck holds")
    const failures = canvasElement.querySelector("s-switch")
    const address = canvasElement.querySelector("s-email-field")
    if (!failures || !address) {
      throw new Error("Missing alert settings")
    }
    fireEvent.change(failures, { target: { checked: true } })
    await findByText(canvasElement, "Check the operations email in Staff alerts.")
    Object.assign(address, { value: "ops@example.com" })
    fireEvent.input(address)
    await findByText(canvasElement, "You have unsaved changes.")
    ;(await findByText(canvasElement, "Discard", { selector: "s-button" })).click()
  }
}
