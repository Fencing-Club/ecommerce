import { useEffect, useRef } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { Barcode } from "./barcode"
import { layFlat } from "./lay-flat"

// The contact page's picture: a carton on its way to Copacker, whose blank label fills in as the form does.

// The label's corners, as shares of the picture's width and height, clockwise from its top left.
const corners = [
  [0.467, 0.47746],
  [0.68458, 0.43744],
  [0.67874, 0.66962],
  [0.46811, 0.72287]
] as const
// The label is set this wide and tall, then scaled by --unit to the size it shows at, so its small type stays sharp.
const size = { width: 720, height: 480 }

const row = "grid grid-cols-[calc(104px*var(--unit))_1fr] items-baseline"
const name = "text-[calc(23px*var(--unit))] leading-normal text-[#6a625c]"
const strong = "min-h-[1.16em] truncate font-medium tracking-[-0.04em]"
const small = "col-start-2 min-h-[1.32em] truncate text-[calc(24px*var(--unit))] leading-[1.32]"

export function ContactLabel({
  from,
  topic,
  leaving
}: {
  from: { name?: string; company?: string; email?: string }
  topic: string
  // The carton has set off, out of the picture.
  leaving: boolean
}) {
  const t = useTranslations("marketing.contact.label")
  const label = useRef<HTMLDivElement>(null)
  const picture = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const element = label.current
    const image = picture.current
    if (!element || !image) {
      return
    }
    const fit = () => {
      const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = image
      const unit = ((corners[1][0] - corners[0][0]) * width) / size.width
      const [a, b, c, d] = corners.map(([x, y]) => [left + x * width, top + y * height] as const)
      if (a && b && c && d && unit > 0) {
        element.style.setProperty("--unit", String(unit))
        element.style.transform = layFlat(size.width * unit, size.height * unit, [a, b, c, d])
        element.style.visibility = "visible"
      }
    }
    fit()
    const sizes = new ResizeObserver(fit)
    sizes.observe(image)
    if (image.parentElement) {
      sizes.observe(image.parentElement)
    }
    return () => sizes.disconnect()
  }, [])
  const away = cn(
    "transition-[translate] duration-1000 ease-(--snap)",
    leaving && "-translate-x-[130vw] rtl:translate-x-[130vw]"
  )
  return (
    <div
      aria-hidden
      className="[container-type:size] relative min-h-[560px] overflow-clip rounded-(--r) bg-(--orange) max-[861px]:h-[340px] max-[861px]:min-h-0"
    >
      {/* Large enough to fill the frame, with the carton in the middle of it. */}
      <img
        ref={picture}
        src="/marketing/contact.webp"
        width={2400}
        height={1500}
        alt=""
        fetchPriority="high"
        className={cn(
          "absolute top-[min(0px,max(100cqh-var(--tall),var(--middle)-var(--tall)*0.52))] left-[calc(50cqw-var(--wide)*0.525)] h-(--tall) w-(--wide) max-w-none [--middle:50cqh] [--tall:calc(var(--wide)/1.6)] [--wide:max(172cqw,160cqh)] max-[861px]:[--middle:60cqh] max-[861px]:[--wide:max(205cqw,160cqh)]",
          away
        )}
      />
      <div
        ref={label}
        className={cn(
          "invisible absolute top-0 left-0 flex h-[calc(480px*var(--unit))] w-[calc(720px*var(--unit))] origin-top-left flex-col px-[calc(42px*var(--unit))] py-[calc(38px*var(--unit))] text-[#211d1a] mix-blend-multiply [--unit:1]",
          away
        )}
      >
        <p className={row}>
          <span className={name}>{t("to")}</span>
          <span className={cn(strong, "text-[calc(42px*var(--unit))] leading-[1.16]")}>Copacker</span>
        </p>
        <p className={cn(row, "mt-[calc(16px*var(--unit))]")}>
          <span className={name}>{t("from")}</span>
          <span className={cn(strong, "text-[calc(42px*var(--unit))] leading-[1.16]")}>{from.name}</span>
          <span className={small}>{from.company}</span>
          <span className={small}>{from.email}</span>
        </p>
        <p className={cn(row, "mt-[calc(16px*var(--unit))]")}>
          <span className={name}>{t("about")}</span>
          <span className={cn(strong, "text-[calc(32px*var(--unit))] leading-[1.16]")}>{topic}</span>
        </p>
        <Barcode width={330} seed={1042} className="mt-auto h-[calc(84px*var(--unit))] w-full" />
      </div>
    </div>
  )
}
