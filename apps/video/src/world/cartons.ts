import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { networks } from "../data"
import { mixed, ramp } from "../motion"
import { at, boxLabel, carton, crowd, lit, type Materials, mesh, paint, printed, shippingLabel, slab } from "./kit"

// The supplier's cartons: one standing open to be packed, and any number closed, taped, printed and labeled.

const { w, h, d } = carton
// How thick the card is.
export const thick = 0.03
// Where a carton's two labels go on its front.
export const labelAt = [
  [-0.52, 0.72],
  [0.68, 0.58]
] as const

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

const decal = (texture: THREE.Texture, power: number) =>
  paint("#ffffff", {
    name: "print",
    map: texture,
    transparent: true,
    roughness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    ...(power ? lit(texture, power) : {})
  })

// The tape along the top, before it's folded down the ends.
export const strip = () => slab(w, 0.006, 0.25, 0.002, 1).translate(0, h - 0.006, 0)

// `count` closed cartons, a crowd for each part of them, so each can be posed on its own.
export const closedCartons = (made: Materials, count: number) => {
  const end = (side: number) => slab(0.006, 0.26, 0.25, 0.002, 1).translate((side * (w - 0.004)) / 2, h - 0.26, 0)
  // The print is on the card, and each label on top of it.
  const face = (width: number, height: number, x: number, y: number, over = 0.004) =>
    new THREE.PlaneGeometry(width, height).translate(x, y, d / 2 + over)
  const boxes = crowd(slab(w - 0.012, h - 0.008, d - 0.012, 0.022, 2), made.card, count)
  const tapes = crowd(mergeGeometries([strip(), end(1), end(-1)]), made.tape, count)
  const prints = crowd(face(w, h, 0, h / 2, 0), decal(frontPrint(), 0), count)
  const boxLabels = networks.map((network) =>
    crowd(face(0.9, 0.6, ...labelAt[0]), decal(boxLabel(network.name, 1, network.cartons), 0.2), count)
  )
  const shipping = crowd(face(0.62, 0.93, ...labelAt[1]), decal(shippingLabel(), 0.2), count)
  for (const flat of [prints, shipping, ...boxLabels]) {
    flat.castShadow = false
  }
  return { boxes, tapes, prints, boxLabels, shipping, all: [boxes, tapes, prints, shipping, ...boxLabels] }
}

// A carton open on top, whose flaps close from `closes`.
export const openCarton = (made: Materials, closes: number) => {
  const group = new THREE.Group()
  group.add(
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
    group.add(fold)
    return leaf
  }
  const flaps = [
    { leaf: flap(d - 0.02, -w / 2, 0, -Math.PI / 2), from: closes, lift: 0 },
    { leaf: flap(d - 0.02, w / 2, 0, Math.PI / 2), from: closes + 0.05, lift: 0 },
    { leaf: flap(w - 0.01, 0, -d / 2, Math.PI), from: closes + 0.2, lift: thick * 0.8 },
    { leaf: flap(w - 0.01, 0, d / 2, 0), from: closes + 0.26, lift: thick * 0.8 }
  ]
  return {
    group,
    pose: (t: number) => {
      flaps.forEach(({ leaf, from, lift }) => {
        leaf.rotation.x = mixed(3.85, 0, ramp(t, from, from + 0.34))
        leaf.position.y = lift
      })
    }
  }
}
