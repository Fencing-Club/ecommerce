import { http, HttpResponse } from "msw/http"
import { expect, screen, userEvent, waitFor } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { pressEscapeIn } from "@/stories/fixtures/marketing"
import { Film } from "./film"
import { cta, ctaQuiet, frame } from "./site-styles"

// The button as the hero draws it.
const meta = preview.meta({
  title: "Components/Marketing/Film",
  component: Film,
  args: { className: cn(cta, ctaQuiet) },
  decorators: [
    (Story) => (
      <div className={cn(frame, "w-fit p-8")}>
        <Story />
      </div>
    )
  ],
  // The film itself isn't loaded: its request answers with nothing.
  beforeEach: ({ msw }) => {
    msw.use(http.get("https://media.copacker.ai/*", () => new HttpResponse(null, { status: 204 })))
  }
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: /Watch the video/ })
    await expect(button).toHaveAttribute("aria-expanded", "false")
    await expect(button).toHaveAttribute("aria-haspopup", "dialog")

    // The dialog loads on the first click if the page hasn't gone idle yet, and opens.
    await userEvent.click(button)
    // The dialog loads on first use, which Storybook compiles then: slow on a busy machine.
    const dialog = await screen.findByRole("dialog", { name: "Copacker: Restocking, handled" }, { timeout: 15000 })
    await expect(button).toHaveAttribute("aria-expanded", "true")
    await expect(dialog.querySelector("video")).toHaveAttribute("autoplay")

    // Closing it puts focus back on the button.
    await pressEscapeIn(dialog)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await expect(button).toHaveAttribute("aria-expanded", "false")
    await waitFor(() => expect(button).toHaveFocus())

    // It opens again.
    await userEvent.click(button)
    const again = await screen.findByRole("dialog", {}, { timeout: 5000 })
    await waitFor(() => expect(again).toBeVisible())
    await pressEscapeIn(again)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  }
})
