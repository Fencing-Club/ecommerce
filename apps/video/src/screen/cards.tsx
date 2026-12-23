import type { CSSProperties, ReactNode } from "react"
import { easeIn, easeOutHard, mixed, span } from "../motion"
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
    <div
      style={{ marginTop: 14, fontSize: 56, fontWeight: 500, lineHeight: 1.1, letterSpacing: "-0.02em", color: quiet }}
    >
      {label}
    </div>
  </div>
)
