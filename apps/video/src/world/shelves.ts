import * as THREE from "three"
import { count } from "../data"
import { splashed } from "../logo"
import { chance, clamp, easeIn, easeOut, hop, mixed, ramp, span, spring } from "../motion"
import { moments, sections } from "../timeline"
import { camera, shaken } from "./camera"
import type { Light } from "./cinema"
import { type Color, colors, type Kind, type KindName, kinds } from "./goods"
import { crowd, ground, hidden, logoCarton, type Materials, paint, posed, printed, sent, setAll, slab } from "./kit"
import { blend, sunrise, tide } from "./light"
import type { Set3D } from "./set"

// Everything the seller sells, on one curved wall of shelves: hundreds of products, each with a tag counting its own
// stock down. The film pulls back to it from the best-seller, which has just sold out, and shelf after shelf follows on
// its own date. Then the logo's carton lands, the shelves fill, and what's due to be reordered lights up. It ends the film too,
// with every shelf kept full.

const { wide, runOut, lands, due, landsAgain, handled } = moments
const { hundreds, reveal, stocked, end } = sections

// The wall: how far it curves from its middle, and its columns and rows.
const radius = 22
const across = 1.55
const columns = 37
const rows = 10
const tall = 1.62
const foot = 0.55
const deep = 1.15
const turn = across / radius
const home = { column: (columns - 1) / 2, row: 2 }

type Slot = {
  kind: KindName
  dye?: Color
  angle: number
  y: number
  // How far it is from the best-seller's own shelf, along the wall.
  away: number
  id: number
  ours: boolean
  // When it runs out, or never, and how many days it has.
  out: number
  days: number
  units: number
  due: boolean
}

// What's on each shelf, with no two alike side by side.
const order: readonly KindName[] = [
  "flask",
  "kettle",
  "stove",
  "jar",
  "blankets",
  "tumbler",
  "bowls",
  "lantern",
  "cooler",
  "mug",
  "towels",
  "dryBag",
  "headlamp",
  "pot",
  "canister",
  "flask",
  "firstAid",
  "tumbler",
  "knife",
  "jar"
]
const day = 86_400_000
const today = Date.UTC(2026, 10, 6)
const dated = (days: number) =>
  new Date(today + days * day).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })

const stockAll = (all: Record<KindName, Kind>): Slot[] =>
  Array.from({ length: columns * rows }, (_, id) => {
    const column = id % columns
    const row = Math.floor(id / columns)
    const ours = column === home.column && row === home.row
    const kind = ours ? "steelBottle" : (order[(column * 7 + row * 5 + Math.floor(chance(id, 2) * 2)) % 20] ?? "flask")
    const { dyes } = all[kind]
    const angle = (column - home.column) * turn
    const away = Math.hypot(angle * radius, (row - home.row) * tall)
    const early = chance(id, 5)
    // Nearly half run out while the voice says so, each at its own time.
    const soon = early < 0.46 ? mixed(runOut[0] + 0.15, runOut[1] + 0.9, early / 0.46) : 1e6
    const out = ours ? hundreds.from - 1 : soon
    return {
      kind,
      dye: dyes[Math.floor(chance(id, 3) * dyes.length)],
      angle,
      y: foot + row * tall,
      away,
      id,
      ours,
      out,
      days: 4 + Math.floor(chance(id, 6) ** 1.6 * 160),
      units: 40 + Math.floor(chance(id, 8) ** 2 * 2900),
      due: ours || (chance(id, 9) < 0.075 && Math.abs(angle) < 0.62)
    }
  })

// Where something on a shelf is in the room: across the shelf, up from it, and out from its edge.
const placed = ({ angle, y }: { angle: number; y: number }, x = 0, up = 0, out = 0, s = 1, sy = s, ry = 0) => {
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)]
  const r = radius - out
  return posed({ x: r * sin + x * cos, y: y + up, z: -r * cos + x * sin, ry: ry - angle, s, sy })
}

