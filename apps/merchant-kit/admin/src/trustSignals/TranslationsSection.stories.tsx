import { findByText, getByText, waitFor } from "@testing-library/dom"
import { render } from "preact"
import { useState } from "preact/hooks"
import { createI18n } from "../adminApi"
import { scoped } from "./copy"
import { blankSignal } from "./signalRules"
import { TranslationsSection } from "./TranslationsSection"

export default { title: "Merchant Kit/Trust signals/Translations" }

function Example() {
  const [draft, update] = useState({ ...blankSignal("sample"), text: "{return_days}-day returns" })
  return (
    <TranslationsSection
      t={scoped(createI18n("en").translate)}
      draft={draft}
      locales={[
        { locale: "en", name: "English", primary: true },
        { locale: "fr", name: "French", primary: false }
      ]}
      onChange={(code, translation) =>
        update({ ...draft, translations: { ...draft.translations, [code]: translation } })
      }
    />
  )
}

export const TranslateSignal = {
  render: () => {
    const root = document.createElement("div")
    render(<Example />, root)
    return root
  },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    getByText(canvasElement, "Translate").click()
    await findByText(canvasElement, /day returns/)
    const sentence = canvasElement.querySelector("s-text-field")
    if (!sentence) {
      throw new Error("Missing sentence field")
    }
    const enter = (value: string) => {
      sentence.value = value
      sentence.dispatchEvent(new Event("input", { bubbles: true }))
    }
    enter("Retours")
    await Promise.resolve()
    getByText(canvasElement, "Done").click()
    await waitFor(() => {
      if (!(sentence.error || sentence.getAttribute("error"))?.includes("{return_days}")) {
        throw new Error("Missing value error")
      }
    })
    enter("Retours sous {return_days} jours")
    await Promise.resolve()
    getByText(canvasElement, "Done").click()
    await findByText(canvasElement, "Translated")
  }
}
