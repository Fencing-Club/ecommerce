import { CalendarClock, ClipboardList } from "lucide-react"
import { expect, userEvent, waitFor } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { frame } from "./site-styles"
import { Tour } from "./tour"

const meta = preview.meta({
  title: "Components/Marketing/Tour",
  component: Tour,
  args: {
    title: "What Copacker does for sellers",
    jobs: [
      {
        icon: ClipboardList,
        name: "Purchase orders",
        text: "Send your supplier an order.",
        section: "purchase-orders"
      },
      { icon: CalendarClock, name: "Restocking", text: "See what to reorder.", section: "restocking" }
    ],
    screens: [
      { image: "po-seller", name: "Purchase order", caption: "All on one order.", alt: "A purchase order in Copacker" },
      { image: "restock", name: "Restock", caption: "What’s running low.", alt: "The Restock page" }
    ]
  },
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
    // Each job leads to its own section.
    await expect(canvas.getByRole("link", { name: /^Restocking/ })).toHaveAttribute("href", "#restocking")

    // One screen shows at a time.
    await expect(canvas.getByRole("tab", { name: "Purchase order" })).toHaveAttribute("aria-selected", "true")
    await expect(canvas.getByRole("img", { name: "A purchase order in Copacker" })).toBeVisible()
    await userEvent.click(canvas.getByRole("tab", { name: "Restock" }))
    await expect(canvas.getByRole("tabpanel", { name: "Restock" })).toHaveTextContent("What’s running low.")
    await waitFor(() => expect(canvas.queryByRole("img", { name: "A purchase order in Copacker" })).toBeNull())

    // The arrow keys move between them.
    await userEvent.keyboard("{ArrowLeft}")
    await expect(canvas.getByRole("tab", { name: "Purchase order" })).toHaveFocus()
    await expect(canvas.getByRole("img", { name: "A purchase order in Copacker" })).toBeVisible()
  }
})
