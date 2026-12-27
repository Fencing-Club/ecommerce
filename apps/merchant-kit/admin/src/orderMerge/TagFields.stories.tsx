import { fireEvent, within, waitFor } from "@testing-library/dom"
import { render } from "preact"
import { exampleApi, exampleStore } from "../../tests/orderMergeFixture"
import { SettingsView } from "./Settings"

export default { title: "Merchant Kit/Order Merge/Tags and notes" }
export const CustomTags = {
  render() {
    const root = document.createElement("div")
    root.className = "mk-merge"
    const data = exampleStore(Date.UTC(2026, 11, 21, 16))
    data.settings.copyTags = "all"
    render(
      <SettingsView
        api={exampleApi}
        initialPage="Tags and notes"
        data={data}
        busy={false}
        save={(settings) => {
          data.settings = settings
        }}
      />,
      root
    )
    return root
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    const page = within(canvasElement)
    const original = page.getByLabelText("Add tags to each original order")
    const merged = page.getByLabelText("Add tags to the merged order")
    const excluded = page.getByLabelText("Exclude these tags")
    const enter = async (field: HTMLElement, value: string, key = "Enter") => {
      fireEvent.input(field, { target: { value } })
      fireEvent.keyDown(field, { key })
      await page.findByRole("button", { name: "Remove " + value })
    }
    await enter(original, "packed-together")
    await enter(merged, "single-parcel", ",")
    await enter(excluded, "FBM")
    await enter(excluded, "Amazon")
    await page.findByText("Combined #1041 and #1048 on Dec 21, 2026")
    if (page.getAllByText("VIP").length !== 2 || page.getAllByText("Amazon", { selector: ".tag-label" }).length !== 1) {
      throw new Error("Wrong tags copied")
    }
    await enter(merged, "MERGED")
    await page.findByRole("alert")
    page.getByRole("button", { name: "Remove MERGED" }).click()
    await waitFor(() => {
      if (page.queryByRole("alert")) {
        throw new Error("Remove the conflict")
      }
    })
    await enter(excluded, "merged-order")
    const copy = canvasElement.querySelector("s-select")
    if (!copy) {
      throw new Error("Missing copy options")
    }
    Object.assign(copy, { value: "none" })
    fireEvent.change(copy)
    await page.findByRole("alert")
    page.getByRole("button", { name: "Remove merged-order" }).click()
    await waitFor(() => {
      if (page.queryByLabelText("Exclude these tags")) {
        throw new Error("Hide exclusions after the last error is resolved")
      }
    })
    fireEvent.keyDown(merged, { key: "Backspace" })
    await waitFor(() => {
      if (page.queryByRole("button", { name: "Remove single-parcel" })) {
        throw new Error("Backspace must remove the last tag")
      }
    })
  }
}
