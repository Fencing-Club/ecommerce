import { expect } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { SiteLink, WaitlistLink } from "./site-links"
import { frame } from "./site-styles"

const meta = preview.meta({
  title: "Components/Marketing/Site links",
  component: SiteLink,
  args: { from: "sellers" as const, to: "sellers" as const, section: "reporting", children: "Reporting" },
  decorators: [
    (Story) => (
      <div className={cn(frame, "p-6")}>
        <Story />
      </div>
    )
  ]
})

// To a section of the page it's on, a link jumps there.
export const SamePage = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Reporting" })).toHaveAttribute("href", "#reporting")
  }
})

// From another page, it opens the page at that section.
export const AnotherPage = meta.story({
  args: { from: "contact" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Reporting" })).toHaveAttribute("href", "/#reporting")
  }
})

// The two pages have a waitlist of their own; the others send people to the sellers'.
export const Waitlist = meta.story({
  render: () => (
    <ul>
      {(["sellers", "suppliers", "contact", "other"] as const).map((page) => (
        <li key={page}>
          <WaitlistLink from={page}>From {page}</WaitlistLink>
        </li>
      ))}
    </ul>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "From sellers" })).toHaveAttribute("href", "#join")
    await expect(canvas.getByRole("link", { name: "From suppliers" })).toHaveAttribute("href", "#join")
    await expect(canvas.getByRole("link", { name: "From contact" })).toHaveAttribute("href", "/#join")
    await expect(canvas.getByRole("link", { name: "From other" })).toHaveAttribute("href", "/#join")
  }
})
