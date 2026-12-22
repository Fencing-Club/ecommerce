import * as THREE from "three"
import { chance, easeBoth, easeIn, easeOut, hop, mixed, ramp, span } from "../motion"
import { moments, sections } from "../timeline"
import { camera, shaken } from "./camera"
import { closedCartons, labelAt, openCarton, strip, thick } from "./cartons"
import type { Light } from "./cinema"
import {
  at,
  bottleRadius,
  bottleShapes,
  carton,
  crowd,
  engraving,
  ground,
  hidden,
  type Materials,
  mesh,
  paint,
  posed,
  printed,
  sent,
  setAll,
  slab,
  unitLabel
} from "./kit"
import { tide } from "./light"
import type { Set3D } from "./set"
import { warehouse } from "./warehouse"

// The supplier's factory. Bottles come off the line and into a case, which is closed and taped. Then Copacker
// double-checks what was packed as it goes through the gate: two cartons pass, the next is too heavy and is pushed off
// the belt, and the labels land on the one after it.

const { bottles, closes, tape, refused, swept, passes, labels } = moments
const { packing } = sections

// The belt's top, and how wide it is.
const top = 1.1
const wide = 2.7
// Where along it the gate is, and how far apart the cartons on it are.
const gate = 13
const apart = 4.4

// The bottles in the case, back row first, and when each lands.
const perCase = 24
const flight = 0.42
const step = (bottles[1] - bottles[0] - 0.3) / (perCase - 1)
const packed = Array.from({ length: perCase }, (_, i) => ({
  x: ((i % 6) - 2.5) * 0.36,
  z: (Math.floor(i / 6) - 1.5) * 0.352,
  lands: bottles[0] + 0.3 + i * step
}))
// The line they come off, behind the case and above it, and how many have left it: slowly, until the first one goes.
const feed = { x: 1.05, y: 2.4, z: -2.3, apart: 0.42 }
const leftAt = (t: number) => {
  const since = (t - (packed[0]?.lands ?? 0) + flight) / step
  return since < 0 ? since / 4 : since
}

// The cartons that go through the gate, in order: two that pass, the one that doesn't, the one that's labeled, and more
// behind. The film leaves the first case as its tape goes on, and picks them up on their way to the gate.
const heavyAt = 2
const labeled = 3
const line = 8
const cuts = tape[1] + 0.12
// Which carton is at the gate: each stops under it for as long as it's looked at.
const turnOf = (t: number) =>
  mixed(-0.62, 0, ramp(t, cuts, passes[0] - 0.12)) +
  ramp(t, passes[0] + 0.1, passes[1] - 0.06) +
  ramp(t, passes[1] + 0.08, refused - 0.04) +
  ramp(t, swept[1] - 0.12, labels[0] - 0.08) +
  1.5 * easeIn(span(t, packing.to - 0.7, packing.to + 0.15))
const along = (t: number) => (t < cuts ? 0 : gate + turnOf(t) * apart)

const works: Light = {
  ...tide,
  backdrop: new THREE.Color("#86a9ba"),
  above: new THREE.Color("#1f3a4d"),
  halo: new THREE.Color("#e4f3f8"),
  haloPower: 0.35,
  floor: new THREE.Color("#4a6b7c"),
  gloss: 0.34,
  sun: new THREE.Color("#fff6ea"),
  sunPower: 3,
  sunFrom: new THREE.Vector3(-0.62, 1.1, 0.9),
  sky: new THREE.Color("#d8e8f0"),
  skyPower: 1.05,
  haze: [18, 62],
  vignette: 0.24
}

// What was packed in a carton, as the gate reads it.
type Packed = { size: string; weight: string; units: string }
const right: Packed = { size: "56 × 38 × 28 cm", weight: "11.6 kg", units: "24" }
const wrong: Packed = { size: "56 × 47 × 56 cm", weight: "28.4 kg", units: "60" }
const screen = { w: 7.4, h: 1.86 }

