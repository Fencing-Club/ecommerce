import { http, HttpResponse } from "msw/http"
import { delay } from "msw/utils/delay"
import { expect, fn, userEvent, waitFor } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { withoutWebGL } from "@/stories/fixtures/marketing"
import { frame } from "./site-styles"
import { Waitlist } from "./waitlist"

// What the waitlist's endpoint received.
const received = fn()

// These are about the form, so a picture stands in for the pallet. ./waitlist-scene has its own stories. Drawn without a
// graphics card, as on CI, it slows down every story tested beside it.
const meta = preview.meta({
  title: "Components/Marketing/Waitlist",
  component: Waitlist,
  args: { suggested: "seller" as const },
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className={cn(frame)}>
        <Story />
      </div>
    )
  ],
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/mailing-list", async ({ request }) => {
        received(await request.json())
        await delay(150)
        return HttpResponse.json({ ok: true })
      })
    )
    return withoutWebGL()
  }
})

export const Joining = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("radio", { name: "I sell" })).toBeChecked()
    await userEvent.click(canvas.getByRole("radio", { name: "I supply" }))
    await userEvent.type(canvas.getByRole("textbox", { name: "Email" }), " dana@example.com ")
    await userEvent.click(canvas.getByRole("button", { name: "Join the waitlist" }))
    await expect(await canvas.findByRole("button", { name: "Joining" })).toBeDisabled()

    // What it says takes the form's place, and focus.
    const joined = await canvas.findByRole("status")
    await expect(joined).toHaveTextContent("You’re on the waitlist.")
    await expect(joined).toHaveTextContent("We’ll email dana@example.com when a spot opens for your team.")
    await waitFor(() => expect(joined).toHaveFocus())
    await expect(canvas.queryByRole("textbox")).toBeNull()
    await expect(received).toHaveBeenCalledOnce()
    await expect(received).toHaveBeenCalledWith({
      email: "dana@example.com",
      role: "supplier",
      website: ""
    })
  }
})

export const NotAnAddress = meta.story({
  play: async ({ canvas }) => {
    const email = canvas.getByRole("textbox", { name: "Email" })
    const join = canvas.getByRole("button", { name: "Join the waitlist" })
    await userEvent.click(join)
    await expect(email).toHaveAccessibleDescription("Enter a valid email address")
    await expect(email).toBeInvalid()
    await expect(email).toHaveFocus()
    await userEvent.type(email, "dana at example")
    await userEvent.click(join)
    await expect(canvas.getByRole("alert")).toHaveTextContent("Enter a valid email address")
    await expect(received).not.toHaveBeenCalled()

    // It clears as soon as the address is one.
    await userEvent.clear(email)
    await userEvent.type(email, "dana@example.com")
    await expect(canvas.getByRole("alert")).toBeEmptyDOMElement()
    await expect(email).not.toBeInvalid()
  }
})

// The endpoint's own reason shows, and the address stays to try again.
export const Refused = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/mailing-list", () =>
        HttpResponse.json({ error: "Too many tries. Try again in an hour." }, { status: 429 })
      )
    )
  },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Email" }), "dana@example.com{Enter}")
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("Too many tries. Try again in an hour."))
    await expect(canvas.getByRole("textbox", { name: "Email" })).toHaveValue("dana@example.com")
    await expect(canvas.getByRole("button", { name: "Join the waitlist" })).toBeEnabled()
  }
})

// Without an answer at all, it says so in the visitor's words.
export const Offline = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.post("/api/mailing-list", () => HttpResponse.error()))
  },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Email" }), "dana@example.com{Enter}")
    await waitFor(() =>
      expect(canvas.getByRole("alert")).toHaveTextContent("Couldn’t sign you up. Try again in a moment.")
    )
  }
})
