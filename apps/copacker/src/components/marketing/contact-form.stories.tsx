import { FormProvider, useForm } from "react-hook-form"
import { expect, fn, userEvent } from "storybook/test"
import preview from "#.storybook/preview"
import { cn } from "@/lib/utils"
import { ContactForm, type ContactValues } from "./contact-form"
import { frame } from "./site-styles"

const sent = fn()

// The fields on their own. What sending them does, and what's wrong with them, are in Contact's stories.
const meta = preview.meta({
  title: "Components/Marketing/Contact form",
  component: ContactForm,
  args: { onSubmit: sent },
  render: function Render() {
    const form = useForm<ContactValues>({
      defaultValues: { topic: "Early access", name: "", email: "", company: "", message: "" }
    })
    return (
      <FormProvider {...form}>
        <ContactForm onSubmit={form.handleSubmit((values) => sent(values))} />
      </FormProvider>
    )
  },
  decorators: [
    (Story) => (
      <div className={cn(frame, "max-w-xl p-6")}>
        <Story />
      </div>
    )
  ]
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    const topic = canvas.getByRole("combobox", { name: "What’s this about?" })
    await expect(topic).toHaveDisplayValue("Early access")
    await userEvent.selectOptions(topic, "Support")
    await userEvent.type(canvas.getByRole("textbox", { name: "Your name" }), "Dana Whitfield")
    await userEvent.type(canvas.getByRole("textbox", { name: "Company" }), "Harbor Goods")
    await userEvent.type(canvas.getByRole("textbox", { name: "Email" }), "dana@example.com")
    await userEvent.type(canvas.getByRole("textbox", { name: "Message" }), "Could we see a walkthrough?")
    await userEvent.click(canvas.getByRole("button", { name: "Send message" }))
    await expect(sent).toHaveBeenCalledWith({
      topic: "Support",
      name: "Dana Whitfield",
      company: "Harbor Goods",
      email: "dana@example.com",
      message: "Could we see a walkthrough?"
    })
  }
})

// A topic shows in the visitor's language, and is sent in English for whoever reads it at Copacker.
export const Translated = meta.story({
  globals: { locale: "es-MX" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox")).toHaveDisplayValue("Acceso anticipado")
    await expect(canvas.getByRole("combobox")).toHaveValue("Early access")
  }
})
