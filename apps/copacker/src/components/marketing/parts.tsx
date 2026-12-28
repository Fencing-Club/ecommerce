import { Suspense } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { productName } from "./demo"
import { packedMark, wordmark } from "./packed"
import { focusLine, sectionTitle } from "./site-styles"

// The small pieces the marketing pages are built from.

export function Wordmark({ className }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${wordmark.width} ${wordmark.height}`} aria-hidden className={className}>
      <path fill="currentColor" d={wordmark.path} />
    </svg>
  )
}

export function PackedMark({ className }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${packedMark.width} ${packedMark.height}`} aria-hidden className={className}>
      <path fill="currentColor" d={packedMark.path} />
    </svg>
  )
}

// A part of the page below its first view. React starts it by itself, so no one task holds the page up, and the browser
// lays it out and paints it only as it comes near the screen. Until then it takes up `tall`, about its height in pixels
// on a phone and then on a wider screen, and from then on its own.
export function Below({ tall: [phone, wide], children }: { tall: [number, number]; children: React.ReactNode }) {
  return (
    <Suspense>
      <div
        data-below=""
        style={{ "--phone": `${phone}px`, "--wide": `${wide}px` }}
        className="[contain-intrinsic-block-size:auto_var(--wide)] [content-visibility:auto] max-[861px]:[contain-intrinsic-block-size:auto_var(--phone)]"
      >
        {children}
      </div>
    </Suspense>
  )
}

// What a section is about, its heading and its words, one under the other. The heading takes `${id}-title`, for the
// section's aria-labelledby.
export function Say({
  id,
  topic,
  title,
  text,
  size = "full",
  tone = "light",
  className
}: {
  id: string
  topic?: string
  title: string
  text: string[]
  size?: "full" | "half"
  tone?: "light" | "dark"
  className?: string
}) {
  return (
    <div className={className}>
      {topic && (
        <p className={cn("mb-3 text-base font-medium", tone === "dark" ? "text-[#b6bac0]" : "text-(--soft)")}>
          {topic}
        </p>
      )}
      <h2
        id={`${id}-title`}
        className={cn(sectionTitle, size === "half" && "text-[clamp(28px,2.6vw,38px)] leading-[1.06]")}
      >
        {title}
      </h2>
      {text.map((words, index) => (
        <p
          key={words}
          className={cn(
            "max-w-[34em] text-[18px] text-pretty",
            tone === "dark" ? "text-[#d3d6da]" : "text-(--soft)",
            index ? "mt-3" : "mt-[18px]",
            size === "half" && "text-[17px]"
          )}
        >
          {words}
        </p>
      ))}
    </div>
  )
}

const chipTones = {
  new: "bg-[#fde7df] text-[#9c2f10]",
  good: "bg-[#dcf0e2] text-[#14552f]",
  calm: "bg-(--mid) text-(--ink)"
}
export type ChipTone = keyof typeof chipTones

// Where something stands: orange for new, green for good, gray for on its way.
export function Chip({ tone = "new", className, ...props }: { tone?: ChipTone } & React.ComponentPropsWithRef<"span">) {
  return (
    <span
      className={cn(
        "inline-block rounded-lg px-2.5 py-[3px] text-[14.5px] leading-[1.45] font-medium whitespace-nowrap",
        chipTones[tone],
        className
      )}
      {...props}
    />
  )
}

export function Tick({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("size-[18px] flex-none rounded-[5px] bg-[#1c7c43] text-white", className)}>
      <svg viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2.2" className="size-full">
        <path d="m6 11.4 3.4 3.4L16 8" />
      </svg>
    </span>
  )
}

export type TickedRow = { label: string; note?: string }

// Rows ticked off, each with what it says on the end. A row knows its place as --row, for ticks that come in one after
// another.
export function Ticks({
  rows,
  className,
  rowClassName,
  tickClassName,
  noteClassName
}: {
  rows: TickedRow[]
  className?: string
  rowClassName?: string
  tickClassName?: string
  noteClassName?: string
}) {
  return (
    <ul className={cn("grid grid-cols-[minmax(0,1fr)] gap-2.5", className)}>
      {rows.map(({ label, note }, index) => (
        <li key={label} style={{ "--row": index }} className={cn("flex items-center gap-2.5", rowClassName)}>
          <Tick className={tickClassName} />
          <span className="min-w-0 wrap-break-word">{label}</span>
          {note && (
            <small
              className={cn(
                "ms-auto text-end text-[15px] whitespace-nowrap text-(--soft) max-[351px]:whitespace-normal",
                noteClassName
              )}
            >
              {note}
            </small>
          )}
        </li>
      ))}
    </ul>
  )
}

// Names and their values, a line each.
export function Facts({
  rows,
  strongLast,
  className
}: {
  rows: [string, string][]
  strongLast?: boolean
  className?: string
}) {
  return (
    <dl className={cn("grid gap-2", className)}>
      {rows.map(([name, value], index) => {
        const strong = strongLast && index === rows.length - 1
        return (
          <div key={name} className="flex justify-between gap-3">
            <dt className={strong ? "font-medium" : "text-(--soft)"}>{name}</dt>
            <dd className="text-end font-medium tabular-nums">{value}</dd>
          </div>
        )
      })}
    </dl>
  )
}

// The product every example is about: its photo, its name, a detail, and a price or total on the end.
export function ProductLine({ detail, end, className }: { detail: string; end?: string; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <img
        src="/marketing/ridge.webp"
        width={328}
        height={385}
        alt=""
        loading="lazy"
        // Its corners are rounded in the file: rounding a photo here is one of the slowest things a first view can draw.
        className="h-[54px] w-[46px] flex-none"
      />
      <p>
        <span className="block font-medium">{productName}</span>
        <span className="block text-[15px] text-(--soft)">{detail}</span>
      </p>
      {end && <span className="ms-auto font-medium">{end}</span>}
    </div>
  )
}

// From one place to another.
export function Arrow({ className }: { className?: string }) {
  const t = useTranslations("marketing.demo")
  return (
    <svg viewBox="0 0 24 24" role="img" aria-label={t("to")} className={cn("flex-none rtl:-scale-x-100", className)}>
      <path fill="none" stroke="currentColor" strokeWidth="2" d="M4 12h15m-6-6 6 6-6 6" />
    </svg>
  )
}

export function PlayGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={className}>
      <path fill="currentColor" d="M4 2.5v11l9-5.5z" />
    </svg>
  )
}

export function PauseGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={className}>
      <path fill="currentColor" d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" />
    </svg>
  )
}

// Stops and starts a picture that moves by itself.
export function HoldButton({ held, onToggle, className }: { held: boolean; onToggle: () => void; className?: string }) {
  const t = useTranslations("marketing.motion")
  const Glyph = held ? PlayGlyph : PauseGlyph
  return (
    <button
      type="button"
      aria-label={held ? t("play") : t("pause")}
      onClick={onToggle}
      className={cn(
        "grid size-11 place-items-center rounded-xl hover:bg-(--mid) motion-reduce:hidden",
        focusLine,
        className
      )}
    >
      <Glyph className="size-4" />
    </button>
  )
}
