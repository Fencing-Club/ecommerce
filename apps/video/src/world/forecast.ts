import * as THREE from "three"
import { bestSeller, season } from "../data"
import { chance, clamp, easeIn, easeOut, hop, mixed, ramp, span } from "../motion"
import { moments, sections } from "../timeline"
import { camera } from "./camera"
import { at, crowd, ground, hidden, type Materials, mesh, paint, posed, sent, setAll, slab } from "./kit"
import { ink } from "./light"
import type { Set3D } from "./set"
import { warehouse } from "./warehouse"

// The forecast: one graph of the units in stock, built out of the stock itself, a stack of cartons for each day from
// the day to order. Its line runs down to nothing just as the holidays start and on along the bottom, out of stock,
// until the order lands and lifts it back up. src/screen/axes.tsx writes its axes.

const boxTall = 0.225
const perBox = 185
const wide = 0.14
const xOf = (day: number) => (day - season.end / 2) * wide
const yOf = (units: number) => (units / perBox) * boxTall
const stockOn = (day: number) => Math.max(0, season.start - day * bestSeller.perDay)
const restockedOn = (day: number) => season.ordered - Math.max(0, day - season.arrives) * bestSeller.perDay

const before = Array.from({ length: season.sellsOut + 1 }, (_, day) => day)
const after = Array.from({ length: season.end - season.sellsOut }, (_, i) => season.sellsOut + 1 + i)
const boxesFor = (units: number) =>
  Array.from({ length: Math.ceil(units / perBox) }, (_, i) => clamp(units / perBox - i))
const stacks = (days: number[], units: (day: number) => number) =>
  days.flatMap((day) => boxesFor(units(day)).map((share, level) => ({ day, level, share })))
const selling = stacks(before, stockOn)
const arriving = stacks(after, restockedOn)

// The wall behind the stacks that carries the grid, and the front of them that carries the line.
const wall = -0.36
const front = 0.36
const { from: opens, to: ends } = sections.forecast
const snows = moments.holidays

// Where the graph's own words go: each amount up its side, and each date along the bottom.
export const amounts = [0, 1000, 2000, 3000].map((units) => ({
  units,
  point: new THREE.Vector3(xOf(-1.5), yOf(units), wall)
}))
export const axisTop = new THREE.Vector3(xOf(-1.5), yOf(3950), wall)
export const dates = [
  { name: "Sep 25", day: 0 },
  { name: "Oct 25", day: 30 },
  { name: "Nov 24", day: 60 },
  { name: "Dec 24", day: 90 }
].map(({ name, day }) => ({ name, point: new THREE.Vector3(xOf(day), 0, front) }))
export const rush = [season.rushFrom, season.rushTo].map((day) => new THREE.Vector3(xOf(day), 0, front))

// How far along the days the line has got, and how many are left there.
const drawnTo = (t: number) => season.sellsOut * ramp(t, moments.days[0], moments.days[1])
export const tip = (t: number) => {
  const units = stockOn(drawnTo(t))
  return { units, point: new THREE.Vector3(xOf(drawnTo(t)), yOf(units), front) }
}

// Where things are, for the words that point at them.
export const spots = {
  today: new THREE.Vector3(xOf(0), yOf(season.start), front),
  soldOut: new THREE.Vector3(xOf(season.sellsOut), 0, front),
  gap: new THREE.Vector3(xOf((season.sellsOut + season.end) / 2), 0, front),
  restocked: new THREE.Vector3(xOf(season.arrives + 0.6), yOf(season.ordered), front)
}

export const forecastShot = camera([
  { at: opens, eye: [-3.4, 2.8, 11.6], look: [-3.6, 2, 0], fov: 32, focus: 11.6, aperture: 0.02 },
  { at: opens + 1.1, eye: [-2.4, 3.1, 14.4], look: [-2.5, 2.3, 0], fov: 32, focus: 14.4, aperture: 0.02 },
  // Down to the day it runs out, back up to the day to order, and out to all of it.
  { at: moments.runsOut + 0.2, eye: [0.6, 1.9, 14.2], look: [-1.75, 2.2, 0], fov: 32, focus: 14.3, aperture: 0.03 },
  { at: moments.orderBy + 0.1, eye: [-5.4, 3.7, 13.8], look: [-2.5, 2.45, 0], fov: 32, focus: 14, aperture: 0.03 },
  { at: moments.lost[0] - 1, eye: [-4.4, 3.5, 14], look: [-2.4, 2.45, 0], fov: 32, focus: 14.1, aperture: 0.03 },
  { at: moments.lost[0] - 0.1, eye: [-1.4, 3.2, 17.9], look: [-1.1, 2.5, 0], fov: 32, focus: 17.9, aperture: 0.02 },
  { at: moments.warned[0], eye: [-0.1, 3.2, 17.8], look: [-1.1, 2.5, 0], fov: 32, focus: 17.8, aperture: 0.02 },
  { at: moments.warned[1], eye: [0.3, 3.3, 17.9], look: [-1.1, 2.5, 0], fov: 32, focus: 17.9, aperture: 0.02 },
  { at: ends, eye: [-1.6, 3.2, 17.9], look: [-1.1, 2.5, 0], fov: 32, focus: 17.9, aperture: 0.02 }
])

