import * as THREE from "three"
import { networks } from "../data"
import { chance, easeBoth, easeIn, hop, mixed, ramp, span } from "../motion"
import { moments, sections } from "../timeline"
import { camera } from "./camera"
import { closedCartons } from "./cartons"
import {
  at,
  carton,
  crowd,
  hidden,
  type Materials,
  mesh,
  paint,
  posed,
  printed,
  sent,
  setAll,
  sheet,
  slab,
  words
} from "./kit"
import { berth, box, ribbed, tones } from "./ship"

// The quay beside the ship, at the ship's own scale. The order's 160 cartons part into the three warehouses they're
// going to, and slide into a container each. Then the first is lifted aboard, to its place on the ship.

const { parts, loads, lifts } = moments
const { from, to } = sections.split

// The quay's top, and where the containers' doors are.
const quay = 0.9
const doors = 8.4
// A carton, next to a container.
const small = 0.096
const w = carton.w * small + 0.002
const h = carton.h * small + 0.0004
const d = carton.d * small + 0.002
const floor = 0.05
const homes = [berth[0] - 1.42, berth[0], berth[0] + 1.42] as const
const middle = berth[0]

// Every carton: which warehouse it's bound for and its place in that block, and in the wall they all start in.
const tall = 5
const across = [3, 4, 3]
const deep = [3, 2, 5]
const cartons = networks.flatMap((_, block) => {
  const columns = across[block] ?? 1
  return Array.from({ length: columns * (deep[block] ?? 1) * tall }, (_unused, i) => ({
    block,
    x: ((i % columns) - (columns - 1) / 2) * w,
    row: Math.floor(i / columns) % tall,
    layer: Math.floor(i / (columns * tall))
  }))
})
const start = [middle - 3.5 * w, middle, middle + 3.5 * w] as const
const front = doors + 1.35

// The top of a warehouse's container, for its sign.
export const containerTop = (block: number) => new THREE.Vector3(homes[block] ?? 0, quay + floor + box.tall, doors)

export const portShot = camera([
  { at: from, eye: [middle - 0.9, 1.62, 11.9], look: [middle - 0.1, 1.3, 9], fov: 32, focus: 2.4, aperture: 0.006 },
  { at: parts + 0.2, eye: [middle - 0.4, 1.95, 13.2], look: [middle, 1.62, 8.4], fov: 32, focus: 4, aperture: 0.008 },
  { at: loads[1], eye: [middle + 0.1, 2.05, 13.5], look: [middle, 1.72, 8.4], fov: 32, focus: 4.9, aperture: 0.008 },
  { at: lifts, eye: [middle + 0.1, 2.05, 13.2], look: [middle, 1.76, 8.4], fov: 32, focus: 4.6, aperture: 0.008 },
  // Up with the container, to where the voyage begins.
  {
    at: lifts + 0.5,
    eye: [middle - 0.7, 3.2, 12.4],
    look: [middle - 0.7, 3.1, 6],
    fov: 31,
    focus: 6.4,
    aperture: 0.03
  },
  { at: to, eye: [2, 4.5, 8.6], look: [2.5, 4.35, 2], fov: 30, focus: 6.2, aperture: 0.06 }
])

