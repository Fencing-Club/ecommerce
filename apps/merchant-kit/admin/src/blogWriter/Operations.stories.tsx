import { findByRole, findByText } from "@testing-library/dom"
import { namedButton } from "./BlogWriterPage.stories"
import { publishingFixture } from "./Publishing.stories"
import { workspaceFixture } from "./workspaceFixture"
export default { title: "Merchant Kit/Blog writer/Operations" }
export const OperationsView = {
  render: workspaceFixture,
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const tab = await namedButton(root, "Sources")
    tab.click()

    await findByText(root, "External publications")
    ;(await namedButton(root, "Add publication")).click()
    await findByText(root, "Daily")
    const refresh = root.querySelector('s-select[label="Refresh"]')
    if (refresh?.getAttribute("value") !== "weekly" || refresh.querySelector('[value="manual"]')) {
      throw new Error("Expected scheduled publication imports to default to weekly")
    }
    ;(await namedButton(root, "Cancel")).click()
    await namedButton(root, "Sync now")
    ;(await findByRole(root, "button", { name: "View details for example.com" })).click()
    ;(await namedButton(root, "Inspect articles")).click()
    await findByText(root, "Comparing grinds")
    ;(await namedButton(root, "Compare text")).click()
    await findByText(root, "Start with a scale.")
    ;(await namedButton(root, "Activity")).click()
    ;(await findByText(root, "Total generation cost")).click()
    await findByText(root, "Automated evaluations")
    await findByText(root, "USD 2.3000")
    await findByText(root, "DataForSEO research")
    ;(await findByText(root, "Store references in the plan")).click()
    await findByText(root, "How can I repeat the same dose?")
    ;(await findByText(root, "Value without the links")).click()
    await findByText(root, "The reader can repeat the test without opening the product page.")
    ;(await findByText(root, "Search opportunities")).click()
    await findByText(root, "Review existing content")
    ;(await findByText(root, "Time to generate")).click()
    await findByText(root, "Total elapsed time")
    await findByText(root, "4 min 0 sec")
    ;(await findByText(root, "Editorial plan")).click()
    await findByText(root, "Why does the same recipe take longer with a new bag of beans?")
    await findByText(root, "The first example needs a clear starting point.")
    ;(await findByText(root, "Selected articles from your library")).click()
    await findByText(root, "Show how to isolate the cause when switching beans.")
    ;(await findByText(root, "Web research")).click()
    await findByText(root, "What causes a pour-over to drain slowly?")
    await findByText(root, "A guide to adjusting grind size")
    ;(await findByText(root, "Comparison with a source passage")).click()
    await findByText(root, "Show a second brew after adjusting the grind.")
    await findByText(root, "Blog Writer skipped similar suggestions and saved the new ideas.")
    ;(await namedButton(root, "View articles")).click()
    await findByText(root, "How to brew better coffee at home")
    ;(await namedButton(root, "Activity")).click()
    ;(await namedButton(root, "View ideas")).click()
    ;(await findByText(root, "Open brief")).click()
    await findByText(root, /Choosing a coffee grinder.*technique/u)
  }
}

export const ShopifySync = {
  render: () => publishingFixture(true),
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    ;(await namedButton(root, "Open Sources")).click()
    await namedButton(root, "Sync now")
    const switches = root.querySelectorAll("s-switch")
    if (switches.length !== 1) {
      throw new Error("Expected one Shopify switch")
    }
    const toggle = switches[0]
    function setSync(checked: boolean) {
      Object.assign(toggle, { checked })
      toggle.dispatchEvent(new Event("change", { bubbles: true }))
    }
    setSync(false)
    await findByText(root, "Syncing is off")
    setSync(true)
    await namedButton(root, "Sync now")
    await findByText(root, "92")
    await findByText(root, "12")
    await findByText(root, "5")
  }
}
