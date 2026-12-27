import { findByText } from "@testing-library/dom"
import { namedButton } from "./BlogWriterPage.stories"
import { publishingFixture } from "./Publishing.stories"

export default { title: "Merchant Kit/Blog writer/Shopify sync" }
function state(
  mode: NonNullable<Parameters<typeof publishingFixture>[2]>,
  text: string,
  progress?: number | "indeterminate",
  button?: string
) {
  return {
    render: () => publishingFixture(true, false, mode),
    play: async ({ canvasElement: root }: { canvasElement: HTMLElement }) => {
      ;(await namedButton(root, "Open Sources")).click()
      await findByText(root, text)
      const meter = root.querySelector("s-progress")
      if (
        Boolean(meter) !== (progress !== undefined) ||
        (meter &&
          (!meter.getAttribute("accessibilityLabel") ||
            (progress === "indeterminate"
              ? meter.hasAttribute("value")
              : Number(meter.getAttribute("value")) !== progress)))
      ) {
        throw new Error("Unexpected progress")
      }
      if (meter && Array.from(root.querySelectorAll("s-button")).some((b) => b.textContent === "Sync now")) {
        throw new Error("Duplicate sync action")
      }
      if (button) {
        ;(await namedButton(root, button)).click()
        await findByText(root, "Up to date")
      }
    }
  }
}
export const Importing = state("importing", "6,298 of 10,174 items imported", 62)
export const Counting = state("counting", "Preparing your first sync", "indeterminate")
export const Preparing = state("preparing", "Preparing references")
export const Retrying = state("retrying", "We’ll retry in 2 minutes", 70)
export const Failed = state("failed", "Sync interrupted", undefined, "Try again")
export const Access = state("access", "Allow access to Shopify", undefined, "Review Shopify access")
export const Daily = state("daily", "42 of 60 changes imported", 70)
export const Ready = state("ready", "Up to date", undefined, "Sync now")
export const NoItems = state("empty", "Nothing published yet")
