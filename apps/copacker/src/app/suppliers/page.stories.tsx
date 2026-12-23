import { expect, within } from "storybook/test"
import preview from "#.storybook/preview"
import { serverStory } from "@/stories/server"
import PageView from "./page"

// The suppliers' page (page.tsx): open to anyone, signed in or not.
function SuppliersPage() {
  return <PageView />
}

const meta = preview.meta({
  title: "Pages/Marketing/Suppliers",
  ...serverStory(SuppliersPage),
  parameters: { layout: "fullscreen" }
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    const main = within(canvas.getByRole("main"))
    await expect(main.getByRole("heading", { level: 1, name: "Turn your catalog into orders." })).toBeVisible()
    await expect(main.getByRole("heading", { level: 2, name: "Get early access." })).toBeInTheDocument()
    await expect(
      within(canvas.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Suppliers" })
    ).toHaveAttribute("aria-current", "page")
  }
})
