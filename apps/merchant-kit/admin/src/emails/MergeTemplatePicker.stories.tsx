import { within } from "@testing-library/dom"
import { render } from "preact"
import { useState } from "preact/hooks"
import { MergeTemplatePicker } from "./MergeTemplatePicker"
export default { title: "Merchant Kit/Order Merge/Starting templates" }
const samples = ["Shipping together", "One parcel", "Receipts"].map((subject) => ({
  subject,
  html: "<p>" + subject + "</p>"
}))
function Sample() {
  const [draft, apply] = useState(samples[0])
  return draft ? (
    <>
      <MergeTemplatePicker
        t={() => "Preview message"}
        templates={samples}
        draft={draft}
        preview={async (choice) => choice}
        replace={apply}
        busy={false}
      />
      <output>{draft.subject}</output>
    </>
  ) : null
}
export const PreviewReplacement = {
  render() {
    const root = document.createElement("div")
    render(<Sample />, root)
    return root
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    const page = within(canvasElement)
    page.getByText("Choose template").click()
    page.getAllByText("Preview")[0]?.click()
    await page.findByText("One parcel", { selector: "s-text" })
    page.getByText("Shipping together", { selector: "output" })
    page.getByText("Use template").click()
    await page.findByText("One parcel", { selector: "output" })
  }
}
