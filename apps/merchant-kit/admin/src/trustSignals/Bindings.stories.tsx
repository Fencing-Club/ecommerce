import { findByRole, getByRole, getByText } from "@testing-library/dom"
import { render } from "preact"
import { createI18n } from "../adminApi"
import { Bindings } from "./Bindings"
import { scoped } from "./copy"
import { preset } from "./sources"

export default { title: "Merchant Kit/Trust signals/Message" }
export const BoundShipping = {
  render: () => {
    const root = document.createElement("div")
    const t = scoped(createI18n("en").translate)
    render(
      <Bindings
        t={t}
        draft={preset("example", "shipping-and-arrival", t, false)}
        sample={{ "mk.ship_day": "Monday" }}
        error={() => undefined}
        update={() => undefined}
        query={async () => ({})}
      />,
      root
    )
    return root
  },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    getByRole(canvasElement, "button", { name: "Remove Arrival range" })
    getByRole(canvasElement, "button", { name: "Remove Dispatch day" })
    getByText(canvasElement, "{{ mk.ship_day }}")
    getByText(canvasElement, "Monday")
    getByText(canvasElement, "Insert", { selector: `s-button[accessibilitylabel="Insert Dispatch day"]` })
    getByText(canvasElement, "Liquid", { selector: "s-button" }).click()
    await findByRole(canvasElement, "textbox", { name: "Sentence" })
    getByText(canvasElement, "{{ mk.arrival_range }}", { selector: "mark" })
    getByText(canvasElement, "{{ mk.ship_day }}", { selector: "mark" })
  }
}
