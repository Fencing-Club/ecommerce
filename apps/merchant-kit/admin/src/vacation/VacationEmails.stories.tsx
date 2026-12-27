import { findByText } from "@testing-library/dom"
import { render } from "preact"
import { createI18n } from "../adminApi"
import { VacationEmails } from "./VacationEmails"

export default { title: "Merchant Kit/Vacation emails" }
const i18n = createI18n("en-US")
function history(failed: boolean) {
  const root = document.createElement("div")
  const show = (error: boolean) =>
    render(
      <VacationEmails
        api={{ i18n }}
        t={(key, options) => i18n.translate("vacation." + key, options)}
        timeZone="UTC"
        emails={
          error
            ? "failed"
            : {
                total: 27,
                emails: Array.from({ length: 25 }, (_, i) => ({
                  orderName: "#" + (1028 - i),
                  orderId: "gid://shopify/Order/" + (1028 - i),
                  sentAt: Date.UTC(2026, 11, 27, 16, -i)
                }))
              }
        }
        page={1}
        loading={false}
        onPage={() => show(false)}
      />,
      root
    )
  show(failed)
  return root
}
type Canvas = { canvasElement: HTMLElement }
export const Retry = {
  render: () => history(true),
  play: async ({ canvasElement }: Canvas) => {
    const retry = await findByText(canvasElement, "Try again")
    retry.click()
    await findByText(canvasElement, "#1028")
  }
}
export const LongList = {
  render: () => history(false),
  play: async ({ canvasElement }: Canvas) => {
    await findByText(canvasElement, "1–25 of 27")
    await findByText(canvasElement, "#1004")
  }
}
