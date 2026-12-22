import { Check } from "lucide-react"
import type { CSSProperties, ReactNode } from "react"
import { clamp, easeIn, easeOut, easeOutHard, mixed, span, spring } from "../motion"
import { brand, font } from "../theme"
import type { Timed } from "./type"

// Pieces of the app, drawn large enough to read in a small player.

export const Card = ({ t, from, to, children, style }: Timed & { children: ReactNode; style?: CSSProperties }) => {
  if (t < from || t >= to) {
    return null
  }
  const x = easeOutHard(span(t, from, from + 0.7))
  const out = easeIn(span(t, to - 0.26, to))
  return (
    <div
      style={{
        position: "absolute",
        fontFamily: font.sans,
        fontSize: 32,
        fontWeight: 500,
        letterSpacing: "-0.015em",
        color: brand.ink,
        background: "#ffffff",
        borderRadius: 32,
        padding: "30px 38px",
        boxShadow: "0 0 0 1px rgb(60 40 20 / 0.07), 0 6px 14px rgb(60 40 20 / 0.07), 0 36px 80px rgb(60 40 20 / 0.2)",
        opacity: Math.min(1, x * 1.6) * (1 - out),
        transform: `translateY(${(1 - x) * 90 - out * 40}px) scale(${mixed(0.94, 1, x)})`,
        ...style
      }}
    >
      {children}
    </div>
  )
}

export const quiet = "#77706a"

// A circle that turns green and gets its check when a step is done.
export const Tick = ({ t, at, size = 46 }: { t: number; at: number; size?: number }) => {
  const x = spring(t, at, 0.5, 18)
  const drawn = easeOut(span(t, at + 0.05, at + 0.28))
  return (
    <span
      style={{
        position: "relative",
        display: "grid",
        placeItems: "center",
        width: size,
        height: size,
        flex: "none",
        borderRadius: 999,
        boxShadow: "inset 0 0 0 3px #e2dbd1"
      }}
    >
      <span
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: 999,
          background: brand.success,
          transform: `scale(${clamp(x, 0, 1.2)})`
        }}
      />
      <Check
        size={size * 0.62}
        strokeWidth={3.4}
        color="#ffffff"
        style={{ position: "relative", clipPath: `inset(0 ${(1 - drawn) * 100}% 0 0)` }}
      />
    </span>
  )
}

// One step after another, each checked off as it happens.
export const Steps = ({
  t,
  steps,
  gap = 22,
  size
}: {
  t: number
  steps: readonly { at: number; text: ReactNode; detail?: ReactNode }[]
  gap?: number
  size?: number
}) => (
  <div style={{ display: "grid", gap }}>
    {steps.map(({ at, text, detail }, i) => {
      const done = easeOut(span(t, at, at + 0.3))
      return (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <Tick t={t} at={at} size={size} />
          <div>
            <div
              style={{
                color: `color-mix(in oklab, ${brand.ink} ${mixed(42, 100, done)}%, #ffffff)`,
                whiteSpace: "nowrap"
              }}
            >
              {text}
            </div>
            {detail && <div style={{ fontSize: 26, color: quiet, whiteSpace: "nowrap", opacity: done }}>{detail}</div>}
          </div>
        </div>
      )
    })}
  </div>
)

// A big figure and what it counts.
export const Figure = ({
  value,
  label,
  color = brand.ink,
  size = 92
}: {
  value: string
  label: string
  color?: string
  size?: number
}) => (
  <div>
    <div
      style={{
        fontSize: size,
        fontWeight: 600,
        lineHeight: 1,
        letterSpacing: "-0.045em",
        fontVariantNumeric: "tabular-nums",
        color
      }}
    >
      {value}
    </div>
    <div style={{ marginTop: 10, fontSize: 30, color: quiet }}>{label}</div>
  </div>
)
