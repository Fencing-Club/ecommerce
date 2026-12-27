import { findByText } from "@testing-library/dom"
import { render } from "preact"
import { useState } from "preact/hooks"
import { PublicationSetup } from "./PublicationSetup"
import { embedEditorLink } from "./structuredDataApi"
import { exampleApi } from "./StructuredDataPage.stories"

export default { title: "Merchant Kit/Structured data/Set up" }

function Setup() {
  const [active, setActive] = useState(false)
  const [review, setReview] = useState(false)
  const api = exampleApi()
  return (
    <div className="sd-page">
      {review ? (
        <h2>{api.i18n.translate("structuredData.setup.waiting")}</h2>
      ) : (
        <PublicationSetup
          active={active}
          t={(key, options) => api.i18n.translate("structuredData." + key, options)}
          shopUrl="https://example.com"
          embedLink={embedEditorLink(api.appId)}
          onRetry={() => setActive(true)}
          onReview={() => setReview(true)}
        />
      )}
    </div>
  )
}

export const TurnOn = {
  render() {
    const root = document.createElement("div")
    render(<Setup />, root)
    return root
  },
  async play({ canvasElement: root }: { canvasElement: HTMLElement }) {
    await findByText(root, "Embed off")
    const retry = await findByText(root, "Check again")
    retry.click()
    await findByText(root, "Product markup")
    const skip = await findByText(root, "Skip for now")
    skip.click()
    await findByText(root, "Not published")
    const review = await findByText(root, "Review details")
    review.click()
    await findByText(root, "Needs review")
  }
}