// The gate's screen: a carton's size, weight and units, each with a check, or what's wrong in red.
const reading = ({ size, weight, units }: Packed, verdict: "passes" | "refused" | "waits") =>
  printed(2220, 558, (page) => {
    page.fillStyle = "#0c1316"
    page.fillRect(0, 0, 2220, 558)
    const columns = [
      { name: "Size", value: size, x: 70 },
      { name: "Weight", value: weight, x: 1090 },
      { name: "Units", value: units, x: 1730 }
    ]
    for (const { name, value, x } of columns) {
      const bad = verdict === "refused" && name === "Weight"
      const good = verdict === "passes" || (verdict === "refused" && !bad)
      if (bad) {
        page.fillStyle = "#c81e0a"
        page.fillRect(x - 60, 0, 640, 558)
      }
      page.fillStyle = bad ? "#ffd9d2" : "#93a7b0"
      page.font = "500 104px Geist"
      page.fillText(bad ? "Too heavy" : name, x, 172)
      page.fillStyle = verdict === "waits" ? "#5d6e76" : "#ffffff"
      page.font = "700 132px Geist"
      page.letterSpacing = "-5px"
      page.fillText(verdict === "waits" ? "" : value, x, 400)
      page.letterSpacing = "0px"
      if (good) {
        page.strokeStyle = "#37d67a"
        page.lineWidth = 24
        page.lineCap = page.lineJoin = "round"
        page.beginPath()
        const from = x + page.measureText(name).width * (104 / 132) + 60
        page.moveTo(from, 138)
        page.lineTo(from + 32, 170)
        page.lineTo(from + 92, 100)
        page.stroke()
      }
    }
  }).texture

// An arm on the lines behind, picking and placing. `pose` turns its joints.
const arm = (made: Materials, seed: number) => {
  const group = new THREE.Group()
  const joint = (r: number, long: number) => mesh(new THREE.CylinderGeometry(r, r, long, 28).rotateX(1.5708), made.ink)
  group.add(mesh(new THREE.CylinderGeometry(0.75, 0.95, 0.7, 36).translate(0, 0.35, 0), made.ink))
  const waist = at(new THREE.Group(), 0, 0.7, 0)
  const shoulder = at(new THREE.Group(), 0, 0.75, 0)
  const elbow = at(new THREE.Group(), 0, 2.7, 0)
  const wrist = at(new THREE.Group(), 0, 2.2, 0)
  waist.add(mesh(slab(0.95, 1.1, 0.95, 0.2, 4), made.orange), shoulder)
  shoulder.add(joint(0.42, 1.1), mesh(slab(0.52, 2.7, 0.46, 0.18, 4), made.orange), elbow)
  elbow.add(joint(0.36, 0.86), mesh(slab(0.4, 2.2, 0.36, 0.14, 4), made.orange), wrist)
  wrist.add(joint(0.24, 0.6), mesh(slab(0.3, 0.5, 0.3, 0.06, 2), made.ink))
  wrist.add(at(mesh(slab(1.05, 0.12, 0.8, 0.03, 2), made.steel), 0, 0.5, 0))
  wrist.add(at(mesh(slab(1.2, 0.8, 0.95, 0.03, 2), made.card), 0, 0.62, 0))
  group.add(waist)
  return {
    group,
    pose: (t: number) => {
      const beat = t * 1.5 + seed * 1.7
      const reach = (Math.sin(beat * 2) + 1) / 2
      waist.rotation.y = Math.sin(beat) * 1.15
      shoulder.rotation.x = mixed(0.15, 0.75, easeBoth(reach))
      elbow.rotation.x = mixed(1.1, 1.35, reach)
      wrist.rotation.x = Math.PI - shoulder.rotation.x - elbow.rotation.x
    }
  }
}

