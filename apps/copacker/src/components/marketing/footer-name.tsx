import { useReducedMotion } from "@mantine/hooks"
import { useEffect, useState } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import type { Tally } from "./footer-letters"
import { packedMark, wordmark } from "./packed"
import { Wordmark } from "./parts"
import { cta } from "./site-styles"
import { useScene } from "./use-scene"

// The last card on every page: its links, over the name in solid letters that can be picked up and packed into a carton
// (./footer-letters). A browser that can't draw them gets the name on its own.
export function FooterName({ children }: { children: React.ReactNode }) {
  const t = useTranslations("marketing.site.footer")
  const still = useReducedMotion()
  const [tally, setTally] = useState<Tally>({ packed: 0 })
  const { ref, scene, plain } = useScene(
    async (canvas, signal, fail) => {
      const { createLetters } = await import("./footer-letters")
      return createLetters(canvas, { wordmark: wordmark.path, mark: packedMark.path, onTally: setTally }, signal, fail)
    },
    { margin: "120% 0px" }
  )

  useEffect(() => {
    if (still) {
      scene?.settle()
    }
  }, [scene, still])

  useEffect(() => {
    const card = ref.current?.parentElement
    if (!scene || !card) {
      return
    }
    const sizes = new ResizeObserver(() =>
      scene.resize(card.clientWidth, card.clientHeight, card.clientWidth < 700 ? 40 : 60)
    )
    sizes.observe(card)
    const seen = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1)
        scene.see(entry?.isIntersecting ?? false)
        if ((entry?.intersectionRatio ?? 0) > 0.4) {
          scene.start()
        }
      },
      { threshold: [0, 0.2, 0.41, 0.6] }
    )
    seen.observe(card)
    return () => {
      sizes.disconnect()
      seen.disconnect()
    }
  }, [scene, ref])

  const { packed, seconds } = scene ? tally : { packed: 0 }
  return (
    <div
      className={cn(
        "relative isolate flow-root overflow-hidden rounded-(--r) bg-[#e9ecee] pb-(--under) [--under:calc(9.5vw+112px)]",
        plain ? "max-[861px]:[--under:calc(14vw+52px)]" : "max-[717px]:[--under:calc(24vw+84px)]"
      )}
    >
      <canvas
        ref={ref}
        aria-hidden
        className={cn("absolute inset-0 -z-1 size-full select-none", !scene && "opacity-0")}
      />
      {children}
      <div className="absolute end-(--inset) top-[calc(clamp(40px,4.4vw,64px)+44px)] flex items-center gap-3.5 font-medium max-[1081px]:start-[calc(var(--inset)+(100%-2*var(--inset)+32px)*2/3)] max-[1081px]:top-[190px] max-[1081px]:flex-wrap max-[1081px]:gap-y-1 max-[861px]:start-[calc(50%+16px)] max-[861px]:end-3.5 max-[861px]:top-auto max-[861px]:bottom-[calc(var(--under)+64px)] max-[861px]:h-[155px] max-[861px]:flex-col max-[861px]:flex-nowrap max-[861px]:items-start max-[861px]:gap-2">
        <output>
          {seconds === undefined
            ? packed > 0 && t("packed", { count: packed, total: 8 })
            : t("packedIn", { count: seconds })}
        </output>
        {seconds === undefined ? null : (
          <button type="button" onClick={() => scene?.unpack()} className={cta}>
            {t("unpack")}
          </button>
        )}
      </div>
      {scene ? null : (
        <div aria-hidden className="absolute inset-x-(--inset) bottom-0">
          <Wordmark className="h-auto w-full" />
        </div>
      )}
    </div>
  )
}
