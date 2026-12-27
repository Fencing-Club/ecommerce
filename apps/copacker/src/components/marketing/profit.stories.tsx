import { expect, userEvent, within } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { ProfitBreakdown, Reporting } from "./profit"
import { frame } from "./site-styles"

const meta = preview.meta({
  title: "Components/Marketing/Profit",
  component: ProfitBreakdown,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className={cn(frame, "p-10")}>
        <Story />
      </div>
    )
  ]
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    const total = canvas.getByRole("status")
    await expect(canvas.getByRole("button", { name: "All channels" })).toHaveAttribute("aria-pressed", "true")
    await expect(total).toHaveTextContent("$71,340")
    await expect(total).toHaveTextContent("39% margin")

    // Fees start open where there's room. Each names its store, for people who can't see the mark beside it.
    const fees = canvas.getByRole("button", { name: /^Fees/ })
    await expect(fees).toHaveAttribute("aria-expanded", "true")
    await expect(canvas.getByText("Referral fees").closest("li")).toHaveTextContent("Amazon: Referral fees−$17,520")
    await expect(canvas.getByText("Selling fees").closest("li")).toHaveTextContent("eBay: Selling fees−$1,610")

    // One channel shows its own costs.
    await userEvent.click(canvas.getByRole("button", { name: "Shopify" }))
    await expect(canvas.getByRole("button", { name: "All channels" })).toHaveAttribute("aria-pressed", "false")
    await expect(total).toHaveTextContent("$26,490")
    await expect(canvas.queryByText("Referral fees")).toBeNull()
    await expect(canvas.getByText("Payments processing fees")).toBeVisible()

    // Opening another cost closes the one before it.
    const advertising = canvas.getByRole("button", { name: /^Advertising/ })
    await userEvent.click(advertising)
    await expect(advertising).toHaveAttribute("aria-expanded", "true")
    await expect(fees).toHaveAttribute("aria-expanded", "false")
    // Shopify charged nothing for ads this month.
    await expect(canvas.getByText("No costs from Shopify.")).toBeVisible()

    // The name already says whose ads they are.
    await userEvent.click(canvas.getByRole("button", { name: "Amazon" }))
    await expect(canvas.getByText("Amazon ads").closest("li")).toHaveTextContent(/^aAmazon ads−\$12,240$/)
  }
})

// Where there's no room beside the bars, each cost opens under its own, and all can be closed.
export const Phone = meta.story({
  globals: { viewport: { value: "mobile", isRotated: false } },
  play: async ({ canvas }) => {
    const fees = canvas.getByRole("button", { name: /^Fees/ })
    await expect(fees).toHaveAttribute("aria-expanded", "false")
    await userEvent.click(fees)
    await expect(canvas.getByText("Referral fees")).toBeVisible()
    await userEvent.click(fees)
    await expect(canvas.getByText("Referral fees")).not.toBeVisible()
  }
})

export const Section = meta.story({
  render: () => <Reporting />,
  play: async ({ canvas }) => {
    const section = within(canvas.getByRole("region", { name: "See what you keep from each sale." }))
    await expect(
      section.getByText("Compare gross profit by channel after product costs, fees, freight and ads.")
    ).toBeVisible()
    await expect(section.getByRole("button", { name: "All channels" })).toBeVisible()
  }
})
