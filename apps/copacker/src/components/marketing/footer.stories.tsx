import { expect, fn, within } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { Footer } from "./footer"
import { frame } from "./site-styles"

const meta = preview.meta({
  title: "Components/Marketing/Footer",
  component: Footer,
  args: { page: "sellers" as const, onCookieSettings: fn() },
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className={cn(frame, "")}>
        <Story />
      </div>
    )
  ]
})

// Everything on both pages, and the rest of the site.
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const nav = within(canvas.getByRole("navigation", { name: "Footer" }))
    await expect(nav.getAllByRole("heading").map((heading) => heading.textContent)).toEqual([
      "Sellers",
      "Suppliers",
      "Copacker"
    ])
    // On the sellers' page its own sections are a jump down the page, and the suppliers' are on theirs.
    await expect(nav.getByRole("link", { name: "Reporting" })).toHaveAttribute("href", "#reporting")
    await expect(nav.getByRole("link", { name: "Freight handoffs" })).toHaveAttribute("href", "/suppliers#freight")
    await expect(nav.getByRole("link", { name: "Contact" })).toHaveAttribute("href", "/contact")
    await expect(nav.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy")
    await expect(nav.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms")
    await userEvent.click(nav.getByRole("button", { name: "Cookie settings" }))
    await expect(args.onCookieSettings).toHaveBeenCalledOnce()
    await expect(nav.getByText(`© ${new Date().getFullYear()} Better Apps`)).toBeVisible()
  }
})

// Away from both pages, every section links to the page it's on.
export const OnAnotherPage = meta.story({
  args: { page: "other" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Reporting" })).toHaveAttribute("href", "/#reporting")
    await expect(canvas.getByRole("link", { name: "Catalogs" })).toHaveAttribute("href", "/suppliers#catalogs")
  }
})
