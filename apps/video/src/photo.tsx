import { useLayoutEffect, useRef, useState } from "react"
import { AbsoluteFill, continueRender, delayRender } from "remotion"
import { fontsReady } from "./theme"
import { Cinema } from "./world/cinema"
import { materials } from "./world/kit"
import { type Product, product } from "./world/product"

export const photo = { width: 1200, height: 1200 }

// A square photograph of one product.
export const Photo = ({ what }: { what: Product }) => {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [waiting] = useState(() => delayRender("Waiting for the fonts"))
  useLayoutEffect(() => {
    fontsReady().then(() => {
      if (canvas.current) {
        const made = materials()
        const cinema = new Cinema(canvas.current, photo.width, photo.height, made.floor)
        const set = product(made, what)
        cinema.add3D(set.group)
        cinema.shoot(0, (t) => ({ shot: set.shot(t), light: set.light(t), reach: set.reach(t) }), 128, 1, 0)
      }
      continueRender(waiting)
    })
  }, [waiting, what])
  return (
    <AbsoluteFill>
      <canvas ref={canvas} style={{ width: "100%", height: "100%" }} />
    </AbsoluteFill>
  )
}
