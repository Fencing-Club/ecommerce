import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { networks } from "../data"
import { chance, easeBoth, easeIn, easeOut, hop, mixed, ramp, span } from "../motion"
import places from "../screens.json"
import { moments, sections } from "../timeline"
import { camera, shaken } from "./camera"
import {
  at,
  bottleRadius,
  bottleShapes,
  boxLabel,
  carton,
  crowd,
  engraving,
  ground,
  hidden,
  lit,
  type Materials,
  mesh,
  paint,
  posed,
  printed,
  sent,
  setAll,
  shippingLabel,
  slab,
  unitLabel
} from "./kit"
import { tide } from "./light"
import { flash, show, window3D } from "./screens"
import type { Set3D } from "./set"
import { hall, warehouse } from "./warehouse"

// One case, packed, closed, taped and labeled, then all 160 of the order's cartons, which part into the three warehouses
// they're going to.

const { bottles, closes, tape, packet, picked, labels, wall, parts } = moments
const { packing, split } = sections
const thick = 0.03
// Where a carton's two labels go on its front.
const labelAt = [
  [-0.52, 0.72],
  [0.68, 0.58]
] as const

// The bottles in the case, back row first, and when each lands.
const perCase = 24
const packed = Array.from({ length: perCase }, (_, i) => ({
  x: ((i % 6) - 2.5) * 0.36,
  z: (Math.floor(i / 6) - 1.5) * 0.352,
  lands: bottles[0] + 0.3 + (i / (perCase - 1)) * (bottles[1] - bottles[0] - 0.3)
}))

// Every carton: which warehouse it's bound for, and its place in the wall. The first is the one just packed.
const across = [3, 4, 5]
const deep = [3, 2, 3]
const tall = 5
const wide = carton.w + 0.02
const cartons = networks
  .flatMap((_, block) => {
    const before = across.slice(0, block).reduce((sum, columns) => sum + columns, 0)
    return Array.from({ length: (across[block] ?? 0) * (deep[block] ?? 0) * tall }, (_unused, i) => {
      const column = i % (across[block] ?? 1)
      const row = Math.floor(i / (across[block] ?? 1)) % tall
      const layer = Math.floor(i / ((across[block] ?? 1) * tall))
      return { block, x: (before + column - 2) * wide, row, layer }
    })
  })
  .sort((a, b) => rank(a) - rank(b))
  .map((place, i) => ({
    ...place,
    lands: wall + 0.3 + Math.abs(place.x) * 0.032 + place.row * 0.15 + place.layer * 0.03 + chance(i, 2) * 0.07
  }))
function rank({ x, row, layer }: { x: number; row: number; layer: number }) {
  return Math.abs(x) < 0.01 && row === 0 && layer === 0 ? 0 : 1
}

// How far each warehouse's block has moved from the wall: apart, then away.
const shift = (block: number, t: number) =>
  (block - 1) * 2.1 * ramp(t, parts, parts + 0.7) +
  easeIn(span(t, split.to - 0.58 + (2 - block) * 0.09, split.to + 0.02)) * 46
const centers = [-wide, 2.5 * wide, 7 * wide]
// The top of a warehouse's block, for its sign.
export const blockTop = (block: number, t: number) =>
  new THREE.Vector3((centers[block] ?? 0) + shift(block, t), tall * carton.h, 0)

const frontPrint = () =>
  printed(2220, 1120, (context) => {
    context.strokeStyle = context.fillStyle = "#6d4a26"
    context.globalAlpha = 0.85
    context.lineWidth = 12
    context.lineJoin = "round"
    context.beginPath()
    context.moveTo(108, 1000)
    context.lineTo(168, 910)
    context.lineTo(204, 956)
    context.lineTo(236, 920)
    context.lineTo(292, 1000)
    context.stroke()
    context.font = "700 92px Geist"
    context.letterSpacing = "6px"
    context.fillText("RIDGELINE", 330, 998)
  }).texture

