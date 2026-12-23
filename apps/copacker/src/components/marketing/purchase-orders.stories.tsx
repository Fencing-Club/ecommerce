import { expect, within } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { orderNumberInText } from "./demo"
import { PackingCheck, PurchaseOrders } from "./purchase-orders"
import { frame } from "./site-styles"

const meta = preview.meta({
  title: "Components/Marketing/Purchase orders",
  component: PurchaseOrders,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className={cn(frame, "")}>
        <Story />
      </div>
    )
  ]
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("region", { name: "Less paperwork for Amazon." })).toBeVisible()
    // The packet says which files not every shipment needs. Amazon asks for one of the two warnings.
    await expect(canvas.getByText("Packing instructions").closest("li")).toHaveTextContent(/^Packing instructions$/)
    await expect(canvas.getByText("Suffocation warning labels").closest("li")).toHaveTextContent(
      "Required by Amazon for polybags"
    )
    await expect(canvas.getByText("Choking hazard labels").closest("li")).toHaveTextContent("For toys with small parts")
    // Every program is spelled out, with Amazon's own page about it.
    for (const [code, name] of [
      ["FBA", "Fulfillment by Amazon"],
      ["AWD", "Amazon Warehousing and Distribution"],
      ["AGL", "Amazon Global Logistics"],
      ["GWD", "Global Warehousing and Distribution"]
    ] as const) {
      await expect(canvas.getByText(name)).toBeVisible()
      await expect(canvas.getByRole("link", { name: `Learn more about ${code}` })).toHaveAttribute(
        "href",
        expect.stringMatching(/^https:\/\/(sell|globalselling)\.amazon\.com\//)
      )
    }
  }
})

// The check on its own: two cartons are ready, one is too heavy and one is short.
export const Check = meta.story({
  render: () => (
    <div className="max-w-3xl p-6">
      <PackingCheck />
    </div>
  ),
  play: async ({ canvas }) => {
    const table = within(canvas.getByRole("table", { name: `Packing list for ${orderNumberInText}` }))
    await expect(table.getByRole("row", { name: /^C1/ })).toHaveTextContent("Ready")
    await expect(table.getByRole("row", { name: /^C2/ })).toHaveTextContent("Over 22.68 kg")
    await expect(table.getByRole("row", { name: /^C3/ })).toHaveTextContent("2 units short")
    await expect(canvas.getByText("2 cartons to fix")).toBeVisible()
    await expect(canvas.getByText("1,198 of 1,200 units packed")).toBeVisible()
  }
})