export const port = (made: Materials) => {
  const group = new THREE.Group()
  const concrete = printed(1024, 1024, (context) => {
    context.fillStyle = "#8f7f73"
    context.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 2600; i++) {
      context.fillStyle = chance(i, 1) < 0.5 ? "#7d6e64" : "#a29286"
      context.globalAlpha = 0.12 + chance(i, 2) * 0.2
      context.beginPath()
      context.arc(chance(i, 3) * 1024, chance(i, 4) * 1024, 1 + chance(i, 5) * 9, 0, 7)
      context.fill()
    }
    context.globalAlpha = 0.5
    context.fillStyle = "#5f534b"
    context.fillRect(0, 0, 1024, 5)
    context.fillRect(0, 0, 5, 1024)
  }).texture
  concrete.wrapS = concrete.wrapT = THREE.RepeatWrapping
  concrete.repeat.set(24, 7)
  const deck = mesh(
    new THREE.PlaneGeometry(72, 21).rotateX(-1.5708),
    paint("#ffffff", { map: concrete, roughness: 0.85 })
  )
  group.add(at(deck, middle, quay, 3.7 + 10.5))
  group.add(
    at(mesh(new THREE.BoxGeometry(72, 3, 0.4), paint("#4c4038", { roughness: 0.9 })), middle, quay - 1.52, 3.75)
  )
  const yellow = paint("#f2b33a", { roughness: 0.7 })
  for (const z of [4.35, 11.2]) {
    group.add(at(mesh(new THREE.BoxGeometry(72, 0.006, 0.07), yellow), middle, quay + 0.002, z))
  }

  // Two cranes astride the quay.
  const steel = paint("#2f5468", { roughness: 0.5, envMapIntensity: 0.4 })
  for (const x of [middle - 6.4, middle + 7.4]) {
    const crane = new THREE.Group()
    for (const side of [-1.1, 1.1]) {
      for (const z of [4.6, 7.4]) {
        crane.add(at(mesh(slab(0.26, 8.6, 0.26, 0.03, 1), steel), side, 0, z))
      }
      crane.add(at(mesh(slab(0.2, 0.26, 3.1, 0.03, 1), steel), side, 3, 6))
      crane.add(at(mesh(slab(0.2, 0.3, 17, 0.03, 1), made.orange), side * 0.5, 8.4, 2.4))
    }
    crane.add(at(mesh(slab(2.5, 0.26, 0.26, 0.03, 1), steel), 0, 8.2, 4.6))
    crane.add(at(mesh(slab(2.5, 0.26, 0.26, 0.03, 1), steel), 0, 8.2, 7.4))
    crane.add(at(mesh(slab(0.9, 0.7, 0.9, 0.06, 2), made.white), 0, 7.5, 1.6))
    group.add(at(crane, x, quay, 0))
  }

  // More containers, waiting along the quay.
  const paintwork = ribbed()
  const shape = new THREE.BoxGeometry(box.long, box.tall, box.wide).translate(0, box.tall / 2, 0)
  const waiting = Array.from({ length: 2 }, (_, side) =>
    Array.from({ length: 5 }, (_unused, column) =>
      Array.from({ length: 2 }, (_other, row) =>
        Array.from({ length: 1 + Math.floor(chance(side * 40 + column * 4 + row, 8) * 3) }, (_last, tier) => ({
          x: middle + (side ? 1 : -1) * (4.1 + column * 2.55),
          y: quay + tier * (box.tall + 0.02),
          z: 5.4 + row * 1.06
        }))
      )
    )
  ).flat(3)
  const yard = crowd(shape, paintwork("#ffffff"), waiting.length)
  waiting.forEach((spot, i) => {
    yard.setMatrixAt(i, posed(spot))
    yard.setColorAt(i, new THREE.Color(tones[Math.floor(chance(i, 9) * tones.length)]))
  })
  group.add(yard)

  // The three containers, doors open to the front.
  const orange = paintwork("#f04e06")
  const inside = paint("#c98a5a", { roughness: 0.8, envMapIntensity: 0.2 })
  const planks = paint("#9a6b43", { roughness: 0.85 })
  const bar = paint("#ffd9c2", { roughness: 0.5 })
  const name = words("RIDGELINE", { color: "#ffffff", weight: 700, spacing: 0.02 })
  const number = words("PO-1042", { color: "#ffffff", weight: 600, spacing: 0.02 })
  const containers = networks.map((_, i) => {
    const each = new THREE.Group()
    const wall = 0.03
    each.add(
      at(mesh(new THREE.BoxGeometry(box.wide, floor, box.long), planks), 0, floor / 2, 0),
      at(mesh(new THREE.BoxGeometry(box.wide, wall, box.long), orange), 0, box.tall - wall / 2, 0),
      at(mesh(new THREE.BoxGeometry(box.wide, box.tall, wall), inside), 0, box.tall / 2, -box.long / 2 + wall / 2)
    )
    for (const side of [-1, 1]) {
      const long = mesh(new THREE.BoxGeometry(box.long, box.tall, wall), orange)
      long.rotation.y = Math.PI / 2
      each.add(at(long, side * (box.wide / 2 - wall / 2), box.tall / 2, 0))
    }
    // What's painted down the side that faces the front once it's turned.
    const sign = at(sheet(name.texture, 0.42 * name.ratio, 0.42, { roughness: 0.5 }), 0, box.tall * 0.56, 0)
    const under = at(sheet(number.texture, 0.2 * number.ratio, 0.2, { roughness: 0.5 }), 0, box.tall * 0.24, 0)
    const print = new THREE.Group()
    print.add(sign, under)
    print.rotation.y = Math.PI / 2
    each.add(at(print, box.wide / 2 + 0.012, 0, 0))
    const leaves = [-1, 1].map((side) => {
      const hinge = at(new THREE.Group(), side * (box.wide / 2), 0, box.long / 2)
      const leaf = new THREE.Group()
      leaf.add(
        at(mesh(new THREE.BoxGeometry(box.wide / 2, box.tall, wall), orange), (-side * box.wide) / 4, box.tall / 2, 0)
      )
      for (const x of [0.14, 0.34]) {
        leaf.add(
          at(mesh(new THREE.CylinderGeometry(0.012, 0.012, box.tall * 0.94, 10), bar), -side * x, box.tall / 2, 0.03)
        )
      }
      hinge.add(leaf)
      each.add(hinge)
      return { leaf, side }
    })
    const glow = new THREE.PointLight("#ffdcb4", 1.3, 2.4, 1.5)
    glow.position.set(0, box.tall * 0.86, box.long / 2 - 0.35)
    each.add(glow)
    group.add(each)
    return { each, leaves, home: homes[i] ?? 0 }
  })
  const cables = [-1, 1].flatMap((x) =>
    [-1, 1].map((z) => {
      const cable = mesh(new THREE.CylinderGeometry(0.008, 0.008, 12, 6).translate(0, 6, 0), made.ink)
      group.add(cable)
      return { cable, x, z }
    })
  )
  const spreader = mesh(slab(box.wide * 0.94, 0.09, box.long * 0.98, 0.02, 1), made.ink)
  group.add(spreader)

  const stock = closedCartons(made, cartons.length)
  group.add(...stock.all)

  const pose = (t: number) => {
    // The first container's way aboard: up, round to lie along the ship, and down into its place.
    const up = easeBoth(span(t, lifts, to - 0.25))
    const over = ramp(t, lifts + 0.2, to - 0.12)
    const down = ramp(t, to - 0.3, to)
    containers.forEach(({ each, leaves, home }, i) => {
      const lifted = i === 0
      each.position.set(
        lifted ? mixed(home, berth[0], over) : home,
        quay + (lifted ? (berth[1] - quay + 0.45) * up - 0.45 * down : 0),
        lifted ? mixed(doors - box.long / 2, berth[2], over) : doors - box.long / 2
      )
      each.rotation.y = lifted ? (-Math.PI / 2) * over : 0
      const shut = ramp(t, lifts - 0.42, lifts - 0.04)
      for (const { leaf, side } of leaves) {
        leaf.rotation.y = side * mixed(1.78, 0, lifted ? shut : 0)
      }
    })
    const [first] = containers
    const held = t > lifts - 0.2
    spreader.visible = held
    if (first) {
      spreader.position.copy(first.each.position)
      spreader.position.y += box.tall + mixed(2.4, 0, ramp(t, lifts - 0.2, lifts))
      spreader.rotation.y = first.each.rotation.y
      for (const { cable, x, z } of cables) {
        cable.visible = held
        const spot = new THREE.Vector3(x * box.wide * 0.4, 0.05, z * box.long * 0.42).applyEuler(spreader.rotation)
        cable.position.copy(spreader.position).add(spot)
      }
    }

    cartons.forEach(({ block, x, row, layer }, i) => {
      const go = ramp(t, parts + Math.abs(block - 1) * 0.04, parts + 0.75)
      const slide = ramp(t, (loads[block] ?? 0) - 0.35, (loads[block] ?? 0) + 0.35)
      const hopped = hop(span(t, parts, parts + 0.4)) * 0.05
      const lands = from - 0.35 + row * 0.06 + chance(i, 2) * 0.05
      const fall = 1 - easeIn(span(t, lands, lands + 0.3))
      const home = homes[block] ?? 0
      const inFront = front - layer * d
      const within = doors - 0.12 - layer * d
      const gone = block === 0 && t > lifts - 0.02
      const pose = gone
        ? hidden
        : posed({
            x: mixed(start[block] ?? 0, home, go) + x,
            y: quay + row * h + floor * ramp(slide, 0.05, 0.3) + hopped + fall * 0.7,
            z: mixed(inFront, within, slide) - (carton.d * small) / 2,
            s: small
          }).clone()
      setAll([stock.boxes, stock.tapes], i, pose)
      const face = layer === 0 ? pose : hidden
      setAll([stock.prints, stock.shipping], i, face)
      stock.boxLabels.forEach((each, network) => {
        setAll([each], i, network === block ? face : hidden)
      })
    })
    sent(stock.all)
  }
  return { group, pose }
}
