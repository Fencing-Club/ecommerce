import { findByText, waitFor } from "@testing-library/dom"
import { namedButton } from "./BlogWriterPage.stories"
import { reviewFixture, workspaceFixture } from "./workspaceFixture"
export default { title: "Merchant Kit/Blog writer/Review" }
export const SectionLink = {
  render: () => reviewFixture(true),
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const articles = await namedButton(root, "Articles")
    articles.click()
    const open = await namedButton(root, "Open article")
    open.click()
    await findByText(root, "At home")
    const insert = await namedButton(root, "Insert link from “coffee scale” to Coffee scale")
    insert.click()
    await waitFor(() => {
      const paragraphs = root.querySelectorAll('[aria-label="Article body"] p')
      if (paragraphs[0]?.querySelector("a") || paragraphs[1]?.querySelector("a")?.textContent !== "coffee scale") {
        throw new Error(
          "Expected one link in the requested section. Found " + Array.from(paragraphs, (p) => p.innerHTML).join(", ")
        )
      }
    })
  }
}
export const ReviewView = {
  render: workspaceFixture,
  play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
    const tab = await namedButton(root, "Articles")
    tab.click()
    const open = await namedButton(root, "Open article")
    open.click()
    await findByText(root, "Review and publish")
    await findByText(root, "Structure and flow")
    await findByText(root, "8 of 10")
    await findByText(root, "Internal links")
    const grade = await findByText(root, "Link fit")
    grade.click()
    await findByText(root, "The scale is a useful next step.")
    const body = await waitFor(() => {
      const active = root.querySelector('[aria-label="Article body"]')
      if (!active?.querySelector('a.mk-reference[data-product-id="123"]')) {
        throw new Error("Missing product metadata")
      }
      return active
    })
    const remove = await namedButton(root, "Remove link from “coffee scale” to Coffee scale")
    if (remove.textContent?.trim() !== "Remove link") {
      throw new Error("Missing visible removal label")
    }
    remove.click()
    if (body.querySelector("a") || body.textContent !== "Start with a coffee scale.") {
      throw new Error("Unlink changed the article")
    }
  }
}
