import { findByRole, findByText } from "@testing-library/dom"
import { render } from "preact"
import { useState } from "preact/hooks"
import { TemplateInput } from "./ui"
export default { title: "Merchant Kit/Order Merge/Variables" }
function Example() {
  const [text, update] = useState("Source ")
  return <TemplateInput label="Append internal note" value={text} change={update} />
}
export const Variables = {
  render() {
    const root = document.createElement("div")
    render(<Example />, root)
    return root
  },
  async play({ canvasElement }: { canvasElement: HTMLElement }) {
    ;(await findByText(canvasElement, "Order numbers")).click()
    await findByRole(canvasElement, "button", { name: "Remove Order numbers" })
  }
}
