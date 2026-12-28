import { expect, fn, userEvent, waitFor } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { Below, Facts, HoldButton, Ticks } from "./parts"
import { frame } from "./site-styles"

// Small pieces the pages share.
const meta = preview.meta({
  title: "Components/Marketing/Parts",
  component: Ticks,
  args: {
    rows: [
      { label: "Packing list", note: "75 cartons" },
      { label: "Commercial invoice", note: "Attached" },
      { label: "Carton labels" }
    ]
  },
  decorators: [
    (Story) => (
      <div className={cn(frame, "w-96 p-6")}>
        <Story />
      </div>
    )
  ]
})

export const Checklist = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Packing list75 cartons",
      "Commercial invoiceAttached",
      "Carton labels"
    ])
  }
})

export const NamesAndValues = meta.story({
  render: () => (
    <Facts
      rows={[
        ["Cartons", "75 on 3 pallets"],
        ["Order total", "$8,640"]
      ]}
      strongLast
    />
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("term").map((name) => name.textContent)).toEqual(["Cartons", "Order total"])
    await expect(canvas.getAllByRole("definition").map((value) => value.textContent)).toEqual([
      "75 on 3 pallets",
      "$8,640"
    ])
  }
})

const toggled = fn()

// The button says what pressing it does.
export const Pause = meta.story({
  render: () => (
    <div className="flex">
      <HoldButton held={false} onToggle={toggled} />
      <HoldButton held onToggle={toggled} />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Play the animation" })).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Pause the animation" }))
    await expect(toggled).toHaveBeenCalledOnce()
  }
})

// A part of the page far below the screen is there to find and read, but isn't drawn until the reader gets near it.
export const BelowTheFirstView = meta.story({
  render: () => (
    <>
      <div className="h-[600vh]" />
      <Below tall={[400, 300]}>
        <p>Read further down</p>
      </Below>
    </>
  ),
  play: async ({ canvas }) => {
    const part = canvas.getByText("Read further down")
    const drawn = () => part.checkVisibility({ contentVisibilityAuto: true })
    await waitFor(() => expect(drawn()).toBe(false))
    part.scrollIntoView()
    await waitFor(() => expect(drawn()).toBe(true))
  }
})