export const factory = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
  // The hall: other lines at work, under a wall of windows.
  const room = warehouse(made, {
    runs: [
      { x: -20, z: -15, bays: 3, levels: 3 },
      { x: 38, z: -15, bays: 4, levels: 3 }
    ],
    lamps: { y: 11.5, rows: [-6, -13], wide: 90, power: 1.9 },
    belts: [
      { z: -6.2, from: -30, to: 50, speed: 2.8, tall: 1.2 },
      { z: -11.4, from: -30, to: 50, speed: -3.6, tall: 1.2 }
    ]
  })
  group.add(room.group)
  const daylight = new THREE.MeshBasicMaterial({ color: new THREE.Color("#e2f2f7").multiplyScalar(1.15), fog: false })
  const frames = paint("#2c4654", { name: "painted", roughness: 0.8, envMapIntensity: 0.2 })
  group.add(at(mesh(new THREE.PlaneGeometry(140, 26), frames), 10, 8, -21))
  const panes = crowd(new THREE.PlaneGeometry(1.7, 1.7), daylight, 14 * 12)
  panes.castShadow = panes.receiveShadow = false
  for (let i = 0; i < 14 * 12; i++) {
    const bay = Math.floor(i / 12)
    panes.setMatrixAt(
      i,
      posed({ x: -38 + bay * 7.4 + (i % 3) * 1.85, y: 4.2 + (Math.floor(i / 3) % 4) * 1.85, z: -20.9 })
    )
  }
  group.add(panes)
  const arms = [-7, 3.6, 18, 30].map((x, i) => {
    const each = arm(made, i)
    group.add(at(each.group, x, 0, -8.8))
    return each
  })
  // The tanks the steel is finished in, and their pipes.
  for (const x of [-13, -9.4, 9, 12.6, 16.2]) {
    const tank = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, 0.6),
        new THREE.Vector2(1.5, 0.9),
        new THREE.Vector2(1.5, 6),
        new THREE.Vector2(1.25, 6.7),
        new THREE.Vector2(0.4, 7),
        new THREE.Vector2(0.4, 9),
        new THREE.Vector2(0, 9)
      ],
      48
    )
    group.add(at(mesh(tank, made.steel), x, 0, -15.5))
  }
  group.add(at(mesh(new THREE.CylinderGeometry(0.24, 0.24, 90, 20).rotateZ(1.5708), made.orange), 8, 8.6, -14.6))
  group.add(at(mesh(new THREE.CylinderGeometry(0.17, 0.17, 90, 20).rotateZ(1.5708), made.steel), 8, 9.2, -14.2))

  // The belt everything here happens on, with rollers turning along its edge.
  const long = 74
  const middle = 14
  group.add(
    at(mesh(slab(long, 0.24, wide, 0.05, 1), made.ink), middle, top - 0.24, 0),
    at(mesh(slab(long, 0.34, 0.12, 0.05, 2), made.orange), middle, top - 0.3, wide / 2 + 0.06),
    at(mesh(slab(long, 0.34, 0.12, 0.05, 2), made.orange), middle, top - 0.3, -wide / 2 - 0.06)
  )
  const legs = crowd(slab(0.2, top - 0.24, wide - 0.3, 0.03, 1), frames, 19)
  for (let i = 0; i < 19; i++) {
    legs.setMatrixAt(i, posed({ x: middle - long / 2 + 1 + i * 4, y: 0, z: 0 }))
  }
  // Seams across the belt, which show it moving.
  const seams = crowd(slab(0.05, 0.012, wide - 0.1, 0.004, 1), paint("#4a4038", { roughness: 0.7 }), 74)
  seams.castShadow = false
  group.add(legs, seams)

  // The line the bottles come off.
  group.add(
    at(mesh(slab(16, 0.18, 0.72, 0.04, 2), made.ink), feed.x - 7.7, feed.y - 0.18, feed.z),
    at(mesh(slab(16, 0.16, 0.06, 0.03, 2), made.orange), feed.x - 7.7, feed.y - 0.1, feed.z + 0.39),
    at(mesh(slab(16, 0.16, 0.06, 0.03, 2), made.orange), feed.x - 7.7, feed.y - 0.1, feed.z - 0.39),
    at(mesh(slab(2.6, 2.3, 1.7, 0.12, 4), made.white), feed.x - 9.6, feed.y - 0.4, feed.z),
    at(mesh(slab(2.62, 0.3, 1.72, 0.05, 2), made.orange), feed.x - 9.6, feed.y + 1.3, feed.z)
  )
  for (const x of [-0.4, -4, -8, -12]) {
    group.add(at(mesh(slab(0.16, feed.y - 0.18, 0.6, 0.03, 1), frames), feed.x + x, 0, feed.z))
  }

  const open = openCarton(made, closes[0])
  open.group.position.y = top
  group.add(open.group)
  const shapes = bottleShapes(64)
  shapes.body.rotateY(Math.PI)
  const steel = paint("#dedbd6", {
    name: "brushed",
    roughness: 0.26,
    metalness: 1,
    envMapIntensity: 1,
    map: engraving()
  })
  const sticker = new THREE.CylinderGeometry(bottleRadius + 0.002, bottleRadius + 0.002, 0.17, 20, 1, true, 2.42, 1.44)
  sticker.translate(0, 0.2, 0)
  // The case's, and more behind them on the line.
  const units = [
    crowd(shapes.body, steel, perCase + 12),
    crowd(shapes.cap, made.orange, perCase + 12),
    crowd(shapes.loop, made.orange, perCase + 12),
    crowd(sticker, paint("#ffffff", { name: "print", map: unitLabel(), roughness: 0.5 }), perCase + 12)
  ]
  group.add(...units)

  const cartons = closedCartons(made, line)
  const roll = mesh(strip(), made.tape)
  group.add(...cartons.all, roll)

  // The one packed too heavy: sixty bottles, in a carton twice the size.
  const heavy = new THREE.Group()
  const big = { w: carton.w, h: 1.86, d: 2.2 }
  heavy.add(
    mesh(slab(big.w, big.h, big.d, 0.03, 2), made.card),
    at(mesh(slab(big.w + 0.006, 0.01, 0.25, 0.003, 1), made.tape), 0, big.h - 0.006, 0)
  )
  group.add(heavy)
  const pusher = new THREE.Group()
  pusher.add(
    mesh(slab(1.7, 0.7, 0.12, 0.04, 2), made.steel),
    at(mesh(new THREE.CylinderGeometry(0.1, 0.1, 3, 20).rotateX(1.5708), made.steel), 0, 0.35, -1.5)
  )
  group.add(pusher)

  // The gate: a frame over the belt with its screen, and the light that runs over each carton.
  const frame = new THREE.Group()
  for (const side of [-1, 1]) {
    frame.add(at(mesh(slab(0.34, 6.2, 0.4, 0.06, 2), made.ink), side * 3.3, 0, -1.9))
    frame.add(at(mesh(slab(0.6, 0.12, 0.7, 0.03, 2), made.ink), side * 3.3, 0, -1.9))
    for (const y of [1.6, 3.2]) {
      frame.add(at(mesh(slab(0.12, 0.5, 0.3, 0.03, 2), made.steel), side * 3.1, y, -1.72))
    }
  }
  const board = at(new THREE.Group(), 0, 4.95, -1.45)
  board.add(at(mesh(slab(screen.w + 0.22, screen.h + 0.22, 0.24, 0.1, 5), made.ink), 0, -screen.h / 2 - 0.11, 0))
  const readings = [reading(right, "waits"), reading(right, "passes"), reading(wrong, "refused")].map((map) => {
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(screen.w, screen.h),
      new THREE.MeshBasicMaterial({ map, color: new THREE.Color("#ffffff").multiplyScalar(1.5) })
    )
    board.add(at(face, 0, 0, 0.126))
    return face
  })
  frame.add(board)
  group.add(at(frame, gate, 0, 0))
  const beam = new THREE.Mesh(
    new THREE.PlaneGeometry(wide + 0.5, 2.3).rotateY(Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: "#ffffff",
      transparent: true,
      opacity: 0.4,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  )
  const edge = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.05, wide + 0.4),
    new THREE.MeshBasicMaterial({ color: "#ffffff" })
  )
  const lamp = new THREE.PointLight("#ff3a1c", 0, 12, 1.4)
  // Low, so the page over the belt doesn't mirror it.
  lamp.position.set(gate, 0.9, 3.9)
  group.add(beam, edge, lamp)

  const leaves = new THREE.Vector3()

  const pose = (t: number) => {
    room.pose(t)
    arms.forEach((each) => each.pose(t))
    const here = along(t)
    const moving = t < cuts ? 0 : here
    for (let i = 0; i < 74; i++) {
      seams.setMatrixAt(i, posed({ x: middle - long / 2 + ((i + moving) % 74), y: top - 0.004, z: 0 }))
    }
    sent([seams])

    const closed = t >= closes[1]
    const checking = t >= cuts
    open.group.visible = !closed
    open.pose(t)
    const gone = leftAt(t)
    for (let i = 0; i < perCase + 12; i++) {
      const spot = packed[i]
      const waits = i - gone
      if (waits > 0 || !spot) {
        setAll(
          units,
          i,
          waits > 0 && !checking ? posed({ x: feed.x - waits * feed.apart, y: feed.y, z: feed.z }) : hidden
        )
        continue
      }
      const x = span(t, spot.lands - flight, spot.lands)
      const since = t - spot.lands
      const squash = since > 0 ? 1 - 0.1 * Math.exp(-since * 16) * Math.cos(since * 40) : 1
      setAll(
        units,
        i,
        closed
          ? hidden
          : posed({
              x: mixed(feed.x, spot.x, x),
              y: mixed(feed.y, top + thick, easeIn(x) * 0.6 + x * 0.4) + hop(x) * 1.05,
              z: mixed(feed.z, spot.z, x),
              rx: hop(x) * 0.5,
              ry: hop(x) * (chance(i) - 0.5) * 2,
              s: 1,
              sy: squash
            })
      )
    }
    sent(units)

    const strips = ramp(t, tape[0], tape[1])
    roll.visible = strips > 0 && t < tape[1]
    roll.scale.x = Math.max(1e-4, strips)
    roll.position.set((-(1 - strips) * carton.w) / 2, top, 0)

    // The heavy one, off the belt and away once it's refused.
    const push = ramp(t, swept[0], swept[1])
    heavy.visible = checking
    heavy.position.set(here - heavyAt * apart, top - easeIn(span(push, 0.42, 1)) * 3.6, push * 4.2)
    heavy.rotation.x = easeIn(span(push, 0.38, 1)) * 0.9
    const out = ramp(t, swept[0] - 0.12, swept[0]) * (1 - ramp(t, swept[1], swept[1] + 0.3))
    pusher.visible = out > 0
    pusher.position.set(gate, top + 0.3, mixed(-3.6, -1.25, out) + push * 2.3)

    for (let i = 0; i < line; i++) {
      // Before the film cuts to the gate there's only the first case, where it was packed.
      const shown = checking ? i !== heavyAt : i === 0 && closed
      const x = checking ? here - i * apart : 0
      const mine = i === labeled
      const bounce = mine && t > labels[1] ? Math.exp(-(t - labels[1]) * 15) * Math.cos((t - labels[1]) * 38) : 0
      const place = { x, y: top, z: 0, s: 1, sy: 1 - 0.03 * bounce }
      const pose = shown ? posed(place).clone() : hidden
      setAll([cartons.boxes, cartons.prints], i, pose)
      setAll([cartons.tapes], i, t < tape[1] ? hidden : pose)
      // The labels come in from in front of the carton, and land on their words.
      const flown = (n: 0 | 1) => {
        const x = mine ? easeBoth(span(t, labels[n] - 0.42, labels[n])) : 0
        if (x <= 0) {
          return hidden
        }
        const [px, py] = labelAt[n]
        const s = mixed(1.5, 1, easeOut(x))
        // A label turns about the carton's foot, so its own place is taken off where it starts.
        leaves.set(place.x + (n ? 2.4 : -2.4), place.y + 1.9, 3.4)
        return posed({
          x: mixed(leaves.x - px * s, place.x, x),
          y: mixed(leaves.y - py * s, place.y, x),
          z: mixed(leaves.z - carton.d / 2, place.z, x),
          rz: (1 - x) * (n ? -0.4 : 0.35),
          s
        }).clone()
      }
      cartons.boxLabels.forEach((each, network) => {
        setAll([each], i, network === 0 ? flown(0) : hidden)
      })
      setAll([cartons.shipping], i, flown(1))
    }
    sent(cartons.all)

    // The gate's light runs over each carton as it stops, and the screen says how it went.
    const checks = [
      { at: passes[0], good: true, tall: carton.h },
      { at: passes[1], good: true, tall: carton.h },
      { at: refused, good: false, tall: big.h },
      { at: labels[0] - 0.02, good: true, tall: carton.h }
    ]
    const next = checks.find((each) => t < each.at)
    const last = checks.findLast((each) => t >= each.at)
    const over = next && checking ? span(t, next.at - 0.24, next.at) : 0
    const running = over > 0 && over < 1
    beam.visible = edge.visible = running
    beam.position.set(gate + mixed(-1.4, 1.4, over), top + 1.15, 0)
    edge.position.set(beam.position.x, top + (next?.tall ?? 0) + 0.03, 0)
    edge.material.color.set("#9fe8ff").multiplyScalar(4)
    beam.material.color.set("#4fc4ea")
    const since = last ? t - last.at : 0
    lamp.color.set(last?.good ? "#3dff8a" : "#ff2c14")
    lamp.intensity = last?.good ? 2.2 * Math.exp(-since * 3) : 0
    if (last && !last.good) {
      lamp.intensity = 5 * (0.65 + 0.35 * Math.cos(since * 14)) * (1 - ramp(t, swept[1] - 0.1, swept[1] + 0.1))
    }
    const verdict = last?.good ? 1 : 2
    readings.forEach((face, i) => {
      face.visible = i === (last ? verdict : 0)
    })
    board.scale.setScalar(last ? 1 + 0.05 * Math.exp(-since * 11) : 1)
  }

  // Beside a bottle on the line, then up over the case as it fills.
  const start = feed.x + leftAt(packing.from) * feed.apart
  const pack = camera([
    {
      at: packing.from,
      eye: [start + 0.35, feed.y + 0.82, feed.z + 2.5],
      look: [start - 0.32, feed.y + 0.5, feed.z],
      fov: 32,
      focus: 2.5,
      aperture: 0.035
    },
    {
      at: packing.from + 0.4,
      eye: [start + 0.7, feed.y + 1.15, feed.z + 2.9],
      look: [start - 0.1, feed.y + 0.46, feed.z],
      fov: 32,
      focus: 2.9,
      aperture: 0.035
    },
    { at: bottles[0] + 0.7, eye: [-0.2, 6.6, 4.7], look: [-1.15, 1.2, -0.1], fov: 34, focus: 5.6, aperture: 0.05 },
    { at: bottles[1], eye: [-0.3, 6.1, 5.8], look: [-2.15, 1.2, 0], fov: 34, focus: 5.9, aperture: 0.05 },
    { at: cuts, eye: [0.1, 4.6, 7.2], look: [-2.2, 1.25, 0], fov: 34, focus: 6.3, aperture: 0.05 }
  ])
  // At the gate, then in close as the labels land.
  const watch = camera([
    { at: cuts, eye: [gate - 2.2, 3.4, 10.6], look: [gate - 0.5, 3.3, 0], fov: 34, focus: 10, aperture: 0.03 },
    { at: passes[1], eye: [gate - 0.8, 3.5, 10], look: [gate - 0.1, 3.35, 0], fov: 34, focus: 9.4, aperture: 0.02 },
    { at: swept[1] - 0.15, eye: [gate + 0.3, 3.5, 9.4], look: [gate, 3.3, 0], fov: 34, focus: 8.8, aperture: 0.02 },
    { at: labels[0], eye: [gate + 0.35, 2.7, 6], look: [gate, 2.15, 0], fov: 34, focus: 5.3, aperture: 0.03 },
    { at: packing.to - 0.6, eye: [gate + 0.45, 2.5, 5.2], look: [gate, 1.95, 0], fov: 34, focus: 4.5, aperture: 0.03 },
    { at: packing.to, eye: [gate + 3.4, 2.7, 6.4], look: [gate + 4.6, 2, 0], fov: 34, focus: 6, aperture: 0.03 }
  ])
  const shot = (t: number) => (t < cuts ? pack(t) : watch(t))
  return {
    group,
    pose,
    shot: (t) =>
      shaken(shaken(shaken(shot(t), t - refused, 0.03, 0.3), t - labels[0], 0.02, 0.25), t - labels[1], 0.025, 0.25),
    light: () => works,
    reach: (t) => ({
      center: new THREE.Vector3(t < cuts ? 0 : gate, 1.6, -0.5),
      radius: t < cuts ? 3.6 : 6.5
    })
  }
}
