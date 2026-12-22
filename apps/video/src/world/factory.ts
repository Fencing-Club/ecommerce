import * as THREE from "three"
import { chance, easeBoth, easeIn, easeOut, hop, mixed, ramp, span, spring } from "../motion"
import places from "../screens.json"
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
import { flash, show, window3D } from "./screens"
import type { Set3D } from "./set"
import { warehouse } from "./warehouse"

// The supplier's factory. Bottles come off the line and into a case, which is closed, taped and sent down the belt. At
// the gate Copacker checks every carton against Amazon's requirements: one packed too heavy is refused and pushed off,
// and the next goes through. Then its labels are made, and land on it.

const { bottles, closes, tape, measured, refused, swept, passes, packet, picked, labels } = moments
const { packing, labels: checking } = sections

// The belt's top, and how wide it is.
const top = 1.1
const wide = 2.7
// Where along it the gate and the labels are.
const gate = 13
const station = 23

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

// How far along the belt the packed carton is, and the one ahead of it.
const along = (t: number) =>
  mixed(0, 9.1, ramp(t, tape[1] + 0.05, 55.1)) +
  (gate - 9.1) * ramp(t, swept[0] + 0.25, passes[0] - 0.05) +
  (station - gate) * ramp(t, passes[1] + 0.3, packet + 0.05) +
  22 * easeIn(span(t, checking.to - 0.62, checking.to + 0.1))
const ahead = (t: number) => mixed(4.4, gate, ramp(t, tape[1] - 0.1, 54.95))
// More of them, each a little behind the last.
const followers = 5

// The page as it's shown: only its columns and what's wrong with the carton.
const crop = { x: 52, width: 727 }
const refusal = { width: crop.width, height: 160 }
const passing = { width: crop.width, height: places.passed.size.height }
const packetPart = { width: 452, height: 206 }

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

