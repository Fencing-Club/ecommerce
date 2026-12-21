import type { ReactNode } from "react"
import { bestSeller, leadTime, makes, ships } from "../data"
import { easeIn, easeOutHard, ramp, span } from "../motion"
import { brand, font } from "../theme"
import { moments, sections } from "../timeline"

// Why it's too late to reorder, on one line of days: how long the stock lasts from today, and how long more takes, first
// for the supplier to make and then for the forwarder to ship. As the voice says how late it is, the wait slides back
// until it ends when the stock does, and where it starts is the day to have ordered.

const late = leadTime - bestSeller.daysLeft
const day = 16.5
const today = 118 + late * day
const cream = "#fff3ee"

const Bar = ({
  from,
  days,
  grown,
  top,
  name,
  color,
  background
}: {
  from: number
  days: number
  grown: number
  top: number
  name: string
  color: string
  background: string
}) => (
  <div
    style={{
      position: "absolute",
      left: from,
      top,
      width: days * day * grown - 8,
      height: 148,
      overflow: "hidden",
      borderRadius: 22,
      background,
      color,
      opacity: grown > 0.02 ? 1 : 0
    }}
  >
    <div style={{ padding: "22px 28px", whiteSpace: "nowrap", letterSpacing: "-0.02em" }}>
      <div style={{ fontSize: 36, fontWeight: 500, lineHeight: 1.1 }}>{name}</div>
      <div style={{ fontSize: 62, fontWeight: 600, lineHeight: 1.08, letterSpacing: "-0.035em" }}>{days} days</div>
    </div>
  </div>
)

// A day on the line, named above it.
const Day = ({ x, shown, strong, children }: { x: number; shown: number; strong?: boolean; children: ReactNode }) => (
  <div style={{ position: "absolute", left: x, top: 446, opacity: shown }}>
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        padding: strong ? "8px 24px 10px" : "8px 0 10px",
        borderRadius: 18,
        background: strong ? "#ffffff" : undefined,
        color: strong ? brand.danger : cream,
        fontSize: 42,
        fontWeight: 600,
        lineHeight: 1.1,
        letterSpacing: "-0.02em",
        whiteSpace: "nowrap"
      }}
    >
      {children}
    </div>
    <div style={{ position: "absolute", left: 0, top: 76, width: 4, height: 392, background: cream, opacity: 0.75 }} />
  </div>
)

export const Wait = ({ t }: { t: number }) => {
  const { lasts, made, shipped, slides } = moments
  const grow = ([from, to]: readonly [number, number]) => easeOutHard(span(t, from, to))
  const back = ramp(t, slides[0], slides[1]) * late * day
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        fontFamily: font.sans,
        opacity: 1 - easeIn(span(t, sections.soldOut.to - 0.26, sections.soldOut.to))
      }}
    >
      <Day x={today} shown={span(t, lasts[0] - 0.1, lasts[0] + 0.15)}>
        Today
      </Day>
      <Day x={today - back} shown={span(back, 200, 420)} strong>
        6 weeks ago
      </Day>
      <Bar
        from={today + 4}
        top={556}
        days={bestSeller.daysLeft}
        grown={grow(lasts)}
        name="Stock lasts"
        color={cream}
        background="rgb(24 5 2 / 0.78)"
      />
      <Bar
        from={today + 4 - back}
        top={728}
        days={makes}
        grown={grow(made)}
        name="Supplier makes it"
        color={brand.ink}
        background="#ffffff"
      />
      <Bar
        from={today + 4 - back + makes * day}
        top={728}
        days={ships}
        grown={grow(shipped)}
        name="Forwarder ships it"
        color={brand.ink}
        background="#ffd7c4"
      />
    </div>
  )
}
