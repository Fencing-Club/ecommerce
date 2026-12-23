import { http, HttpResponse } from "msw/http"
import { delay } from "msw/utils/delay"
import { expect, fn, userEvent, waitFor, within } from "storybook/test"
import preview from "#.storybook/preview"
import { Contact } from "./contact"

// What the contact endpoint received.
const received = fn()

const meta = preview.meta({
  title: "Components/Marketing/Contact",
  component: Contact,
  parameters: { layout: "fullscreen" },
  beforeEach: ({ msw }) => {
    scrollTo({ top: 0 })
    msw.use(
      http.post("/api/contact", async ({ request }) => {
        received(await request.json())
        await delay(150)
        return HttpResponse.json({ ok: true })
      })
    )
  }
})

type Canvas = Pick<ReturnType<typeof within>, "getByRole">
const field = (canvas: Canvas, name: string) => canvas.getByRole("textbox", { name })
const send = (canvas: Canvas) => userEvent.click(canvas.getByRole("button", { name: "Send message" }))

// Types a whole message into the form.
async function fill(canvas: Canvas) {
  await userEvent.type(field(canvas, "Your name"), "Dana Whitfield")
  await userEvent.type(field(canvas, "Company"), "Harbor Goods")
  await userEvent.type(field(canvas, "Email"), " Dana@Example.com ")
  await userEvent.type(field(canvas, "Message"), "Could we see a walkthrough for our team?")
}

// The carton's label fills in with the form.
export const FillingIn = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1, name: "How can we help?" })).toBeVisible()
    await userEvent.selectOptions(canvas.getByRole("combobox"), "Support")
    await userEvent.type(field(canvas, "Your name"), "Dana Whitfield")
    await waitFor(() => expect(canvas.getByText("Dana Whitfield")).toBeVisible())
    await expect(canvas.getByText("Support", { ignore: "option" })).toBeVisible()
  }
})

export const NotFilledIn = meta.story({
  play: async ({ canvas }) => {
    await send(canvas)
    await waitFor(() => expect(field(canvas, "Your name")).toHaveAccessibleDescription("Enter your name"))
    await expect(field(canvas, "Your name")).toHaveFocus()
    await expect(field(canvas, "Email")).toHaveAccessibleDescription("Enter a valid email address")
    await expect(field(canvas, "Message")).toHaveAccessibleDescription("Write your message")
    // The company can stay empty.
    await expect(field(canvas, "Company")).not.toBeInvalid()

    // An address that isn't one is still caught once the rest is filled in.
    await userEvent.type(field(canvas, "Your name"), "Dana Whitfield")
    await userEvent.type(field(canvas, "Email"), "dana at example")
    await userEvent.type(field(canvas, "Message"), "Hello")
    await send(canvas)
    await waitFor(() => expect(field(canvas, "Your name")).not.toBeInvalid())
    await expect(field(canvas, "Email")).toBeInvalid()
    await expect(received).not.toHaveBeenCalled()
  }
})

export const Sent = meta.story({
  play: async ({ canvas }) => {
    await userEvent.selectOptions(canvas.getByRole("combobox"), "Support")
    await fill(canvas)
    await send(canvas)
    await expect(await canvas.findByRole("button", { name: "Sending" })).toBeDisabled()

    // The page turns orange, and focus moves to what it says.
    const sent = await canvas.findByRole("heading", { name: "Message sent." })
    await waitFor(() => expect(sent).toHaveFocus())
    await expect(canvas.getByText("We’ll reply to dana@example.com.")).toBeVisible()
    // The topic goes in English, the address trimmed and lowercased, and the field for bots empty.
    await expect(received).toHaveBeenCalledOnce()
    await expect(received).toHaveBeenCalledWith({
      topic: "Support",
      name: "Dana Whitfield",
      email: "dana@example.com",
      company: "Harbor Goods",
      message: "Could we see a walkthrough for our team?",
      website: ""
    })

    // Sending another brings back an empty form, with focus on its first field.
    await userEvent.click(canvas.getByRole("button", { name: "Send another" }))
    await waitFor(() => expect(canvas.getByRole("combobox")).toHaveFocus())
    await expect(canvas.getByRole("combobox")).toHaveDisplayValue("Early access")
    for (const name of ["Your name", "Company", "Email", "Message"]) {
      await expect(field(canvas, name)).toHaveValue("")
    }

    // And it sends again.
    await fill(canvas)
    await send(canvas)
    await expect(await canvas.findByRole("heading", { name: "Message sent." })).toBeVisible()
    await expect(received).toHaveBeenLastCalledWith(expect.objectContaining({ topic: "Early access" }))
  }
})

// The endpoint's own reason shows, and the message stays to send again.
export const Refused = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.post("/api/contact", () =>
        HttpResponse.json({ error: "Too many messages. Try again in an hour." }, { status: 429 })
      )
    )
  },
  play: async ({ canvas }) => {
    await fill(canvas)
    await send(canvas)
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Too many messages. Try again in an hour.")
    await expect(field(canvas, "Message")).toHaveValue("Could we see a walkthrough for our team?")
    await expect(canvas.getByRole("button", { name: "Send message" })).toBeEnabled()
  }
})

// Without an answer at all, it says so in the visitor's words.
export const Offline = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.post("/api/contact", () => HttpResponse.error()))
  },
  play: async ({ canvas }) => {
    await fill(canvas)
    await send(canvas)
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Couldn’t send your message. Try again in a moment."
    )
  }
})

export const Translated = meta.story({
  globals: { locale: "es-MX" },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Enviar mensaje" }))
    await expect(await canvas.findByText("Ingresa tu nombre")).toBeVisible()
    await expect(canvas.getByText("Escribe tu mensaje")).toBeVisible()
  }
})