// A sign that's dark until a carton passes, then green with a check.
const sign = (name: string) => {
  const face = (on: boolean) =>
    printed(1200, 480, (context) => {
      context.fillStyle = on ? "#16a34a" : "#24323a"
      context.fillRect(0, 0, 1200, 480)
      context.fillStyle = context.strokeStyle = on ? "#ffffff" : "#6f838d"
      context.font = "700 290px Geist"
      context.letterSpacing = "-8px"
      context.textBaseline = "middle"
      const text = context.measureText(name).width
      const start = (1200 - text - (on ? 270 : 0)) / 2
      context.fillText(name, start, 254)
      if (on) {
        context.lineWidth = 46
        context.lineCap = context.lineJoin = "round"
        context.beginPath()
        context.moveTo(start + text + 76, 244)
        context.lineTo(start + text + 142, 312)
        context.lineTo(start + text + 262, 168)
        context.stroke()
      }
    }).texture
  const panel = (texture: THREE.Texture, power: number) => {
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 0.96),
      paint("#0a0a0a", { map: texture, emissive: "#ffffff", emissiveMap: texture, emissiveIntensity: power })
    )
    plate.position.z = 0.09
    return plate
  }
  return { off: panel(face(false), 0.55), on: panel(face(true), 1.25) }
}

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
    ],
    dust: { count: 90, wide: 50, tall: 6, near: 5, far: -7 }
  })
  group.add(room.group)
  const daylight = new THREE.MeshBasicMaterial({ color: new THREE.Color("#e2f2f7").multiplyScalar(1.15), fog: false })
  const frames = paint("#2c4654", { roughness: 0.8, envMapIntensity: 0.2 })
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
  const steel = paint("#dedbd6", { roughness: 0.26, metalness: 1, envMapIntensity: 1, map: engraving() })
  const sticker = new THREE.CylinderGeometry(bottleRadius + 0.002, bottleRadius + 0.002, 0.17, 20, 1, true, 2.42, 1.44)
  sticker.translate(0, 0.2, 0)
  // The case's, and more behind them on the line.
  const units = [
    crowd(shapes.body, steel, perCase + 12),
    crowd(shapes.cap, made.orange, perCase + 12),
    crowd(shapes.loop, made.orange, perCase + 12),
    crowd(sticker, paint("#ffffff", { map: unitLabel(), roughness: 0.5 }), perCase + 12)
  ]
  group.add(...units)

  const cartons = closedCartons(made, 1 + followers)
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
    at(mesh(new THREE.CylinderGeometry(0.1, 0.1, 3, 20).rotateX(1.5708), made.steel), 0, 0.35, 1.5)
  )
  group.add(pusher)

  // The gate: a frame over the belt, two signs, and the light that runs over each carton.
  const frame = new THREE.Group()
  for (const side of [-1, 1]) {
    frame.add(at(mesh(slab(0.3, 5.2, 0.3, 0.05, 2), made.ink), side * 3.1, 0, -1.8))
  }
  frame.add(at(mesh(slab(6.5, 0.34, 0.5, 0.06, 2), made.orange), 0, 5.1, -1.7))
  const signs = ["FBA", "AWD"].map((name, i) => {
    const { off, on } = sign(name)
    const plate = new THREE.Group()
    plate.add(at(mesh(slab(2.52, 1.08, 0.16, 0.07, 4), made.ink), 0, -0.54, 0), off, on)
    plate.position.set((i - 0.5) * 2.86, 4.28, 0.1)
    frame.add(plate)
    for (const x of [-0.9, 0.9]) {
      frame.add(at(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 12), made.ink), plate.position.x + x, 5.05, 0.05))
    }
    return { plate, off, on }
  })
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

  // What Copacker says about each.
  const table = (name: "refused" | "passed", size: { width: number; height: number }, color: string, since: number) =>
    window3D(made, size, 6.7, (page, t) => {
      page.translate(-crop.x, 0)
      show(page, name)
      const lit = 0.16 * Math.exp(-Math.max(0, t - since) * 5)
      flash(page, { x: 0, y: 0, width: 828, height: size.height }, color, lit, 0)
    })
  const no = table("refused", refusal, "#dc2626", refused)
  const yes = table("passed", passing, "#16a34a", passes[0])
  const tall = (size: { width: number; height: number }) => (6.7 * size.height) / size.width
  group.add(no.group, yes.group)

  // The packet, whose labels come off their buttons.
  const kinds = [places.packet.cartons, places.packet.carriers]
  const page = window3D(made, packetPart, 4.7, (sheet, t) => {
    show(sheet, "packet")
    kinds.forEach((kind, i) => {
      const since = t - (picked[i] ?? 0)
      flash(sheet, kind, "#f04e06", since > 0 ? 0.12 + 0.3 * Math.exp(-since * 5) : 0)
    })
  })
  group.add(page.group)
  const off = kinds.map((kind) => page.spot(kind.x + kind.width / 2, kind.y + kind.height / 2, 0.05))
  const leaves = new THREE.Vector3()

  const pose = (t: number) => {
    room.pose(t)
    arms.forEach((each) => each.pose(t))
    const here = along(t)
    // The ones behind catch up on the way.
    const behind = 9 * (1 - ramp(t, tape[1] + 0.1, 55.1))
    for (let i = 0; i < 74; i++) {
      seams.setMatrixAt(i, posed({ x: middle - long / 2 + ((i + here) % 74), y: top - 0.004, z: 0 }))
    }
    sent([seams])

    const closed = t >= closes[1]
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
          waits > 0 && t < closes[1] + 1.2 ? posed({ x: feed.x - waits * feed.apart, y: feed.y, z: feed.z }) : hidden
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
    heavy.visible = t > closes[1]
    heavy.position.set(ahead(t), top - easeIn(span(push, 0.45, 1)) * 2.4, -push * 5.6)
    heavy.rotation.x = -easeIn(span(push, 0.4, 1)) * 0.8
    const out = ramp(t, swept[0] - 0.12, swept[0]) * (1 - ramp(t, swept[1], swept[1] + 0.3))
    pusher.visible = out > 0
    pusher.position.set(gate, top + 0.3, mixed(3.4, 1.2, out) - push * 2.3)

    const page3D = ramp(t, packet - 0.15, packet + 0.35)
    const shut = easeIn(span(t, checking.to - 0.7, checking.to - 0.2))
    page.group.visible = page3D > 0 && shut < 1
    page.group.position.set(station, mixed(6.4, 3.62, page3D) + shut * 4, 0.35)
    page.group.rotation.x = (1 - page3D) * -0.7
    if (page.group.visible) {
      page.group.updateMatrixWorld()
      page.update(t)
    }

    for (let i = 0; i <= followers; i++) {
      const first = i === 0
      const x = here - i * 3.1 - (first ? 0 : 0.3 + behind)
      const shown = !first || closed
      const bounce = first && t > labels[1] ? Math.exp(-(t - labels[1]) * 15) * Math.cos((t - labels[1]) * 38) : 0
      const place = { x, y: top, z: 0, s: 1, sy: 1 - 0.03 * bounce }
      const pose = shown ? posed(place).clone() : hidden
      setAll([cartons.boxes, cartons.prints], i, pose)
      setAll([cartons.tapes], i, first && t < tape[1] ? hidden : pose)
      // Each of the first carton's labels comes off its button on the page, and down to its place.
      const flown = (n: 0 | 1) => {
        const x = first ? easeBoth(span(t, (picked[n] ?? 0) + 0.12, labels[n])) : 0
        if (x <= 0) {
          return hidden
        }
        leaves.copy(off[n] ?? leaves).applyMatrix4(page.group.matrixWorld)
        const [px, py] = labelAt[n]
        const s = mixed(0.45, 1, easeOut(x))
        // A label turns about the carton's foot, so its own place is taken off where it starts.
        return posed({
          x: mixed(leaves.x - px * s, place.x, x),
          y: mixed(leaves.y - py * s, place.y, x),
          z: mixed(leaves.z - carton.d / 2, place.z, x) + hop(x) * 1.3,
          rz: hop(x) * (n ? -0.2 : 0.16),
          s
        }).clone()
      }
      cartons.boxLabels.forEach((each, network) => {
        setAll([each], i, network === 0 ? flown(0) : hidden)
      })
      setAll([cartons.shipping], i, flown(1))
    }
    sent(cartons.all)

    // The gate's light runs over each carton, and says how it went.
    const over = t < swept[1] ? span(t, measured[0], measured[1]) : span(t, passes[0] - 0.42, passes[0])
    const bad = t >= refused && t < swept[1]
    const good = t >= passes[0]
    const running = over > 0 && over < 1
    beam.visible = edge.visible = running
    const from = t < swept[1] ? gate : here
    beam.position.set(from + mixed(-1.4, 1.4, over), top + 1.15, 0)
    edge.position.set(beam.position.x, top + (t < swept[1] ? big.h : carton.h) + 0.03, 0)
    edge.material.color.set("#9fe8ff").multiplyScalar(4)
    beam.material.color.set("#4fc4ea")
    lamp.color.set(good ? "#3dff8a" : "#ff2c14")
    lamp.intensity = bad ? 60 * (0.65 + 0.35 * Math.cos((t - refused) * 14)) : 0
    if (good) {
      lamp.intensity = 16 * Math.exp(-(t - passes[0]) * 2.2)
    }
    signs.forEach(({ plate, off: dark, on }, i) => {
      const lit = t >= (passes[i] ?? 0)
      dark.visible = !lit
      on.visible = lit
      plate.scale.setScalar(1 + 0.12 * Math.exp(-Math.max(0, t - (passes[i] ?? 0)) * 9) * (lit ? 1 : 0))
    })
    const told = spring(t, refused - 0.05, 0.75, 15) * (1 - ramp(t, swept[0] + 0.05, swept[0] + 0.35))
    no.group.visible = told > 0.01
    no.group.position.set(gate, top + big.h + 0.24 + tall(refusal) / 2, 1.5)
    no.group.scale.setScalar(Math.max(1e-3, mixed(0.8, 1, told)) * (told > 0.01 ? 1 : 0))
    const cleared = spring(t, passes[0] - 0.08, 0.75, 15) * (1 - ramp(t, passes[1] + 0.42, passes[1] + 0.7))
    yes.group.visible = cleared > 0.01
    yes.group.position.set(gate, top + carton.h + 0.24 + tall(passing) / 2, 1.05)
    yes.group.scale.setScalar(Math.max(1e-3, mixed(0.8, 1, cleared)))
    if (no.group.visible) {
      no.update(t)
    }
    if (yes.group.visible) {
      yes.update(t)
    }
  }

  // Beside a bottle on the line, up over the case as it fills, along the belt with it to the gate, then to its labels.
  const start = feed.x + leftAt(packing.from) * feed.apart
  const shot = camera([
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
    { at: bottles[1], eye: [0.6, 6.1, 5.5], look: [-1.25, 1.2, 0], fov: 34, focus: 5.9, aperture: 0.05 },
    { at: tape[1], eye: [1, 4.5, 7], look: [-1.3, 1.25, 0], fov: 34, focus: 6.3, aperture: 0.05 },
    { at: 55.1, eye: [11.6, 4.2, 11], look: [11.9, 3.05, 0], fov: 32, focus: 10.6, aperture: 0.05 },
    { at: refused - 0.1, eye: [12.7, 3.8, 9.6], look: [12.8, 3.1, 0], fov: 32, focus: 8.8, aperture: 0.04 },
    { at: refused + 0.35, eye: [gate, 3.6, 9.2], look: [gate, 3.5, 0], fov: 32, focus: 7.4, aperture: 0.02 },
    { at: swept[0], eye: [gate, 3.6, 9], look: [gate, 3.5, 0], fov: 32, focus: 7.2, aperture: 0.02 },
    { at: passes[0] - 0.1, eye: [gate, 3.7, 9.9], look: [gate, 3.4, 0], fov: 32, focus: 8.4, aperture: 0.02 },
    { at: passes[1] + 0.35, eye: [gate, 3.7, 9.7], look: [gate, 3.4, 0], fov: 32, focus: 8.1, aperture: 0.02 },
    { at: packet + 0.25, eye: [station, 3.5, 7.9], look: [station, 3.02, 0], fov: 32, focus: 7.1, aperture: 0.02 },
    { at: picked[1], eye: [station, 3.4, 7.6], look: [station, 3, 0], fov: 32, focus: 6.7, aperture: 0.02 },
    { at: labels[1], eye: [station + 0.3, 2.6, 5.2], look: [station, 2, 0], fov: 32, focus: 4.5, aperture: 0.03 },
    {
      at: checking.to - 0.55,
      eye: [station + 0.35, 2.55, 5.1],
      look: [station + 0.02, 1.95, 0],
      fov: 32,
      focus: 4.4,
      aperture: 0.03
    },
    { at: checking.to, eye: [station + 4, 2.7, 6.4], look: [station + 5.5, 2, 0], fov: 32, focus: 6, aperture: 0.03 }
  ])
  return {
    group,
    pose,
    shot: (t) =>
      shaken(shaken(shaken(shot(t), t - refused, 0.03, 0.3), t - labels[0], 0.02, 0.25), t - labels[1], 0.025, 0.25),
    light: () => works,
    reach: (t) => ({
      center: new THREE.Vector3(t < tape[1] ? 0 : shot(t).target.x, 1.6, -0.5),
      radius: mixed(3.6, 6.5, ramp(t, tape[1], tape[1] + 0.8))
    })
  }
}
