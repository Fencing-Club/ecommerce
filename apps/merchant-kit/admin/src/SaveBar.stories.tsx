import { findByRole, findByText, waitFor } from "@testing-library/dom"
import { render } from "preact"
import { useState } from "preact/hooks"
import { createI18n } from "./adminApi"
import { SaveBar } from "./SaveBar"

export default { title: "Merchant Kit/Save bar" }

export const Retry = {
  render() {
    const root = document.createElement("div")
    let attempts = 0
    const api = {
      i18n: createI18n("en"),
      saveBar: {
        async show(id: string) {
          if (++attempts === 1) {
            throw new Error("Unavailable")
          }
          root.dataset.visible = id
        },
        async hide() {
          delete root.dataset.visible
        },
        leaveConfirmation: async () => undefined
      }
    }
    function Editor() {
      const [dirty, edit] = useState(true)
      return (
        <SaveBar
          api={api}
          id="draft"
          dirty={dirty}
          saving={false}
          onSave={() => edit(false)}
          onDiscard={() => edit(false)}
        />
      )
    }
    render(<Editor />, root)
    return root
  },
  async play({ canvasElement: root }: { canvasElement: HTMLElement }) {
    const retry = await findByText(root, "Try again")
    retry.click()
    await waitFor(() => {
      if (root.dataset.visible !== "draft") {
        throw new Error("Save bar did not reopen")
      }
    })
    const discard = await findByRole(root, "button", { name: "Discard" })
    discard.click()
    await waitFor(() => {
      if (root.dataset.visible) {
        throw new Error("Save bar did not close")
      }
    })
  }
}
