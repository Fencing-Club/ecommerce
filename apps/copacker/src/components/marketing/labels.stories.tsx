import { expect } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { PrintedLabels } from "./labels"
import { frame } from "./site-styles"

// The labels as they print. The list beside them on the page names each one, so screen readers skip them.
const meta = preview.meta({
  title: "Components/Marketing/Labels",
  component: PrintedLabels,
  decorators: [
    (Story) => (
      <div className={cn(frame, "max-w-2xl bg-(--steel) p-9")}>
        <Story />
      </div>
    )
  ]
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Choking hazard")).toBeVisible()
    await expect(canvas.getByText("Suffocation warning")).toBeVisible()
    await expect(canvas.getByText("X0045TQ7LP")).toBeVisible()
    await expect(canvas.getByText(/Carton 1 of 75/)).toBeVisible()
    await expect(canvas.getByText(/Pallet 1 of 3/)).toBeVisible()
  }
})

// Labels print in English whatever the reader's language.
export const Translated = meta.story({
  globals: { locale: "de" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Suffocation warning").closest("[lang]")).toHaveAttribute("lang", "en")
  }
})
