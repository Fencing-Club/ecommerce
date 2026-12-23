import { expect } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { Barcode } from "./barcode"
import { frame } from "./site-styles"

// It's part of a picture, so screen readers skip it.
const meta = preview.meta({
  title: "Components/Marketing/Barcode",
  component: Barcode,
  args: { width: 170, seed: 77, className: "h-16 w-56" },
  decorators: [
    (Story) => (
      <div className={cn(frame, "p-6")}>
        <Story />
      </div>
    )
  ]
})

const bars = (root: Element | null | undefined) => root?.querySelector("path")?.getAttribute("d")

// A label keeps its own bars, and no two labels share them.
export const Default = meta.story({
  render: (args) => (
    <div className="grid gap-6">
      <div data-testid="first">
        <Barcode {...args} />
      </div>
      <div data-testid="same">
        <Barcode {...args} />
      </div>
      <div data-testid="other">
        <Barcode {...args} seed={53} />
      </div>
    </div>
  ),
  play: async ({ canvas }) => {
    const first = canvas.getByTestId("first")
    await expect(first.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
    await expect(bars(canvas.getByTestId("same"))).toBe(bars(first))
    await expect(bars(canvas.getByTestId("other"))).not.toBe(bars(first))
  }
})
