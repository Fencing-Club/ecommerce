import type { ReactNode } from "react"
import type * as THREE from "three"
import { easeIn, easeOutHard, mixed, span, spring } from "../motion"
import { brand, font } from "../theme"
import { locate, type Shot } from "../world/cinema"
import { picture } from "../world/world"
import type { Timed } from "./type"

// A label held to a place in the world by a stem, following it as the camera moves. `lean` is how far along the label
// the stem meets it, as a percentage.
export const Pin = ({
  t,
  from,
  to,
  shot,
  point,
  stem = 90,
  lean = 50,
  tone = "light",
  children
}: Timed & {
  shot: Shot
  point: THREE.Vector3
  stem?: number
  lean?: number
  tone?: "light" | "orange" | "danger"
  children: ReactNode
}) => {
  if (t < from || t >= to) {
    return null
  }
  const { x, y, behind } = locate(shot, point, picture.width, picture.height)
  if (behind) {
    return null
  }
  const grown = easeOutHard(span(t, from, from + 0.4))
  const shown = spring(t, from + 0.1, 0.62, 15)
  const out = easeIn(span(t, to - 0.22, to))
  const color = { light: "#ffffff", orange: brand.orange, danger: brand.danger }[tone]
  const line = tone === "light" ? brand.ink : color
  return (
    <div style={{ position: "absolute", left: x, top: y, fontFamily: font.sans, opacity: 1 - out }}>
      <div
        style={{
          position: "absolute",
          left: -2,
          bottom: 0,
          width: 4,
          height: stem * grown,
          background: line,
          borderRadius: 2
        }}
      />
      <div
        style={{
          position: "absolute",
          left: -9,
          top: -9,
          width: 18,
          height: 18,
          borderRadius: 99,
          background: line,
          boxShadow: "0 0 0 5px #ffffff",
          scale: String(grown)
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: stem,
          left: 0,
          padding: "20px 30px",
          borderRadius: 26,
          background: color,
          color: tone === "light" ? brand.ink : "#ffffff",
          boxShadow: "0 0 0 1px rgb(60 40 20 / 0.06), 0 18px 44px rgb(60 40 20 / 0.22)",
          fontSize: 38,
          fontWeight: 600,
          letterSpacing: "-0.025em",
          lineHeight: 1.15,
          whiteSpace: "nowrap",
          textAlign: "center",
          transformOrigin: `${lean}% 100%`,
          transform: `translateX(${-lean}%) scale(${mixed(0.4, 1, shown)})`,
          opacity: Math.min(1, shown * 2)
        }}
      >
        {children}
      </div>
    </div>
  )
}
