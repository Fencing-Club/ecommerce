import type { CSSProperties } from "react"
import type * as THREE from "three"
import { count } from "../data"
import { easeOut, ramp, span } from "../motion"
import { brand, font } from "../theme"
import { moments, sections } from "../timeline"
import { locate } from "../world/cinema"
import { amounts, axisTop, dates, forecastShot, rush } from "../world/forecast"
import { picture } from "../world/world"

const { from: opens } = sections.forecast

// The forecast graph's own words, held to its grid as the camera moves: what it counts, how many up its side, the dates
// along the bottom, and the holidays once they matter. `t` is the moment the graph is at.
export const Axes = ({ t }: { t: number }) => {
  const shot = forecastShot(t)
  const place = (point: THREE.Vector3) => locate(shot, point, picture.width, picture.height)
  const word: CSSProperties = {
    position: "absolute",
    fontFamily: font.sans,
    fontSize: 36,
    fontWeight: 500,
    lineHeight: 1,
    letterSpacing: "-0.02em",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    color: "#f3ece4",
    textShadow: "0 2px 14px rgb(0 0 0 / 0.75)"
  }
  const top = place(axisTop)
  const [from, to] = rush.map(place)
  const holidays = ramp(t, moments.holidays, moments.holidays + 0.4)
  return (
    <>
      <div
        style={{
          ...word,
          left: top.x - 22,
          top: top.y,
          translate: "-100% -50%",
          fontWeight: 600,
          color: "#ffffff",
          opacity: easeOut(span(t, opens, opens + 0.3))
        }}
      >
        Units in stock
      </div>
      {amounts.map(({ units, point }, i) => {
        const { x, y } = place(point)
        return (
          <div
            key={units}
            style={{
              ...word,
              left: x - 22,
              top: y,
              translate: "-100% -50%",
              opacity: easeOut(span(t, opens + i * 0.07, opens + 0.3 + i * 0.07))
            }}
          >
            {count(units)}
          </div>
        )
      })}
      {dates.map(({ name, point }, i) => {
        const { x, y } = place(point)
        return (
          <div
            key={name}
            style={{
              ...word,
              left: x,
              top: y + 26,
              translate: "-50% 0",
              opacity: easeOut(span(t, opens + 0.15 + i * 0.07, opens + 0.45 + i * 0.07))
            }}
          >
            {name}
          </div>
        )
      })}
      {from && to && holidays > 0 && (
        <div
          style={{
            ...word,
            left: from.x,
            top: from.y + 78,
            width: (to.x - from.x) * holidays,
            height: 48,
            overflow: "hidden",
            borderRadius: 12,
            background: brand.orange,
            color: "#ffffff",
            fontWeight: 600,
            fontSize: 32,
            lineHeight: "48px",
            textAlign: "center"
          }}
        >
          Holiday rush
        </div>
      )}
    </>
  )
}
