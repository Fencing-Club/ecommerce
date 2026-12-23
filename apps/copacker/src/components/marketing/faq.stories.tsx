import { expect, userEvent, waitFor } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { Faq } from "./faq"
import { frame } from "./site-styles"

const meta = preview.meta({
  title: "Components/Marketing/Questions",
  component: Faq,
  args: {
    page: "sellers" as const,
    title: "Seller questions",
    questions: [
      { question: "Which stores can I connect?", answer: "Connect Amazon, Shopify and eBay." },
      { question: "Does it ship to AWD?", answer: "Yes. Copacker plans shipments to FBA and AWD." }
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
    await expect(canvas.getByRole("region", { name: "Seller questions" })).toBeVisible()
    await expect(canvas.getByRole("link", { name: "Ask us a question" })).toHaveAttribute("href", "/contact")
    // The first answer is open, so people see that the others open too.
    const first = canvas.getByText("Connect Amazon, Shopify and eBay.")
    const second = canvas.getByText("Yes. Copacker plans shipments to FBA and AWD.")
    await expect(first).toBeVisible()
    await expect(second).not.toBeVisible()

    // Opening another closes it.
    await userEvent.click(canvas.getByText("Does it ship to AWD?"))
    await waitFor(() => expect(second).toBeVisible())
    await expect(first).not.toBeVisible()
  }
})
