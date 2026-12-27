import { fixture, namedButton } from "./BlogWriterPage.stories"
export default { title: "Merchant Kit/Blog writer/References" }
type Canvas = { canvasElement: HTMLElement }

export const RequestAccess = {
  render: () => fixture("read"),
  play: async ({ canvasElement: root }: Canvas) => {
    await namedButton(root, "Add Ceramic dripper")
    const selector = root.querySelector("aside")?.querySelector("s-select")
    if (!selector) {
      throw new Error("Missing source type")
    }
    selector.value = "articles"
    selector.dispatchEvent(new Event("change", { bubbles: true }))
    const grant = await namedButton(root, "Request access")
    grant.click()
    await namedButton(root, "Add A guide to grind sizes")
  }
}
export const UnavailableStore = {
  render: () => fixture("failed"),
  play: async ({ canvasElement: root }: Canvas) => {
    await namedButton(root, "Try again")
    const add = await namedButton(root, "Add a URL")
    add.click()
    await namedButton(root, "Add reference")
  }
}
