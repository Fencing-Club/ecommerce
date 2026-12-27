import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useRef, useState } from "react"
import { FormProvider, useForm, useWatch } from "react-hook-form"
import { useTranslations } from "use-intl"
import type { z } from "zod"
import { useFormErrorMap } from "@/hooks/use-error-text"
import { contactSchema } from "@/lib/contact"
import { cn } from "@/lib/utils"
import { ContactForm, type ContactValues, topicKeys } from "./contact-form"
import { ContactLabel } from "./contact-label"
import { Site } from "./site"
import { cta, ctaLight, heading } from "./site-styles"

const blank = { topic: "Early access", name: "", email: "", company: "", message: "" } as const

// Wipes across the whole page once the message is sent, and takes the focus so what it says is read out.
function Sent({ email, onAnother }: { email: string; onAnother: () => void }) {
  const t = useTranslations("marketing.contact.form")
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    scrollTo({ top: 0, behavior: "instant" })
    title.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div className="absolute inset-x-(--gap) top-18 bottom-(--gap) z-2 isolate overflow-clip rounded-(--r) bg-(--orange) px-(--inset) pt-[max(48px,9vh)] text-white [--focus:white] [clip-path:inset(0_round_var(--r))] motion-safe:transition-[clip-path] motion-safe:delay-[420ms] motion-safe:duration-900 motion-safe:ease-(--snap) motion-safe:starting:[clip-path:inset(0_0_0_100%_round_var(--r))] max-[861px]:top-16 max-[861px]:px-5 max-[861px]:pt-10 motion-safe:rtl:starting:[clip-path:inset(0_100%_0_0_round_var(--r))]">
      <img
        src="/marketing/sent.webp"
        width={2560}
        height={1600}
        alt=""
        className="absolute inset-0 -z-1 size-full object-cover object-[50%_60%] max-[861px]:inset-auto max-[861px]:bottom-0 max-[861px]:-left-[100vw] max-[861px]:h-auto max-[861px]:w-[212vw] max-[861px]:max-w-none max-[861px]:[mask-image:linear-gradient(transparent,#000_30%)]"
      />
      <h2
        ref={title}
        tabIndex={-1}
        className={cn(
          heading,
          "text-[min(6.7vw,13.4vh)] leading-[1.06] tracking-[-0.055em] outline-none max-[861px]:text-[12.2vw]"
        )}
      >
        {t("sent")}
      </h2>
      <p className="mt-5 mb-7 w-[min(40vw,22em)] text-[clamp(24px,1.75vw,28px)] leading-[1.32] font-medium tracking-[-0.02em] [overflow-wrap:anywhere] max-[861px]:w-auto">
        {t("writeBack", { email })}
      </p>
      <button type="button" onClick={onAnother} className={cn(cta, ctaLight)}>
        {t("another")}
      </button>
    </div>
  )
}

// The contact page: a form that fills in a carton's shipping label as it's typed. Sending it takes the carton away.
export function Contact() {
  const t = useTranslations("marketing.contact")
  const formErrorMap = useFormErrorMap()
  const form = useForm<ContactValues, unknown, z.output<typeof contactSchema>>({
    resolver: zodResolver(contactSchema, { error: formErrorMap }),
    defaultValues: blank
  })
  const { topic = blank.topic, ...from } = useWatch({ control: form.control })
  // The address it was sent from, once it is.
  const [sent, setSent] = useState<string | null>(null)
  // Sending another starts on fresh fields, with focus on the first rather than dropped to the page.
  const [round, setRound] = useState(0)
  useEffect(() => {
    if (round) {
      form.setFocus("topic")
    }
  }, [round, form])
  const submit = form.handleSubmit(async (values, event) => {
    const website = event?.target instanceof HTMLFormElement ? new FormData(event.target).get("website") : ""
    const response = await fetch("/api/contact", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...values, website })
    }).catch(() => null)
    if (response?.ok) {
      setSent(values.email)
      return
    }
    const body: unknown = await response?.json().catch(() => null)
    form.setError("root.server", {
      message:
        typeof body === "object" && body && "error" in body && typeof body.error === "string"
          ? body.error
          : t("form.failed")
    })
  })
  return (
    <Site page="contact">
      <main
        id="main-content"
        className={cn(
          "relative grid min-h-svh grid-cols-[1fr_minmax(440px,calc(548px+var(--inset)))] overflow-clip px-(--gap) pt-18 pb-(--gap) max-[861px]:grid-cols-[minmax(0,1fr)] max-[861px]:pt-16",
          sent && "max-[861px]:h-svh"
        )}
      >
        <ContactLabel from={from} topic={t(`form.topics.${topicKeys[topic]}`)} leaving={sent !== null} />
        <div
          inert={sent !== null}
          className="py-12 ps-[clamp(24px,3.6vw,52px)] pe-(--inset) max-[861px]:px-3.5 max-[861px]:pt-9"
        >
          <h1 className={cn(heading, "text-[clamp(38px,3.4vw,50px)] leading-[1.06]")}>{t("title")}</h1>
          <p className="mt-4 mb-[30px] max-w-[42ch] text-pretty text-(--soft)">{t("text")}</p>
          <FormProvider {...form}>
            <ContactForm key={round} onSubmit={submit} />
          </FormProvider>
        </div>
        {sent && (
          <Sent
            email={sent}
            onAnother={() => {
              form.reset(blank)
              setSent(null)
              setRound(round + 1)
            }}
          />
        )}
      </main>
    </Site>
  )
}
