import { expect, userEvent, within } from "storybook/test"
import preview from "#.storybook/preview"
import { sections } from "./site-links"
import { Suppliers } from "./suppliers"

const meta = preview.meta({
  title: "Components/Marketing/Suppliers",
  component: Suppliers,
  parameters: { layout: "fullscreen" },
  beforeEach: () => {
    scrollTo({ top: 0 })
  }
})

export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    const main = within(canvas.getByRole("main"))
    await expect(main.getByRole("heading", { level: 1, name: "Turn your catalog into orders." })).toBeVisible()
    await expect(main.getByRole("link", { name: "Explore the catalog" })).toHaveAttribute("href", "#catalogs")

    // The sections people read down the page, in order, and every one the bar, the tour and the footer link to.
    const ids = Array.from(canvasElement.querySelectorAll("main section[id]"), (section) => section.id)
    await expect(ids).toEqual(["catalogs", "pricing", "orders", "amazon", "freight", "mcp", "questions", "join"])
    for (const { id } of sections.suppliers) {
      await expect(ids).toContain(id)
    }

    // The waitlist takes its visitors for suppliers.
    await expect(main.getByRole("radio", { name: "I supply" })).toBeChecked()
  }
})

export const Screens = meta.story({
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Shipment" }))
    await expect(canvas.getByRole("tabpanel", { name: "Shipment" })).toHaveTextContent(
      "Every carton with its size, weight and Amazon label."
    )
  }
})