// The tags, printed on two sheets: the ones the camera gets close to, large, and all the rest.
const sheets = { near: { wide: 1136, tall: 256, across: 3 }, far: { wide: 340, tall: 76, across: 12 } }
const tag = { w: 1.42, h: 0.32 }
type Said = { small: string; large: string; look: "plain" | "out" | "due" | "calm" }

const looks = {
  plain: { back: "#14181b", small: "#aeb9bf", large: "#ffffff" },
  out: { back: "#a5200c", small: "#ffd2c8", large: "#ffffff" },
  due: { back: "#d63f00", small: "#ffe4d3", large: "#ffffff" },
  calm: { back: "#14181b", small: "#a9c7b4", large: "#d8ffe6" }
} as const

const face = (page: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, name: string, said: Said) => {
  const { back, small, large } = looks[said.look]
  page.fillStyle = back
  page.fillRect(x, y, w, h)
  page.textBaseline = "alphabetic"
  page.textAlign = "left"
  page.fillStyle = large
  page.font = `600 ${h * 0.29}px Geist`
  page.letterSpacing = `${-h * 0.008}px`
  page.fillText(name, x + h * 0.17, y + h * 0.42, w * (said.large.length > 6 ? 0.47 : 0.55))
  page.fillStyle = small
  page.font = `500 ${h * 0.25}px Geist`
  page.fillText(said.small, x + h * 0.17, y + h * 0.78, w * 0.5)
  page.textAlign = "right"
  page.fillStyle = large
  page.font = `700 ${h * (said.large.length > 6 ? 0.46 : 0.56)}px Geist`
  page.letterSpacing = `${-h * 0.02}px`
  page.fillText(said.large, x + w - h * 0.15, y + h * 0.7, w * 0.6)
}

// What a shelf's tag says.
const saying = (slot: Slot, t: number): Said => {
  // Each change runs out along the wall from the middle.
  const after = (from: number, speed = 0.028) => t >= from + slot.away * speed
  if (t >= stocked.from - 1) {
    const since = Math.floor((t - stocked.from + 2) * (0.15 + chance(slot.id, 11) * 0.6))
    const sold = (since * 3) % Math.max(24, slot.units * 0.3)
    return { small: "In stock", large: count(slot.units + 160 - sold), look: "calm" }
  }
  if (after(lands + 0.15, 0.055)) {
    return slot.due && after(due)
      ? { small: "Reorder", large: "Now", look: "due" }
      : { small: "Reorder by", large: dated(slot.due ? 0 : slot.days + 9), look: "calm" }
  }
  const out = t >= slot.out
  if (out) {
    return { small: "0 left", large: "Sold out", look: "out" }
  }
  if (after(runOut[0])) {
    return { small: "Runs out", large: dated(slot.days), look: "plain" }
  }
  const sold = Math.floor(Math.max(0, t - hundreds.from + 1) * (0.4 + chance(slot.id, 12) * 1.8))
  return { small: "In stock", large: count(Math.max(12, slot.units - sold)), look: "plain" }
}

// How much of what was on a shelf is still there, one thing at a time: when each goes, and when it comes back.
const goes = (slot: Slot, i: number, of: number) => slot.out - (of - 1 - i) * 0.09 - 0.2
const returns = (slot: Slot, i: number) => lands + 0.12 + slot.away * 0.055 + i * 0.03

// The logo's carton, and where it lands.
const logo = { w: 5.6, h: 4.3, d: 4.2, print: 3.5, z: -14.2 }

