import { useLayoutEffect, useRef, useState } from "react"
import { continueRender, delayRender, getRemotionEnvironment } from "remotion"
import { fontsReady } from "../theme"
import { fps, scene, type Section } from "../timeline"
import { agents } from "./agents"
import { cases } from "./case"
import { Cinema } from "./cinema"
import { field } from "./field"
import { forecast } from "./forecast"
import { journey } from "./journey"
import { materials } from "./kit"
import { listings } from "./listings"
import { profit } from "./profit"
import { reorder } from "./reorder"
import { screensReady } from "./screens"
import type { Set3D } from "./set"
import { storefronts } from "./stores"
import { voyage } from "./voyage"

export const picture = { width: 1920, height: 1080 }

const build = (canvas: HTMLCanvasElement) => {
  const made = materials()
  const cinema = new Cinema(canvas, picture.width, picture.height, made.floor)
  const shelf = field(made)
  const packed = cases(made)
  const sets = {
    seller: shelf,
    listings: listings(made),
    selling: shelf,
    soldOut: journey(made),
    reveal: shelf,
    connect: storefronts(made),
    forecast: forecast(made),
    reorder: reorder(made),
    packing: packed,
    labels: packed,
    split: packed,
    voyage: voyage(made),
    profit: profit(made),
    agents: agents(made),
    stocked: shelf,
    end: shelf
  } satisfies Record<Section, Set3D>
  for (const set of new Set<Set3D>(Object.values(sets))) {
    cinema.add3D(set.group)
  }
  return { cinema, sets }
}

// The film's 3D picture at a moment. `samples` is how many exposures make up a frame: few while editing, many for the
// finished film.
export const World = ({ t, samples }: { t: number; samples: number }) => {
  const canvas = useRef<HTMLCanvasElement>(null)
  const world = useRef<ReturnType<typeof build>>(null)
  const [ready, setReady] = useState(false)
  const [waiting] = useState(() => delayRender("Waiting for the fonts and the screens"))
  useLayoutEffect(() => {
    Promise.all([fontsReady(), screensReady()]).then(() => {
      setReady(true)
      continueRender(waiting)
    })
  }, [waiting])
  useLayoutEffect(() => {
    if (!ready || !canvas.current) {
      return
    }
    world.current ??= build(canvas.current)
    const { cinema, sets } = world.current
    const { section, at } = scene(t)
    const set = sets[section]
    for (const other of Object.values(sets)) {
      other.group.visible = other === set
    }
    const moments = samples >= 24 ? 8 : 1
    cinema.shoot(
      at,
      (moment) => {
        set.pose(moment)
        return { shot: set.shot(moment), light: set.light(moment), reach: set.reach(moment) }
      },
      getRemotionEnvironment().isRendering ? samples : 4,
      moments,
      0.6 / fps
    )
  })
  return <canvas ref={canvas} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
}