const middle = 3.5 * wide
export const caseShot = camera([
  { at: packing.from, eye: [-0.3, 5.6, 4.3], look: [-1.15, 0.1, 0.3], fov: 34, focus: 5.6, aperture: 0.05 },
  { at: bottles[1], eye: [0.6, 5, 5.1], look: [-1.25, 0.1, 0.3], fov: 34, focus: 5.9, aperture: 0.05 },
  { at: tape[1], eye: [1, 3.3, 6.5], look: [-1.45, 0.15, 0.2], fov: 32, focus: 6.3, aperture: 0.05 },
  { at: packet + 0.15, eye: [0.2, 1.75, 6.9], look: [-1.3, 1.02, 0], fov: 30, focus: 6.3, aperture: 0.04 },
  // In on the page as its labels are picked, and back out with them.
  { at: picked[0] - 0.6, eye: [-2.1, 1.5, 4.7], look: [-2.55, 1.24, 0.2], fov: 30, focus: 4.4, aperture: 0.04 },
  { at: picked[1], eye: [-2, 1.5, 4.5], look: [-2.5, 1.22, 0.2], fov: 30, focus: 4.2, aperture: 0.04 },
  { at: labels[0] - 0.05, eye: [0, 1.6, 6.5], look: [-1.4, 0.98, 0], fov: 30, focus: 5.9, aperture: 0.04 },
  { at: labels[1] + 0.1, eye: [0, 1.4, 5.7], look: [-1.3, 0.84, 0], fov: 30, focus: 4.9, aperture: 0.05, hold: true },
  { at: wall - 0.05, eye: [0, 1.4, 5.65], look: [-1.29, 0.84, 0], fov: 30, focus: 4.9, aperture: 0.05, hold: true },
  { at: parts - 0.1, eye: [middle - 1.5, 6.6, 29], look: [middle, 4.3, 0], fov: 34, focus: 29, aperture: 0.04 },
  { at: parts + 1.1, eye: [middle - 0.6, 7.6, 34], look: [middle, 4.9, 0], fov: 34, focus: 33.5, aperture: 0.04 },
  { at: split.to, eye: [middle + 0.6, 7.2, 32.8], look: [middle, 4.9, 0], fov: 34, focus: 32.4, aperture: 0.04 }
])

