import { useEffect, useRef, useSyncExternalStore } from "react"
import { useTranslations } from "use-intl"
import { answerCookies, cookieChoice, countVisit, pauseAnalytics, subscribeToCookieChoice } from "@/lib/analytics"
import { cn } from "@/lib/utils"
import { SiteLink, type SitePage } from "./site-links"
import { cta, focusLine } from "./site-styles"

const answers = ["decline", "accept"] as const

// Asks before Google Analytics sets cookies, on a packing label in the page's corner. "Cookie settings" in the footer
// opens it again to change the answer.
export function CookieBanner({ page, reopened, onClose }: { page: SitePage; reopened: boolean; onClose: () => void }) {
  const t = useTranslations("marketing.cookies")
  const legal = useTranslations("legal")
  const choice = useSyncExternalStore(subscribeToCookieChoice, cookieChoice, () => "off" as const)
  const banner = useRef<HTMLElement>(null)
  useEffect(() => {
    if (choice !== "accepted") {
      return undefined
    }
    countVisit()
    return pauseAnalytics
  }, [choice])
  useEffect(() => {
    if (reopened) {
      banner.current?.focus()
    }
  }, [reopened])
  if (choice !== "ask" && !reopened) {
    return null
  }
  return (
    <section
      ref={banner}
      aria-labelledby="cookie-banner-title"
      tabIndex={-1}
      className={cn(
        "fixed start-6 bottom-6 z-40 w-[420px] overflow-hidden rounded-2xl border border-[#d3d8db] bg-white shadow-[0_18px_44px_-10px_rgb(23_24_26/0.3)] outline-none max-[861px]:inset-x-3 max-[861px]:bottom-3 max-[861px]:w-auto",
        // The contents of a legal page stay in that corner, where the banner would cover their last links.
        page === "legal" && "lg:start-auto lg:end-6"
      )}
    >
      <div className="px-5 pt-5 pb-4">
        <h2
          id="cookie-banner-title"
          className="text-xl leading-snug font-medium tracking-[-0.02em] urdu:tracking-normal"
        >
          {t("title")}
        </h2>
        <p className="mt-1.5 text-base text-(--soft)">{t("text")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5 border-t border-dashed border-[#a9aeb3] bg-(--steel) px-5 py-3.5">
        <SiteLink
          from={page}
          to="privacy"
          className={cn("me-auto rounded-lg py-2 text-base underline underline-offset-4", focusLine)}
        >
          {legal("privacy.title")}
        </SiteLink>
        {/* Together, so where a long language needs a second row, neither answer is left on its own. */}
        <div className="flex gap-2.5">
          {answers.map((answer) => (
            <button
              key={answer}
              type="button"
              className={cn(cta, "min-h-11 px-4")}
              onClick={() => {
                answerCookies(answer === "accept" ? "accepted" : "declined")
                onClose()
              }}
            >
              {t(answer)}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
