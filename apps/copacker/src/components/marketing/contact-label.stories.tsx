import { expect, waitFor } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { ContactLabel } from "./contact-label"
import { frame } from "./site-styles"

// The carton beside the contact form, at about the size a laptop shows it.
const meta = preview.meta({
  title: "Components/Marketing/Contact label",
  component: ContactLabel,
  args: { from: {}, topic: "Early access", leaving: false },
  decorators: [
    (Story) => (
      <div className={cn(frame, "grid h-[800px] w-[760px] overflow-clip")}>
        <Story />
      </div>
    )
  ]
})

// Before anyone types, the label only says where it's going and what about.
export const Blank = meta.story({
  play: async ({ canvas, canvasElement }) => {
    // The label shows once the picture has been measured, laid over the one printed on the carton.
    await waitFor(() => expect(canvas.getByText("Copacker")).toBeVisible())
    await expect(canvas.getByText("Early access")).toBeVisible()
    // It repeats the form, so screen readers skip it.
    await expect(canvasElement.querySelector("[aria-hidden=true] img")).toBeInTheDocument()
  }
})

export const FilledIn = meta.story({
  args: {
    from: { name: "Dana Whitfield", company: "Harbor Goods", email: "dana@example.com" },
    topic: "A walkthrough"
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("Dana Whitfield")).toBeVisible())
    await expect(canvas.getByText("Harbor Goods")).toBeVisible()
    await expect(canvas.getByText("dana@example.com")).toBeVisible()
    await expect(canvas.getByText("A walkthrough")).toBeVisible()
  }
})
