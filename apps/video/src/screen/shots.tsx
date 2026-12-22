import type { CSSProperties } from "react"
import { Img, staticFile } from "remotion"
import { easeOut, easeOutHard, span } from "../motion"
import places from "../screens.json"
import { brand } from "../theme"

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

// The packing list's cartons, a product at a time, as the supplier packs them.
const cartons = { header: 39.7, row: 67.5, scale: 1.5 }
export const Cartons = ({ t, at }: { t: number; at: readonly number[] }) => (
  <div>
    <Strip name="cartons" part={{ y: 0, height: cartons.header }} scale={cartons.scale} />
    {at.map((from, i) => {
      const x = easeOut(span(t, from, from + 0.28))
      return (
        <div key={from} style={{ position: "relative" }}>
          <Strip
            name="cartons"
            part={{ y: cartons.header + i * cartons.row, height: cartons.row }}
            scale={cartons.scale}
            style={{ opacity: x, translate: `0 ${(1 - x) * 24}px` }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: brand.orange,
              opacity: t > from ? 0.14 * Math.exp(-(t - from) * 3.5) : 0
            }}
          />
        </div>
      )
    })}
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
const profit = { top: 76, row: 37, scale: 2.42 }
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
