import { expect, userEvent, waitFor, within } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { reduceMotion } from "@/stories/fixtures/marketing"
import { orderNumberInText } from "./demo"
import { frame } from "./site-styles"
import { StockSync } from "./stock-sync"

const meta = preview.meta({
  title: "Components/Marketing/Stock sync",
  component: StockSync,
  decorators: [
    (Story) => (
      <div className={cn(frame, "max-w-2xl bg-(--steel) p-6")}>
        <Story />
      </div>
    )
  ]
})

// How it stands once the order has landed, which is all of it with reduced motion.
export const Synced = meta.story({
  beforeEach: reduceMotion,
  play: async ({ canvas }) => {
    const picture = within(
      canvas.getByRole("figure", { name: /^Orders from Amazon, Shopify and eBay lower one stock count/ })
    )
    // Every store shows the one count.
    await expect(picture.getAllByText("1,600", { ignore: "[aria-hidden=true]" })).toHaveLength(4)
    const changes = within(picture.getByRole("list", { name: "Latest stock changes" }))
    await expect(changes.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringContaining("Shopify order"),
      expect.stringContaining(`${orderNumberInText} received at Amazon FBA`),
      expect.stringContaining("eBay order")
    ])
  }
})

// Moving, orders keep coming in. It rests when it's stopped.
export const Moving = meta.story({
  play: async ({ canvas }) => {
    const changes = canvas.getByRole("list", { name: "Latest stock changes" })
    const before = changes.textContent
    await waitFor(
      () => expect(canvas.getByRole("list", { name: "Latest stock changes" })).not.toHaveTextContent(before),
      {
        timeout: 15_000
      }
    )
    await userEvent.click(canvas.getByRole("button", { name: "Pause the animation" }))
    await expect(canvas.getByRole("button", { name: "Play the animation" })).toBeVisible()
  }
})