export const cases = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
  // The supplier's floor, with more cartons on their way, then the whole hall behind the wall of them.
  const floor = warehouse(made, {
    runs: hall(-13, 13, 3),
    lamps: { y: 10.6, rows: [-5, -12, -19], wide: 34 },
    belts: [
      { z: -3.6, from: -15, to: 15, speed: 2.8 },
      { z: -6.6, from: -15, to: 15, speed: -3.6 }
    ],
    dust: { count: 100, wide: 12, tall: 6, near: 5, far: -7 }
  })
  const yard = warehouse(made, {
    runs: [
      { x: middle, z: -17, bays: 15, levels: 8 },
      { x: middle, z: -28, bays: 19, levels: 9 }
    ],
    lamps: { y: 19.4, rows: [-6, -15, -24], wide: 84 },
    robots: [
      { z: 5.6, from: middle - 30, to: middle + 30, speed: 7, count: 5 },
      { z: -9, from: middle - 34, to: middle + 34, speed: -6, count: 6 }
    ]
  })
  group.add(floor.group, yard.group)

  // The open case.
  const open = new THREE.Group()
  const { w, h, d } = carton
  open.add(
    mesh(slab(w, thick, d, 0.01, 1), made.card),
    at(mesh(slab(w, h, thick, 0.01, 1), made.card), 0, 0, d / 2 - thick / 2),
    at(mesh(slab(w, h, thick, 0.01, 1), made.card), 0, 0, -d / 2 + thick / 2),
    at(mesh(slab(thick, h, d - thick * 2, 0.01, 1), made.card), w / 2 - thick / 2, 0, 0),
    at(mesh(slab(thick, h, d - thick * 2, 0.01, 1), made.card), -w / 2 + thick / 2, 0, 0)
  )
  // Each flap turns on its fold. The short ones close first.
  const flap = (long: number, x: number, z: number, turn: number) => {
    const fold = at(new THREE.Group(), x, h, z)
    fold.rotation.y = turn
    const leaf = new THREE.Group()
    leaf.add(at(mesh(slab(long, thick * 0.8, d / 2 - 0.01, 0.008, 1), made.card), 0, 0, -d / 4))
    fold.add(leaf)
    open.add(fold)
    return leaf
  }
  const flaps = [
    { leaf: flap(d - 0.02, -w / 2, 0, -Math.PI / 2), from: closes[0], lift: 0 },
    { leaf: flap(d - 0.02, w / 2, 0, Math.PI / 2), from: closes[0] + 0.05, lift: 0 },
    { leaf: flap(w - 0.01, 0, -d / 2, Math.PI), from: closes[0] + 0.2, lift: thick * 0.8 },
    { leaf: flap(w - 0.01, 0, d / 2, 0), from: closes[0] + 0.26, lift: thick * 0.8 }
  ]
  group.add(open)

  const shapes = bottleShapes(48)
  shapes.body.rotateY(Math.PI)
  const steel = paint("#dedbd6", { roughness: 0.26, metalness: 1, envMapIntensity: 1, map: engraving() })
  const sticker = new THREE.CylinderGeometry(bottleRadius + 0.002, bottleRadius + 0.002, 0.17, 20, 1, true, -0.72, 1.44)
  sticker.translate(0, 0.2, 0)
  const units = [
    crowd(shapes.body, steel, perCase),
    crowd(shapes.cap, made.orange, perCase),
    crowd(shapes.loop, made.orange, perCase),
    crowd(sticker, paint("#ffffff", { map: unitLabel(), roughness: 0.5 }), perCase)
  ]
  group.add(...units)

  // The closed cartons, with their tape, print and two labels.
  const box = slab(w - 0.012, h - 0.008, d - 0.012, 0.022, 2)
  const strip = slab(w, 0.006, 0.25, 0.002, 1)
  strip.translate(0, h - 0.006, 0)
  const drop = (side: number) => {
    const end = slab(0.006, 0.26, 0.25, 0.002, 1)
    end.translate((side * (w - 0.004)) / 2, h - 0.26, 0)
    return end
  }
  const taped = mergeGeometries([strip, drop(1), drop(-1)])
  const face = (width: number, height: number, x: number, y: number) => {
    const plane = new THREE.PlaneGeometry(width, height)
    plane.translate(x, y, d / 2)
    return plane
  }
  const decal = (texture: THREE.Texture, power: number) =>
    paint("#ffffff", {
      map: texture,
      transparent: true,
      roughness: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      ...(power ? lit(texture, power) : {})
    })
  const total = cartons.length
  const boxes = crowd(box, made.card, total)
  const tapes = crowd(taped, made.tape, total)
  const prints = crowd(face(w, h, 0, h / 2), decal(frontPrint(), 0), total)
  const boxLabels = networks.map((network) =>
    crowd(
      face(0.9, 0.6, ...labelAt[0]),
      decal(boxLabel(network.name === "GWD in China" ? "GWD" : network.name, 1, network.cartons), 0.2),
      total
    )
  )
  const shipping = crowd(face(0.62, 0.93, ...labelAt[1]), decal(shippingLabel(), 0.2), total)
  for (const flat of [prints, shipping, ...boxLabels]) {
    flat.castShadow = false
  }
  group.add(boxes, tapes, prints, shipping, ...boxLabels)
  const roll = mesh(strip.clone(), made.tape)
  group.add(roll)

  // The app's page of labels, which the first carton's come off.
  const kinds = [places.packet.cartons, places.packet.carriers]
  const labelsPage = window3D(made, { width: places.packet.size.width, height: 420 }, 2.6, (page, t) => {
    show(page, "packet")
    kinds.forEach((kind, i) => {
      const since = t - (picked[i] ?? 0)
      flash(page, kind, "#f04e06", since > 0 ? 0.1 + 0.3 * Math.exp(-since * 5) : 0)
    })
  })
  group.add(labelsPage.group)
  const off = kinds.map((kind) => labelsPage.spot(kind.x + kind.width / 2, kind.y + kind.height / 2, 0.05))
  const leaves = new THREE.Vector3()

  const pose = (t: number) => {
    const back = t >= wall + 0.2
    floor.group.visible = !back
    yard.group.visible = back
    ;(back ? yard : floor).pose(t)
    const closed = t >= closes[1]
    open.visible = !closed
    flaps.forEach(({ leaf, from, lift }) => {
      const x = ramp(t, from, from + 0.34)
      leaf.rotation.x = mixed(3.85, 0, x)
      leaf.position.y = lift
    })
    packed.forEach(({ x, z, lands }, i) => {
      const fall = span(t, lands - 0.3, lands)
      const since = t - lands
      const squash = since > 0 ? 1 - 0.1 * Math.exp(-since * 16) * Math.cos(since * 40) : 1
      setAll(
        units,
        i,
        closed || fall <= 0
          ? hidden
          : posed({
              x,
              y: thick + (1 - easeIn(fall)) * 3.4,
              z,
              ry: (1 - fall) * (chance(i) - 0.5) * 3,
              s: 1,
              sy: squash
            })
      )
    })
    sent(units)

    const strips = ramp(t, tape[0], tape[1])
    roll.visible = strips > 0 && t < tape[1]
    roll.scale.x = Math.max(1e-4, strips)
    roll.position.x = (-(1 - strips) * w) / 2

    const open3D = ramp(t, packet - 0.1, packet + 0.6)
    const shut = easeIn(span(t, labels[0] + 0.1, labels[1] + 0.1))
    labelsPage.group.visible = open3D > 0 && shut < 1
    labelsPage.group.position.set(mixed(-6, -2.8, open3D) - shut * 3.6, 0.98, 0.35)
    labelsPage.group.rotation.set(0, mixed(1.2, 0.2, open3D), 0)
    if (labelsPage.group.visible) {
      labelsPage.group.updateMatrixWorld()
      labelsPage.update(t)
    }

    cartons.forEach(({ block, x, row, layer, lands }, i) => {
      const first = i === 0
      const fall = first ? 1 : span(t, lands - 0.32, lands)
      const since = first ? t - labels[1] : t - lands
      const bounce = since > 0 ? Math.exp(-since * 15) * Math.cos(since * 38) : 0
      const hopped = hop(span(t, parts + block * 0.05, parts + block * 0.05 + 0.4)) * 0.22
      const here = {
        x: x + shift(block, t),
        y: row * (h + 0.004) + (1 - easeIn(fall)) * 6 + hopped,
        z: -layer * (d + 0.02),
        s: 1,
        sy: 1 - (first ? 0.03 : 0.05) * bounce
      }
      const shown = first ? closed : fall > 0
      const pose = shown ? posed(here).clone() : hidden
      setAll([boxes], i, pose)
      setAll([tapes], i, first && t < tape[1] ? hidden : pose)
      const front = layer === 0
      setAll([prints], i, front ? pose : hidden)
      // The rest get their labels in a wave.
      const wave = lands + 0.22
      const stuck = (when: number) => {
        const x = span(t, when - 0.2, when)
        return !front || x <= 0
          ? hidden
          : posed({
              ...here,
              z: here.z + (1 - easeIn(x)) * 1.2,
              s: easeOut(x)
            }).clone()
      }
      // Each of the first carton's labels comes off its button on the page, and across to its place.
      const flown = (n: 0 | 1) => {
        const x = easeBoth(span(t, (picked[n] ?? 0) + 0.12, labels[n]))
        if (x <= 0) {
          return hidden
        }
        leaves.copy(off[n] ?? leaves).applyMatrix4(labelsPage.group.matrixWorld)
        const [px, py] = labelAt[n]
        const s = mixed(0.35, 1, easeOut(x))
        // A label turns about the carton's foot, so its own place is taken off where it starts.
        return posed({
          x: mixed(leaves.x - px * s, here.x, x),
          y: mixed(leaves.y - py * s, here.y, x) + hop(x) * 0.35,
          z: mixed(leaves.z - d / 2, here.z, x) + hop(x) * 1.1,
          rz: hop(x) * (n ? -0.2 : 0.16),
          s
        }).clone()
      }
      const [one, two] = first ? [flown(0), flown(1)] : [stuck(wave), stuck(wave + 0.1)]
      boxLabels.forEach((each, network) => {
        setAll([each], i, network === block ? one : hidden)
      })
      setAll([shipping], i, two)
    })
    sent([boxes, tapes, prints, shipping, ...boxLabels])
  }

  return {
    group,
    pose,
    shot: (t) => shaken(shaken(caseShot(t), t - labels[0], 0.025, 0.25), t - labels[1], 0.03, 0.25),
    light: (t) => ({
      ...tide,
      // The light comes round to the front, where the labels are.
      sunFrom: new THREE.Vector3(-0.62, 1.05, 0.95),
      haze: [mixed(14, 40, ramp(t, wall, wall + 1.1)), mixed(46, 110, ramp(t, wall, wall + 1.1))]
    }),
    reach: (t) => {
      const far = ramp(t, wall, wall + 0.7)
      return { center: new THREE.Vector3(mixed(0, middle, far), mixed(0.6, 2.4, far), 0), radius: mixed(3, 18, far) }
    }
  }
}
