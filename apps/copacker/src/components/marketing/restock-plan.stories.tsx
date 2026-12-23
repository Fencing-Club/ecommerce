import { expect, fireEvent, waitFor } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { RestockPlan } from "./restock-plan"
import { frame } from "./site-styles"

const meta = preview.meta({
  title: "Components/Marketing/Restock plan",
  component: RestockPlan,
  decorators: [
    (Story) => (
      <div className={cn(frame, "max-w-2xl bg-(--steel) p-6")}>
        <Story />
      </div>
    )
  ]
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    // The chart says what it shows.
    const chart = canvas.getByRole("img", {
      name: /^Stock falls by 40 units a day, from 2,000 on Aug 23 to 400 on Oct 2/
    })
    await expect(chart).toHaveAccessibleName(/bring it back to 1,600\. Without them, stock runs out on Oct 12\.$/)
    await expect(canvas.getByText("Lead time").nextElementSibling).toHaveTextContent("30 days")
    await expect(canvas.getByText("Reorder 1,200 units by Sep 2")).toBeVisible()
    await expect(canvas.getByText("Arrives Oct 2, 10 days before stock runs out.")).toBeVisible()

    // Pointing at the line reads the stock on that day.
    const plot = chart.parentElement
    if (!plot) {
      throw new Error("The chart is in its plot")
    }
    const { left, top, width } = plot.getBoundingClientRect()
    await fireEvent.pointerMove(plot, { clientX: left + width / 2, clientY: top + 40 })
    await expect(await canvas.findByText("Sep 22: 800 units")).toBeVisible()
    await fireEvent.pointerOut(plot)
    await waitFor(() => expect(canvas.queryByText("Sep 22: 800 units")).toBeNull())
  }
})
