import { useLayoutEffect, useRef, useState } from "react"
import { continueRender, delayRender, getRemotionEnvironment } from "remotion"
import { fontsReady } from "../theme"
import { fps, scene, type Section } from "../timeline"
import { Cinema } from "./cinema"
import { docks } from "./docks"
import { doorstep } from "./doorstep"
import { factory } from "./factory"
import { field } from "./field"
import { forecast } from "./forecast"
import { journey } from "./journey"
import { materials } from "./kit"
import { office } from "./office"
import { profit } from "./profit"
import { screensReady } from "./screens"
import type { Set3D } from "./set"
import { shelves } from "./shelves"
import { voyage } from "./voyage"

export const picture = { width: 1920, height: 1080 }

// Every set, and which section plays in which.
export const build = (made = materials()) => {
  const wall = shelves(made)
  const desk = office(made)
  const sea = voyage(made)
  return {
    seller: desk,
    listings: desk,
    selling: field(made),
    soldOut: journey(made),
    hundreds: wall,
    reveal: wall,
    connect: desk,
    forecast: forecast(made),
    reorder: desk,
    shipment: desk,
    rules: docks(made),
    packing: factory(made),
    split: sea,
    voyage: sea,
    doorstep: doorstep(made),
    profit: profit(made),
    agents: desk,
    stocked: wall,
    end: wall
  } satisfies Record<Section, Set3D>
}

const staged = (canvas: HTMLCanvasElement) => {
  const made = materials()
  const cinema = new Cinema(canvas, picture.width, picture.height, made.floor)
  const sets = build(made)
  for (const set of new Set<Set3D>(Object.values(sets))) {
    cinema.add3D(set.group)
  }
  return { cinema, sets }
}

// The film's 3D picture at a moment. `samples` is how many exposures make up a frame: few while editing, many for the
// finished film.
export const World = ({ t, samples }: { t: number; samples: number }) => {
  const canvas = useRef<HTMLCanvasElement>(null)
  const world = useRef<ReturnType<typeof staged>>(null)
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
    world.current ??= staged(canvas.current)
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
