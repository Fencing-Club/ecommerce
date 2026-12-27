import { useId } from "react"
import type { FieldPath } from "react-hook-form"
import { useFormContext, useFormState } from "react-hook-form"
import { useTranslations } from "use-intl"
import type { z } from "zod"
import { useMessageText } from "@/hooks/use-error-text"
import { type ContactTopic, type contactSchema, contactTopics } from "@/lib/contact"
import { cn } from "@/lib/utils"
import { cta, field, select } from "./site-styles"

export type ContactValues = z.input<typeof contactSchema>

// A topic is sent in English and shown in the visitor's language, from marketing.contact.form.topics.
export const topicKeys = {
  "Early access": "earlyAccess",
  "A walkthrough": "walkthrough",
  Support: "support",
  Partnerships: "partnerships",
  Press: "press",
  "Something else": "other"
} as const satisfies Record<ContactTopic, string>

// A labeled field of the form around it, with what's wrong with it underneath.
function Field({
  name,
  label,
  children
}: {
  name: FieldPath<ContactValues>
  label: string
  children: (props: {
    id: string
    "aria-invalid": boolean | undefined
    "aria-describedby": string | undefined
  }) => React.ReactNode
}) {
  const id = useId()
  const { control } = useFormContext<ContactValues>()
  const { errors } = useFormState({ control, name })
  const text = useMessageText()
  const problem = errors[name]?.message
  return (
    <div className="mb-[18px]">
      <label htmlFor={id} className="mb-2 block text-base font-medium">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": problem ? true : undefined,
        "aria-describedby": problem ? `${id}-problem` : undefined
      })}
      {problem && (
        <p id={`${id}-problem`} className="mt-1.5 text-base font-medium text-[#b3200a]">
          {text(problem)}
        </p>
      )}
    </div>
  )
}

// The contact page's fields, for the form in ./contact.
export function ContactForm({ onSubmit }: { onSubmit: React.FormEventHandler<HTMLFormElement> }) {
  const t = useTranslations("marketing.contact.form")
  const { control, register } = useFormContext<ContactValues>()
  const { errors, isSubmitting } = useFormState({ control })
  const problem = errors.root?.server?.message
  return (
    <form onSubmit={onSubmit} noValidate>
      <Field name="topic" label={t("topic")}>
        {(props) => (
          <select {...props} {...register("topic")} className={cn(field, select)}>
            {contactTopics.map((topic) => (
              <option key={topic} value={topic}>
                {t(`topics.${topicKeys[topic]}`)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-x-4 max-[861px]:grid-cols-1">
        <Field name="name" label={t("name")}>
          {(props) => (
            <input {...props} {...register("name")} autoComplete="name" maxLength={120} required className={field} />
          )}
        </Field>
        <Field name="company" label={t("company")}>
          {(props) => (
            <input {...props} {...register("company")} autoComplete="organization" maxLength={120} className={field} />
          )}
        </Field>
      </div>
      <Field name="email" label={t("email")}>
        {(props) => (
          <input {...props} {...register("email")} type="email" autoComplete="email" required className={field} />
        )}
      </Field>
      <Field name="message" label={t("message")}>
        {(props) => (
          <textarea
            {...props}
            {...register("message")}
            rows={4}
            required
            className={cn(field, "block min-h-[116px] resize-y")}
          />
        )}
      </Field>
      {/* A field people never see, for telling bots apart. */}
      <input
        name="website"
        type="text"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="absolute -left-[9999px] size-px opacity-0"
      />
      <button type="submit" disabled={isSubmitting} className={cn(cta, "mt-2")}>
        {isSubmitting ? t("sending") : t("send")}
      </button>
      {problem && (
        <p role="alert" className="mt-4 text-base font-medium text-[#b3200a]">
          {problem}
        </p>
      )}
    </form>
  )
}
