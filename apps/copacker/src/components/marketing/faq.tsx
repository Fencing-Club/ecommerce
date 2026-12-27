import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { SiteLink, type SitePage } from "./site-links"
import { focusLine, sectionTitle } from "./site-styles"

export type Question = { question: string; answer: string }

// The questions people ask first, one open at a time.
export function Faq({ page, title, questions }: { page: SitePage; title: string; questions: Question[] }) {
  const t = useTranslations("marketing.faq")
  return (
    <section
      id="questions"
      aria-labelledby="questions-title"
      className="grid scroll-mt-18 grid-cols-[5fr_7fr] gap-x-(--gap) gap-y-8 px-(--pad) py-(--space) max-[861px]:scroll-mt-16 max-[861px]:grid-cols-[minmax(0,1fr)]"
    >
      <div>
        <h2 id="questions-title" className={sectionTitle}>
          {title}
        </h2>
        <p className="pt-[18px]">
          <SiteLink
            from={page}
            to="contact"
            className={cn("rounded-lg underline underline-offset-[0.18em]", focusLine)}
          >
            {t("ask")}
          </SiteLink>
        </p>
      </div>
      <div className="grid content-start gap-(--gap)">
        {questions.map(({ question, answer }, index) => (
          <details key={question} name="questions" open={index === 0} className="group rounded-[14px] bg-(--steel)">
            <summary
              className={cn(
                "flex cursor-pointer list-none items-center justify-between gap-6 rounded-[14px] px-[22px] py-[17px] text-[18px] leading-[1.35] font-medium tracking-[-0.015em] hover:bg-[#e9edee] [&::-webkit-details-marker]:hidden",
                focusLine,
                "focus-visible:-outline-offset-3"
              )}
            >
              {question}
              <span
                aria-hidden
                className="relative size-4 flex-none before:absolute before:inset-x-0 before:inset-y-[7px] before:rounded-[1px] before:bg-current after:absolute after:inset-x-0 after:inset-y-[7px] after:rotate-90 after:rounded-[1px] after:bg-current after:transition-transform after:duration-300 after:ease-(--out) group-open:after:rotate-0 motion-reduce:after:transition-none"
              />
            </summary>
            <p className="max-w-[60ch] ps-[22px] pe-16 pb-[22px] text-pretty text-(--soft) max-[861px]:pe-[22px]">
              {answer}
            </p>
          </details>
        ))}
      </div>
    </section>
  )
}
