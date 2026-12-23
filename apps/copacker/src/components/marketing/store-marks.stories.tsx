import { expect } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { frame } from "./site-styles"
import { ChannelLogo, ChannelMark, Stores } from "./store-marks"

const meta = preview.meta({
  title: "Components/Marketing/Store marks",
  component: Stores,
  decorators: [
    (Story) => (
      <div className={cn(frame, "p-6")}>
        <Story />
      </div>
    )
  ]
})

// The marks are pictures; screen readers get the row in a sentence.
export const Row = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Sell across Amazon, Shopify and eBay. Walmart is coming soon.")).toBeInTheDocument()
    await expect(canvas.queryByRole("list")).toBeNull()
    await expect(canvas.getByText("Coming soon")).toBeVisible()
  }
})

// Each store in its own colors, named for screen readers, and its small mark, which never stands alone.
export const EachStore = meta.story({
  render: () => (
    <ul className="grid gap-4">
      {(["amazon", "shopify", "ebay"] as const).map((channel) => (
        <li key={channel} className="flex items-center gap-4">
          <ChannelMark channel={channel} />
          <ChannelLogo channel={channel} />
        </li>
      ))}
    </ul>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Amazon")).toBeInTheDocument()
    await expect(canvas.getByText("Shopify")).toBeInTheDocument()
    await expect(canvas.getByText("eBay")).toBeInTheDocument()
  }
})
