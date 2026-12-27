import { http, HttpResponse } from "msw/http"
import { expect, screen, userEvent, waitFor, within } from "storybook/test"
import preview from "#.storybook/preview"
import { pressEscapeIn } from "@/stories/fixtures/marketing"
import { Landing } from "./landing"
import { sections } from "./site-links"

const meta = preview.meta({
  title: "Components/Marketing/Landing",
  component: Landing,
  parameters: { layout: "fullscreen" },
  beforeEach: ({ msw }) => {
    scrollTo({ top: 0 })
    // The film itself isn't loaded: its request answers with nothing.
    msw.use(http.get("https://media.copacker.ai/*", () => new HttpResponse(null, { status: 204 })))
  }
})

export const Default = meta.story({
  play: async ({ canvas, canvasElement }) => {
    const main = within(canvas.getByRole("main"))
    await expect(main.getByRole("heading", { level: 1, name: "Restock FBA in fewer steps." })).toBeVisible()
    for (const link of canvas.getAllByRole("link", { name: "Join the waitlist" })) {
      await expect(link).toHaveAttribute("href", "#join")
    }

    // The sections people read down the page, in order, and every one the bar, the tour and the footer link to.
    const ids = Array.from(canvasElement.querySelectorAll("main section[id]"), (section) => section.id)
    await expect(ids).toEqual([
      "purchase-orders",
      "tracking",
      "split",
      "inventory",
      "restocking",
      "reporting",
      "mcp",
      "questions",
      "join"
    ])
    for (const { id } of sections.sellers) {
      await expect(ids).toContain(id)
    }
    for (const link of canvasElement.querySelectorAll("a[href^='#']")) {
      await expect(document.getElementById(link.getAttribute("href")?.slice(1) ?? "")).toBeInTheDocument()
    }

    // The waitlist takes its visitors for sellers.
    await expect(main.getByRole("radio", { name: "I sell" })).toBeChecked()
  }
})

export const Film = meta.story({
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Watch the video" }))
    // The dialog loads on first use, which Storybook compiles then: slow on a busy machine.
    const dialog = await screen.findByRole("dialog", { name: "Copacker: Restocking, handled" }, { timeout: 15_000 })
    await waitFor(() => expect(dialog).toBeVisible())
    await pressEscapeIn(dialog)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  }
})
