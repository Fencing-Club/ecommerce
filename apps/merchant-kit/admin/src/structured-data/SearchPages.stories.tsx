import { findByText, findAllByText } from "@testing-library/dom"
import { render } from "preact"
import { googleExample } from "./googleExamples"
import { words } from "./googleUi"
import { SearchPages } from "./SearchPages"
import { exampleApi } from "./StructuredDataPage.stories"
export default { title: "Merchant Kit/Structured data/Search Console pages" }
export const Inspections = {
  render: () => {
    const root = document.createElement("div")
    const api = exampleApi()
    const { overview, search } = googleExample()
    const first = overview.pages[0].inspection
    if (first) {
      first.inspectionLink =
        "https://search.google.com/search-console/inspect?resource_id=" +
        encodeURIComponent(search.siteUrl) +
        "&id=sample-report"
    }
    render(
      <SearchPages
        api={api}
        zone="UTC"
        overview={overview}
        search={search}
        busy={false}
        t={words(api)}
        onBack={() => undefined}
        onCoverage={() => undefined}
        onRefresh={() => undefined}
      />,
      root
    )
    return root
  },
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    ;(await findAllByText(root, "Review"))[0].click()
    await findByText(root, "View page coverage")
    if (!root.querySelector('s-link[href$="&id=sample-report"]')) {
      throw new Error("The expanded page needs its inspection link")
    }
    ;(await findAllByText(root, "Review"))[0].click()
    await findByText(root, "Missing image", { selector: "s-badge" })
    if (!root.querySelector('s-link[href^="https://search.google.com/search-console?resource_id="]')) {
      throw new Error("A result without an inspection link needs its Search Console property")
    }
    ;(await findByText(root, "Hide details")).click()
    await findByText(root, /Not indexed \(7\)/, { selector: "s-button" })
  }
}