const dim: Light = {
  ...tide,
  backdrop: new THREE.Color("#1b262d"),
  above: new THREE.Color("#0d1418"),
  haloPower: 0,
  floor: new THREE.Color("#39424a"),
  gloss: 0.75,
  sun: new THREE.Color("#e6e2d8"),
  sunPower: 1.5,
  sunFrom: new THREE.Vector3(-0.3, 1.2, 0.9),
  sunSize: 0.2,
  rimPower: 0,
  sky: new THREE.Color("#d3d2cc"),
  skyPower: 1.5,
  haze: [40, 110],
  exposure: 1,
  vignette: 0.4
}
const lively: Light = {
  ...sunrise,
  backdrop: new THREE.Color("#33404a"),
  above: new THREE.Color("#1a2127"),
  haloPower: 0,
  floor: new THREE.Color("#8b8f90"),
  gloss: 0.7,
  sun: new THREE.Color("#fff0da"),
  sunPower: 2,
  sunFrom: new THREE.Vector3(-0.5, 1, 1.1),
  sunSize: 0.12,
  rimPower: 0,
  sky: new THREE.Color("#fff4e8"),
  skyPower: 1.1,
  haze: [60, 160],
  exposure: 1,
  vignette: 0.2
}

export const shelves = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
  const all: Record<KindName, Kind> = kinds(made)
  const slots = stockAll(all)

  // The wall itself: boards, a back, posts between the bays, a light along each shelf, and a plinth.
  const frame = paint("#2a3136", { name: "painted", roughness: 0.45 })
  const back = paint("#8d9698", { name: "plaster", roughness: 0.8 })
  const fit = across + 0.03
  const boards = crowd(slab(fit, 0.07, deep, 0.012, 2).translate(0, -0.07, -deep / 2), frame, columns * (rows + 1))
  const edges = crowd(slab(fit, 0.34, 0.05, 0.012, 2).translate(0, -0.35, 0), frame, columns * (rows + 1))
  const backs = crowd(new THREE.PlaneGeometry(fit, tall).translate(0, tall / 2, -deep + 0.02), back, columns * rows)
  const posts = crowd(slab(0.09, tall * rows + 0.4, deep + 0.06, 0.02, 2).translate(0, 0, -deep / 2), frame, 40)
  const thin = crowd(slab(0.028, tall - 0.08, deep - 0.05, 0.006, 1).translate(0, 0, -deep / 2 - 0.03), frame, 420)
  const plinth = crowd(slab(fit, foot - 0.3, deep - 0.1, 0.02, 1).translate(0, 0, -deep / 2 - 0.05), made.ink, columns)
  const strips = crowd(
    new THREE.BoxGeometry(across - 0.1, 0.02, 0.05).translate(0, tall - 0.085, -0.06),
    new THREE.MeshBasicMaterial({ color: "#ffffff" }),
    slots.length
  )
  strips.castShadow = false
  let post = 0
  let pane = 0
  for (let column = 0; column <= columns; column++) {
    const angle = (column - home.column - 0.5) * turn
    if (column % 3 === 0 || column === columns) {
      posts.setMatrixAt(post++, placed({ angle, y: 0 }))
    } else {
      for (let row = 0; row < rows; row++) {
        thin.setMatrixAt(pane++, placed({ angle, y: foot + row * tall }))
      }
    }
    for (let row = 0; row <= rows && column < columns; row++) {
      const here = { angle: (column - home.column) * turn, y: foot + row * tall }
      const id = row * columns + column
      setAll([boards, edges], id, placed(here))
      if (row < rows) {
        backs.setMatrixAt(id, placed(here))
      }
      if (row === 0) {
        plinth.setMatrixAt(column, placed({ ...here, y: 0 }))
      }
    }
  }
  posts.count = post
  thin.count = pane
  slots.forEach((slot, i) => {
    strips.setMatrixAt(i, placed(slot))
    strips.setColorAt(i, new THREE.Color("#ffffff"))
  })
  group.add(boards, edges, backs, posts, thin, plinth, strips)

  // The tags. Each sheet's are one shape, with every tag showing its own part of the print.
  const tags = (["near", "far"] as const).map((which) => {
    const { wide: w, tall: h, across: n } = sheets[which]
    const mine = slots.filter(
      ({ angle, y }) =>
        (Math.abs(angle) < turn * 1.5 && Math.abs(y - foot - home.row * tall) < tall * 1.5) === (which === "near")
    )
    const down = Math.ceil(mine.length / n)
    const page = { w: w * n, h: h * down }
    const print = printed(page.w, page.h, () => undefined)
    const points: number[] = []
    const prints: number[] = []
    const ways: number[] = []
    const corners: number[] = []
    mine.forEach((slot, i) => {
      const [u, v] = [(i % n) * w, Math.floor(i / n) * h]
      for (const [x, y] of [
        [-0.5, 0],
        [0.5, 0],
        [0.5, 1],
        [-0.5, 1]
      ] as const) {
        const spot = new THREE.Vector3(x * tag.w, -0.34 + y * tag.h, 0.032).applyMatrix4(placed(slot))
        points.push(...spot.toArray())
        ways.push(-Math.sin(slot.angle), 0, Math.cos(slot.angle))
        prints.push((u + (x + 0.5) * w) / page.w, 1 - (v + (1 - y) * h) / page.h)
      }
      corners.push(...[0, 1, 2, 0, 2, 3].map((k) => i * 4 + k))
    })
    const shape = new THREE.BufferGeometry()
    shape.setAttribute("position", new THREE.Float32BufferAttribute(points, 3))
    shape.setAttribute("normal", new THREE.Float32BufferAttribute(ways, 3))
    shape.setAttribute("uv", new THREE.Float32BufferAttribute(prints, 2))
    shape.setIndex(corners)
    const glowing = new THREE.MeshBasicMaterial({ map: print.texture, color: new THREE.Color("#ffffff") })
    glowing.color.multiplyScalar(1.25)
    group.add(new THREE.Mesh(shape, glowing))
    let shown = ""
    return (t: number) => {
      const said = mine.map((slot) => saying(slot, t))
      const now = said.map(({ large, look, small }) => `${small}${large}${look}`).join()
      if (now === shown) {
        return
      }
      shown = now
      print.redraw((context) => {
        said.forEach((each, i) => {
          const slot = mine[i]
          if (slot) {
            face(context, (i % n) * w, Math.floor(i / n) * h, w, h, all[slot.kind].name, each)
          }
        })
      })
    }
  })

  // The goods, a crowd for each part of each kind.
  const stock = Object.entries(all).map(([name, kind]) => {
    const mine = slots.filter((slot) => slot.kind === name)
    const each = kind.stands.length
    const total = Math.max(1, mine.length * each)
    const crowds = kind.parts.map(({ shape, finish, dyed }) => {
      const part = crowd(shape, finish, total)
      if (dyed) {
        mine.forEach(({ dye, id }, i) => {
          const color = new THREE.Color(dye ? colors[dye] : "#ffffff").offsetHSL(0, 0, (chance(id, 21) - 0.5) * 0.03)
          for (let k = 0; k < each; k++) {
            part.setColorAt(i * each + k, color)
          }
        })
      }
      return part
    })
    group.add(...crowds)
    return { kind, mine, crowds, each }
  })

  const badge = logoCarton(made, logo)
  group.add(badge)

  // Lamps over the floor in front, hung on the wall's own curve.
  const lamps = crowd(
    new THREE.BoxGeometry(4.6, 0.09, 0.34),
    new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff3e0").multiplyScalar(3) }),
    33
  )
  for (let i = 0; i < 33; i++) {
    const ring = Math.floor(i / 11)
    const angle = ((i % 11) - 5) * 0.26
    lamps.setMatrixAt(i, placed({ angle, y: 18.6 }, 0, 0, 4 + ring * 5))
  }
  lamps.castShadow = false
  group.add(lamps)

  const pose = (t: number) => {
    const last = t >= stocked.from - 1
    for (const draw of tags) {
      draw(t)
    }
    for (const { kind, mine, crowds, each } of stock) {
      const size = kind.size ?? 1
      mine.forEach((slot, n) => {
        for (let k = 0; k < each; k++) {
          const [x, y, z] = kind.stands[k] ?? [0, 0, 0]
          let share = 1
          let up = 0
          if (last) {
            // They sell all the time, and there's always more. Each is gone only for a moment.
            const cycle = 7 + chance(slot.id * 9 + k, 31) * 24
            const since = (t + chance(slot.id * 9 + k, 32) * cycle) % cycle
            const sold = z > -0.1 && t < landsAgain ? since : 9
            up = easeIn(span(sold, 0, 0.36)) * 0.5 * (sold < 0.36 ? 1 : 0)
            share = sold < 0.36 ? 1 - easeIn(span(sold, 0.12, 0.36)) : spring(sold, 0.5, 0.62, 17)
          } else if (t < lands) {
            const gone = span(t, goes(slot, k, each), goes(slot, k, each) + 0.3)
            up = easeIn(gone) * 0.45
            share = 1 - easeIn(gone)
          } else {
            const back = returns(slot, k)
            const kept = t < back && t < lands + 0.12 + slot.away * 0.055 ? 1 : 0
            const before = 1 - easeIn(span(lands, goes(slot, k, each), goes(slot, k, each) + 0.3))
            share = before > 0.01 ? 1 : spring(t, back, 0.62, 16)
            up = before > 0.01 ? 0 : (1 - easeOut(span(t, back, back + 0.2))) * 0.3
            share = Math.max(share, kept * before)
          }
          // A jump runs along the wall as the logo lands and as the words that name it do.
          for (const [when, high] of [
            [lands, 0.16],
            [landsAgain, 0.2],
            [handled, 0.16]
          ] as const) {
            const jump = span(t, when + slot.away * 0.05, when + slot.away * 0.05 + 0.36)
            up += hop(jump) * high
          }
          if (slot.due && !last) {
            up += hop(span(t, due + slot.away * 0.028, due + slot.away * 0.028 + 0.4)) * 0.2
          }
          const pose =
            share <= 0.002
              ? hidden
              : placed(
                  slot,
                  x * size,
                  y * size + up,
                  -0.3 + z * size - (deep - 1.15) / 2,
                  size * share,
                  size * share,
                  (chance(slot.id * 13 + k, 33) - 0.5) * 0.14
                )
          setAll(crowds, n * each + k, pose)
        }
      })
      sent(crowds)
    }

    // Each shelf's light says how it's doing: bright while it's stocked, red once it's out, orange when it's due.
    const lit = last ? 1 : ramp(t, lands - 0.02, lands + 0.4)
    const color = new THREE.Color()
    slots.forEach((slot, i) => {
      const { look } = saying(slot, t)
      if (look === "out") {
        color.set("#ff2a10").multiplyScalar(9)
      } else if (look === "due") {
        const since = t - due - slot.away * 0.028
        color.set("#ff5c14").multiplyScalar(5 + 9 * Math.exp(-since * 4))
      } else {
        color.set("#ffe9cc").multiplyScalar(mixed(7, 9, lit))
        if (look === "calm" && !last) {
          color.multiplyScalar(1 + 1.6 * Math.exp(-Math.max(0, t - lands - 0.15 - slot.away * 0.055) * 5))
        }
      }
      strips.setColorAt(i, color)
    })
    lamps.visible = lit > 0.5

    const landing = last ? landsAgain : lands
    const drop = span(t, landing - 0.36, landing)
    badge.visible = drop > 0
    const since = t - landing
    const squash = since > 0 ? 0.06 * Math.exp(-since * 9) * Math.cos(since * 30) : 0
    badge.position.set(0, (1 - easeIn(drop)) * 17, logo.z)
    badge.scale.set(1 + squash * 0.7, 1 - squash, 1 + squash * 0.7)
    // Its side shows as it stands, until the film goes in to its front.
    const faces = last ? 0 : ramp(t, reveal.to - 1.5, reveal.to - 0.3)
    badge.rotation.set(0, 0.3 * (1 - faces) + (1 - drop) * 0.7, (1 - drop) * 0.2)
  }

  const ourY = foot + home.row * tall
  const middle = logo.h * 0.485 - 0.03
  const front = logo.z + logo.d / 2
  // How close it ends to the carton, with the logo as tall as it is on the screen in the next scene.
  const closest = logo.print / splashed / (2 * Math.tan((15 * Math.PI) / 180))
  // Out from the empty shelf to all of them.
  const out = camera([
    {
      at: hundreds.from,
      eye: [0.25, ourY + 0.62, -radius + 4.1],
      look: [0, ourY + 0.42, -radius],
      fov: 32,
      focus: 4.1,
      aperture: 0.03
    },
    {
      at: wide[0],
      eye: [0.1, ourY + 0.66, -radius + 4.6],
      look: [0, ourY + 0.44, -radius],
      fov: 32,
      focus: 4.6,
      aperture: 0.03
    },
    { at: wide[1], eye: [-0.9, 5.1, -7.6], look: [0, 5.2, -radius], fov: 34, focus: 14.4, aperture: 0.05 },
    { at: runOut[1], eye: [0.4, 6.4, -3.2], look: [0, 6.2, -radius], fov: 34, focus: 18.8, aperture: 0.05 },
    { at: hundreds.to - 0.2, eye: [1, 6.8, 7.4], look: [0, 5.2, -radius], fov: 34, focus: 29, aperture: 0.05 },
    { at: lands, eye: [0.6, 6.4, 8], look: [0, 3.9, -radius], fov: 34, focus: 24, aperture: 0.05 },
    { at: due, eye: [0, 5.6, 6], look: [0, 3.5, -radius], fov: 34, focus: 22, aperture: 0.05 },
    { at: reveal.to - 1.1, eye: [0, 4.6, 4], look: [0, 2.9, logo.z], fov: 34, focus: 16, aperture: 0.05 },
    {
      at: reveal.to,
      eye: [0, middle, front + closest],
      look: [0, middle, front],
      fov: 30,
      focus: closest,
      aperture: 0.004
    }
  ])
  // Along the full shelves, then back to take them all in.
  const close = camera([
    { at: stocked.from, eye: [-9.6, 3.4, -12.6], look: [-13.2, 3.7, -18], fov: 34, focus: 6.4, aperture: 0.05 },
    { at: stocked.from + 2.7, eye: [-2.6, 4, -13.6], look: [-3.4, 4.3, -21.6], fov: 34, focus: 7.9, aperture: 0.05 },
    { at: stocked.from + 6, eye: [1.6, 6.2, 2], look: [0, 6, -radius], fov: 34, focus: 23, aperture: 0.05 },
    { at: landsAgain, eye: [0.8, 6.4, 8], look: [0, 4.2, -radius], fov: 34, focus: 22, aperture: 0.05 },
    { at: landsAgain + 1.4, eye: [-0.8, 5.4, 9.4], look: [0, 3.5, logo.z], fov: 34, focus: 22.4, aperture: 0.4 },
    { at: end.to, eye: [0.5, 4.7, 6], look: [0, 2.95, logo.z], fov: 34, focus: 18.4, aperture: 0.5 }
  ])
  return {
    group,
    pose,
    shot: (t) =>
      t >= stocked.from - 1 ? shaken(close(t), t - landsAgain, 0.12) : shaken(out(t), t - lands, 0.24, 0.6),
    light: (t) => {
      if (t >= stocked.from - 1) {
        return lively
      }
      return {
        ...blend(dim, lively, clamp(ramp(t, lands - 0.02, lands + 0.4))),
        exposure: 1 + 0.35 * (t >= lands ? Math.exp(-(t - lands) * 6) : 0)
      }
    },
    reach: () => ({ center: new THREE.Vector3(0, 5, -14), radius: 16 })
  }
}
