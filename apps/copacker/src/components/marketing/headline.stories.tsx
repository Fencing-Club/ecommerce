import { expect, userEvent } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { reduceMotion } from "@/stories/fixtures/marketing"
import { Headline } from "./headline"
import { frame } from "./site-styles"

const meta = preview.meta({
  title: "Components/Marketing/Headline",
  component: Headline,
  args: {
    id: "headline",
    turns: ["Restock FBA", "Sync inventory", "Plan reorders", "Manage shipments"],
    end: "in fewer steps."
  },
  decorators: [
    (Story) => (
      <div className={cn(frame, "p-20")}>
        <Story />
      </div>
    )
  ]
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    // Screen readers get one heading, whichever line is showing.
    await expect(canvas.getByRole("heading", { level: 1, name: "Restock FBA in fewer steps." })).toBeVisible()
    // The keyboard finds a way to stop it first.
    await userEvent.tab()
    const button = canvas.getByRole("button", { name: "Pause headline" })
    await expect(button).toHaveFocus()
    await userEvent.keyboard("{Enter}")
    await expect(canvas.getByRole("button", { name: "Play headline" })).toHaveFocus()
    await userEvent.keyboard("{Enter}")
    await expect(canvas.getByRole("button", { name: "Pause headline" })).toHaveFocus()
  }
})

// With one line there's nothing to stop.
export const OneLine = meta.story({
  args: { turns: ["Turn your catalog"], end: "into orders." },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1, name: "Turn your catalog into orders." })).toBeVisible()
    await expect(canvas.queryByRole("button")).toBeNull()
  }
})

// With reduced motion the first line stays.
export const ReducedMotion = meta.story({
  beforeEach: reduceMotion,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1, name: "Restock FBA in fewer steps." })).toBeVisible()
  }
})
