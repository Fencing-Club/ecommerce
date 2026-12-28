import { expect, fn } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { CookieBanner } from "./cookie-banner"
import { frame } from "./site-styles"

const meta = preview.meta({
  title: "Components/Marketing/Cookie banner",
  component: CookieBanner,
  args: { page: "sellers" as const, reopened: true, onClose: fn() },
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className={cn(frame, "min-h-svh")}>
        <Story />
      </div>
    )
  ]
})

// Opened from the footer, it takes the focus. Either answer closes it.
export const Reopened = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const banner = canvas.getByRole("region", { name: "Can we use analytics cookies?" })
    await expect(banner).toHaveFocus()
    await expect(canvas.getByRole("link", { name: "Privacy policy" })).toHaveAttribute("href", "/privacy")
    await userEvent.click(canvas.getByRole("button", { name: "Decline" }))
    await expect(args.onClose).toHaveBeenCalledTimes(1)
    await userEvent.click(canvas.getByRole("button", { name: "Accept" }))
    await expect(args.onClose).toHaveBeenCalledTimes(2)
  }
})

// A legal page keeps its contents in the usual corner, so there the banner takes the other one.
export const OnALegalPage = meta.story({
  args: { page: "legal" },
  play: async ({ canvas }) => {
    const banner = canvas.getByRole("region", { name: "Can we use analytics cookies?" }).getBoundingClientRect()
    if (matchMedia("(width >= 64rem)").matches) {
      await expect(banner.left).toBeGreaterThan(document.documentElement.clientWidth - banner.right)
    }
  }
})

// Away from the live site nothing is counted, so it doesn't ask on its own.
export const NothingCounted = meta.story({
  args: { reopened: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("region")).toBeNull()
  }
})
