import { expect, userEvent, within } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { Nav } from "./nav"
import { frame } from "./site-styles"

const meta = preview.meta({
  title: "Components/Marketing/Navigation bar",
  component: Nav,
  args: { page: "sellers" as const },
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className={cn(frame, "min-h-80 pt-32")}>
        <Story />
      </div>
    )
  ]
})

export const Sellers = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Copacker home" })).toHaveAttribute("href", "/")
    const nav = within(canvas.getByRole("navigation", { name: "Main" }))
    await expect(nav.getByRole("link", { name: "Sellers" })).toHaveAttribute("aria-current", "page")
    await expect(nav.getByRole("link", { name: "Suppliers" })).toHaveAttribute("href", "/suppliers")
    await expect(nav.getByRole("link", { name: "Purchase orders" })).toHaveAttribute("href", "#purchase-orders")
    await expect(nav.getByRole("link", { name: "Contact" })).toHaveAttribute("href", "/contact")
    await expect(canvas.getByRole("link", { name: "Join the waitlist" })).toHaveAttribute("href", "#join")
  }
})

export const Suppliers = meta.story({
  args: { page: "suppliers" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Copacker home" })).toHaveAttribute("href", "/suppliers")
    const nav = within(canvas.getByRole("navigation", { name: "Main" }))
    await expect(nav.getByRole("link", { name: "Suppliers" })).toHaveAttribute("aria-current", "page")
    await expect(nav.getByRole("link", { name: "Catalogs" })).toHaveAttribute("href", "#catalogs")
    await expect(nav.queryByRole("link", { name: "Restocking" })).toBeNull()
  }
})

// Away from the two pages there are no sections to jump to.
export const OnAnotherPage = meta.story({
  args: { page: "contact" },
  play: async ({ canvas }) => {
    const nav = within(canvas.getByRole("navigation", { name: "Main" }))
    await expect(nav.getAllByRole("link").map((link) => link.textContent)).toEqual(["Sellers", "Suppliers", "Contact"])
    await expect(nav.getByRole("link", { name: "Contact" })).toHaveAttribute("aria-current", "page")
    await expect(canvas.getByRole("link", { name: "Join the waitlist" })).toHaveAttribute("href", "/#join")
  }
})

// On a phone the links wait behind a button.
export const Phone = meta.story({
  globals: { viewport: { value: "mobile", isRotated: false } },
  play: async ({ canvas }) => {
    const button = canvas.getByText("Menu")
    const menu = canvas.getByRole("navigation", { name: "Menu" })
    await expect(menu).not.toBeVisible()

    // Escape closes it and leaves focus where it was.
    await userEvent.click(button)
    await expect(menu).toBeVisible()
    await userEvent.tab()
    await expect(within(menu).getByRole("link", { name: "Sellers" })).toHaveFocus()
    await userEvent.keyboard("{Escape}")
    await expect(menu).not.toBeVisible()
    await expect(button).toHaveFocus()

    // So does pressing anywhere else, and following a link.
    await userEvent.click(button)
    await expect(menu).toBeVisible()
    await userEvent.click(document.body)
    await expect(menu).not.toBeVisible()
    await userEvent.click(button)
    const link = within(menu).getByRole("link", { name: "Inventory" })
    // The story has no such section, and following the link would take the test page with it.
    link.addEventListener("click", (event) => event.preventDefault(), { once: true })
    await userEvent.click(link)
    await expect(menu).not.toBeVisible()
  }
})
