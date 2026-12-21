import type { CSSProperties } from "react"
import { Img, staticFile } from "remotion"
import { easeOut, easeOutHard, span } from "../motion"
import places from "../screens.json"

// Pieces cut out of the app's real pages (scripts/screens.ts), large enough to read in a small player.

type Piece = "cartons" | "timeline" | "profit"
type Part = { y: number; height: number }

// A strip of a page's picture, `scale` times the size it has in the app.
const Strip = ({ name, part, scale, style }: { name: Piece; part: Part; scale: number; style?: CSSProperties }) => {
  const { width } = places[name].size
  return (
    <div
      style={{ position: "relative", width: width * scale, height: part.height * scale, overflow: "hidden", ...style }}
    >
      <Img
        src={staticFile(`screens/${name}.png`)}
        style={{ position: "absolute", left: 0, top: -part.y * scale, width: width * scale }}
      />
    </div>
  )
}

// The packing list's cartons, each figure filled in as the supplier gets to it.
const cartons = { header: 44, row: 66, scale: 2.08 }
const figures = [
  { x: 60, width: 74, at: 40.9 },
  { x: 150, width: 72, at: 41.2 },
  { x: 230, width: 242, at: 41.7 },
  { x: 482, width: 110, at: 42.2 },
  { x: 600, width: 170, at: 42.7 }
]
export const Cartons = ({ t }: { t: number }) => (
  <div style={{ position: "relative" }}>
    <Strip name="cartons" part={{ y: 0, height: cartons.header + cartons.row }} scale={cartons.scale} />
    {figures.map(({ x, width, at }) => (
      <div
        key={x}
        style={{
          position: "absolute",
          left: x * cartons.scale,
          top: (cartons.header + 4) * cartons.scale,
          width: width * cartons.scale,
          height: (cartons.row - 8) * cartons.scale,
          background: "#ffffff",
          opacity: 1 - easeOut(span(t, at, at + 0.25))
        }}
      />
    ))}
  </div>
)

// The order's timeline, the newest update pushing in on top.
const updates: Part[] = [
  { y: 0, height: 108 },
  { y: 108, height: 132 },
  { y: 240, height: 132 }
]
export const Updates = ({ t, at, scale }: { t: number; at: readonly number[]; scale: number }) => (
  <div>
    {updates.map((part, i) => {
      const x = easeOutHard(span(t, at[at.length - 1 - i] ?? 0, (at[at.length - 1 - i] ?? 0) + 0.6))
      return (
        <div key={part.y} style={{ height: part.height * scale * x, overflow: "hidden", opacity: x }}>
          <Strip name="timeline" part={part} scale={scale} style={{ translate: `0 ${(1 - x) * -30}px` }} />
        </div>
      )
    })}
  </div>
)

// The month's gross profit, a cost at a time.
const profit = { top: 76, row: 37, scale: 1.56 }
export const GrossProfit = ({ t, at }: { t: number; at: readonly number[] }) => {
  const { height } = places.profit.size
  return (
    <div style={{ position: "relative" }}>
      <Strip name="profit" part={{ y: 0, height: profit.top }} scale={profit.scale} />
      {at.map((from, i) => {
        const x = easeOutHard(span(t, from, from + 0.5))
        const last = i === at.length - 1
        const y = profit.top + i * profit.row
        return (
          <Strip
            key={from}
            name="profit"
            part={{ y, height: last ? height - y : profit.row }}
            scale={profit.scale}
            style={{ opacity: x, translate: `${(1 - x) * 50}px 0` }}
          />
        )
      })}
    </div>
  )
}
