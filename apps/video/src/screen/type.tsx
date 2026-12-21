import type { CSSProperties, ReactNode } from "react"
import { easeIn, easeOutHard, span } from "../motion"
import { font } from "../theme"

// The film's words. Lines rise into place word by word from behind an edge, and lift away together.

export type Timed = { t: number; from: number; to: number }

const leaving = 0.28
export const Rise = ({
  t,
  at,
  children,
  style
}: {
  t: number
  at: number
  children: ReactNode
  style?: CSSProperties
}) => {
  const x = easeOutHard(span(t, at, at + 0.75))
  return (
    <span
      style={{
        display: "inline-block",
        overflow: "hidden",
        padding: "0.08em 0.06em 0.2em",
        margin: "-0.08em -0.06em -0.2em",
        ...style
      }}
    >
      <span style={{ display: "inline-block", transform: `translateY(${(1 - x) * 118}%)` }}>{children}</span>
    </span>
  )
}

export const Headline = ({
  t,
  from,
  to,
  lines,
  size = 118,
  color,
  align = "left",
  style,
  step = 0.055,
  at
}: Timed & {
  lines: readonly string[]
  size?: number
  color?: string
  align?: "left" | "center"
  style?: CSSProperties
  step?: number
  // When each word arrives, for words that follow the voice.
  at?: readonly number[]
}) => {
  if (t < from || t >= to) {
    return null
  }
  const out = easeIn(span(t, to - leaving, to))
  // How many words come before each line, so they rise one after another across lines.
  const before = lines.map((_, l) => lines.slice(0, l).reduce((sum, line) => sum + line.split(" ").length, 0))
  return (
    <div
      style={{
        position: "absolute",
        fontFamily: font.sans,
        fontWeight: 600,
        fontSize: size,
        lineHeight: 1.02,
        letterSpacing: "-0.045em",
        color,
        textAlign: align,
        opacity: 1 - out,
        transform: `translateY(${out * -46}px)`,
        ...style
      }}
    >
      {lines.map((line, l) => (
        <div key={line} style={{ whiteSpace: "nowrap" }}>
          {line.split(" ").map((text, i) => {
            const order = (before[l] ?? 0) + i
            return (
              <span key={`${text}-${i}`}>
                {i > 0 ? " " : ""}
                <Rise t={t} at={at?.[order] ?? from + step * order}>
                  {text}
                </Rise>
              </span>
            )
          })}
        </div>
      ))}
    </div>
  )
}
// A headline across the top of the picture.
export const centered: CSSProperties = { left: 0, right: 0, top: 84 }
// A headline down the left side.
export const beside: CSSProperties = { left: 110, top: 150 }