// A stretch of the graph's line, from one place to the next, drawn as far as it's got.
const drawn = (points: THREE.Vector3[], color: string) => {
  const path = new THREE.CurvePath<THREE.Vector3>()
  points.slice(1).forEach((point, i) => path.add(new THREE.LineCurve3(points[i] ?? point, point)))
  const steps = 400
  const line = new THREE.Mesh(
    new THREE.TubeGeometry(path, steps, 0.05, 10),
    new THREE.MeshBasicMaterial({ color, toneMapped: false })
  )
  const end = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), line.material)
  const group = new THREE.Group()
  group.add(line, end)
  return {
    group,
    draw: (share: number) => {
      group.visible = share > 0
      const reached = Math.floor(clamp(share) * steps)
      line.geometry.setDrawRange(0, reached * 60)
      path.getPointAt(reached / steps, end.position)
    }
  }
}

export const forecast = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
  // The racks behind empty as the units run out, and fill when the order lands.
  const room = warehouse(made, {
    runs: [{ x: 0, z: -11, bays: 9, levels: 6 }],
    lamps: { y: 12.4, rows: [-6, -14], wide: 46, power: 2 },
    full: (t) =>
      Math.max(t < moments.runsOut ? tip(t).units / season.start : 0, ramp(t, moments.arrives, moments.arrives + 0.9))
  })
  // Snow, when the voice gets to the holidays.
  const snow = warehouse(made, {
    runs: [],
    dust: { count: 420, wide: 24, tall: 9, near: 7, far: -8, color: "#ffffff", size: 0.03, falls: 1 }
  })
  group.add(room.group, snow.group)
  const shape = slab(wide * 0.86, boxTall * 0.95, 0.62, 0.012, 1)
  // All of it is the same stock, so all of it looks the same, before the order and after.
  const kraft = new THREE.Color("#ecc593")
  const cartons = (stack: typeof selling, seed: number) => {
    const all = crowd(shape, paint("#ffffff", { name: "card", roughness: 0.85 }), stack.length)
    stack.forEach(({ level }, i) => {
      all.setColorAt(i, kraft.clone().offsetHSL(0, 0, (chance(i, seed) - 0.5) * 0.05 + (level % 2 ? 0.012 : 0)))
    })
    return all
  }
  const stock = cartons(selling, 1)
  const fresh = cartons(arriving, 2)
  group.add(stock, fresh)

  // The grid: a line across for every thousand, and the side they're counted up.
  const across = season.end * wide + 0.5
  const rule = (strong: boolean) =>
    new THREE.MeshBasicMaterial({
      color: "#d9ecff",
      transparent: true,
      opacity: strong ? 0.7 : 0.26,
      depthWrite: false
    })
  const lines = amounts.map(({ units, point }) => {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(1, units ? 0.022 : 0.04), rule(!units))
    group.add(at(line, point.x, point.y + (units ? 0 : 0.02), wall))
    return line
  })
  const side = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 1), rule(true))
  group.add(at(side, xOf(-1.5), 0, wall))

  // The days without any, from the last sale until a late order would land.
  const gapWide = (season.end - season.sellsOut) * wide
  const gapTall = yOf(3000)
  const gap = new THREE.Mesh(
    new THREE.PlaneGeometry(gapWide, gapTall).translate(gapWide / 2, gapTall / 2, 0),
    new THREE.MeshBasicMaterial({ color: "#ff3a22", transparent: true, opacity: 0, depthWrite: false })
  )
  group.add(at(gap, xOf(season.sellsOut), 0, wall + 0.01))

  const start = new THREE.Vector3(xOf(0), yOf(season.start), front)
  const empty = new THREE.Vector3(xOf(season.sellsOut), 0.05, front)
  const end = new THREE.Vector3(xOf(season.end), 0.05, front)
  const down = drawn([start, empty], "#fff6ec")
  const flat = drawn([empty, end], "#ff4a30")
  const again = drawn([empty, new THREE.Vector3(empty.x, yOf(season.ordered), front), end], "#fff6ec")
  group.add(down.group, flat.group, again.group)

  // The order's flight from the day it's placed to the day it lands, and the carton that makes it.
  const from = spots.today.clone().add(new THREE.Vector3(0, 0.2, 0))
  const to = new THREE.Vector3(xOf(season.arrives), 0.25, front)
  const path = new THREE.CubicBezierCurve3(
    from,
    new THREE.Vector3(from.x + 2.2, 6, front),
    new THREE.Vector3(to.x - 1.2, 6.2, front),
    to
  )
  const steps = 200
  const trail = new THREE.Mesh(
    new THREE.TubeGeometry(path, steps, 0.03, 10),
    new THREE.MeshBasicMaterial({ color: "#f04e06" })
  )
  group.add(trail)
  const parcel = new THREE.Group()
  parcel.add(mesh(slab(0.62, 0.42, 0.5, 0.03), made.card), mesh(slab(0.1, 0.424, 0.504, 0.004, 1), made.orange))
  group.add(parcel)

  const pose = (t: number) => {
    room.pose(t)
    snow.group.visible = t >= snows
    if (snow.group.visible) {
      snow.pose(t)
    }
    const opened = easeOut(span(t, opens - 0.05, opens + 0.5))
    lines.forEach((line, i) => {
      const x = easeOut(span(t, opens - 0.05 + i * 0.07, opens + 0.6 + i * 0.07))
      line.scale.x = Math.max(1e-4, across * x)
      line.position.x = xOf(-1.5) + (across * x) / 2
    })
    side.scale.y = Math.max(1e-4, yOf(3700) * opened)
    side.position.y = (yOf(3700) * opened) / 2

    const [daysFrom, daysTo] = moments.days
    selling.forEach(({ day, level, share }, i) => {
      // Each day's stack is up just before the line gets to it.
      const x = easeOut(span(drawnTo(t) + 5 * ramp(t, daysFrom - 0.1, daysFrom + 0.2), day - 1 + level * 0.12, day + 4))
      setAll(
        [stock],
        i,
        t < daysFrom - 0.1 || x <= 0
          ? hidden
          : posed({ x: xOf(day), y: level * boxTall + (1 - x) * 0.4, z: 0, s: Math.min(1, x * 1.4), sy: share * x })
      )
    })
    down.draw(ramp(t, daysFrom, daysTo))

    // Without the order, the line runs on along the bottom.
    const [lostFrom, lostTo] = moments.lost
    const { arrives } = moments
    const filled = ramp(t, arrives, arrives + 0.7)
    flat.draw(filled < 0.05 ? ramp(t, lostFrom - 0.1, lostTo - 0.3) : 0)
    gap.scale.x = Math.max(1e-4, ramp(t, lostFrom - 0.1, lostTo - 0.3))
    gap.material.opacity = 0.3 * ramp(t, lostFrom - 0.1, lostFrom + 0.2) * (1 - filled)
    arriving.forEach(({ day, level, share }, i) => {
      const along = (day - season.sellsOut) / (season.end - season.sellsOut)
      const begins = arrives + along * 0.7 + level * 0.014
      const fall = span(t, begins, begins + 0.24)
      setAll(
        [fresh],
        i,
        fall <= 0
          ? hidden
          : posed({
              x: xOf(day),
              y: level * boxTall + (1 - easeIn(fall)) * 2.4,
              z: 0,
              s: easeOut(span(fall, 0, 0.5)),
              sy: share
            })
      )
    })
    sent([stock, fresh])
    again.draw(easeOut(span(t, arrives, arrives + 1)))

    const [leaves, lands] = moments.flight
    const flown = ramp(t, leaves, lands)
    trail.visible = flown > 0
    trail.geometry.setDrawRange(0, Math.floor(flown * steps) * 60)
    parcel.visible = flown > 0 && t < lands + 0.12
    parcel.position.copy(path.getPoint(flown)).y -= 0.2
    parcel.rotation.set(Math.sin(flown * 9) * 0.2, flown * 5, Math.cos(flown * 7) * 0.2)
    parcel.scale.setScalar(easeOut(span(t, leaves - 0.2, leaves + 0.1)) * (1 - span(t, lands, lands + 0.12)) + 1e-4)
    // The rest of the stacks jump a little as the order lands.
    stock.position.y = 0.03 * hop(span(t, lands, lands + 0.25))
  }
  return {
    group,
    pose,
    shot: forecastShot,
    light: (t) => {
      const danger =
        ramp(t, moments.lost[0] - 0.1, moments.lost[0] + 0.6) *
        (1 - ramp(t, moments.arrives - 0.3, moments.arrives + 0.3))
      return {
        ...ink,
        // A plain ground, soon lost in the dark: a horizon or a mirrored graph would only be more to read.
        haze: [16, 40],
        floor: new THREE.Color("#2d3236"),
        gloss: 0.5,
        reflections: 0.3,
        rim: new THREE.Color("#ffd9b0"),
        rimPower: 1.2,
        sunPower: 2.7,
        backdrop: ink.backdrop.clone().lerp(new THREE.Color("#4a140c"), danger * 0.3),
        vignette: mixed(0.16, 0.26, danger)
      }
    },
    reach: () => ({ center: new THREE.Vector3(-0.4, 1.6, 0), radius: 9.5 })
  }
}
