import { expect, userEvent, within } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { reduceMotion } from "@/stories/fixtures/marketing"
import { frame } from "./site-styles"
import { SplitMap, SplitShipments } from "./split-shipments"

const meta = preview.meta({
  title: "Components/Marketing/Split shipments",
  component: SplitMap,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className={cn(frame, "p-10")}>
        <Story />
      </div>
    )
  ]
})

// How it ends, which is all of it with reduced motion: every carton delivered.
export const Delivered = meta.story({
  beforeEach: reduceMotion,
  play: async ({ canvas }) => {
    const map = within(canvas.getByRole("figure", { name: "How purchase order PO-1056 splits into four shipments" }))
    await expect(map.getByText("150")).toBeVisible()
    await expect(map.getByText("Amazon Global Logistics")).toBeVisible()
    await expect(map.getByText("Bayline Freight")).toBeVisible()
    // The four warehouses take the whole order between them.
    await expect(map.getByText("75 cartons")).toBeVisible()
    await expect(map.getAllByText("25 cartons")).toHaveLength(3)
    await expect(map.getAllByText("Received")).toHaveLength(4)
  }
})

export const Moving = meta.story({
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Pause the animation" }))
    await userEvent.click(canvas.getByRole("button", { name: "Play the animation" }))
    await expect(canvas.getByRole("button", { name: "Pause the animation" })).toBeVisible()
  }
})

export const Section = meta.story({
  beforeEach: reduceMotion,
  render: () => <SplitShipments />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("region", { name: "Ship one purchase order to several warehouses." })).toBeVisible()
    await expect(canvas.getByRole("figure")).toBeVisible()
  }
})
