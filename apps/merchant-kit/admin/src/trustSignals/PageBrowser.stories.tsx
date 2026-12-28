import { findByText, getByText } from "@testing-library/dom"
import { render } from "preact"
import { useState } from "preact/hooks"
import { createI18n } from "../adminApi"
import { scoped } from "./copy"
import { PageBrowser } from "./PageBrowser"

export default { title: "Merchant Kit/Trust signals/Page browser" }

function Example() {
  const [link, select] = useState("")
  return (
    <>
      <PageBrowser
        t={scoped(createI18n("en").translate)}
        onSelect={select}
        query={async <Data,>(_document: string, options?: { variables?: Record<string, unknown> }) => {
          const next = Boolean(options?.variables?.after)
          const title = next ? "Returns" : "Contact"
          return {
            data: {
              pages: {
                nodes: [{ title, handle: title.toLowerCase(), isPublished: true }],
                pageInfo: { hasNextPage: !next, endCursor: next ? null : "contact" }
              }
            } as Data
          }
        }}
      />
      <output>{link}</output>
    </>
  )
}

export const SelectPage = {
  render: () => {
    const root = document.createElement("div")
    render(<Example />, root)
    return root
  },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    getByText(canvasElement, "Browse pages").click()
    ;(await findByText(canvasElement, "Next")).click()
    await findByText(canvasElement, "Returns")
    getByText(canvasElement, "Select").click()
    await findByText(canvasElement, "/pages/returns", { selector: "output" })
  }
}
