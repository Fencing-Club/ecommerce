import * as THREE from "three"
import { bestSeller } from "../data"
import { chance, easeIn, hop, mixed, ramp, span } from "../motion"
import { moments, sections } from "../timeline"
import { camera } from "./camera"
import {
  at,
  bottleShapes,
  crowd,
  engraving,
  ground,
  hidden,
  type Materials,
  mesh,
  paint,
  posed,
  sent,
  setAll,
  sheet,
  words
} from "./kit"
import { alarm, blend, tide } from "./light"
import type { Set3D } from "./set"
import { hall, warehouse } from "./warehouse"

// The best-seller and all its stock, standing on the warehouse floor: 1,140 bottles with one out in front, which sell
// until none are left.

const columns = 38
const gap = 0.52
const total = bestSeller.inStock
const [sellFrom, sellTo] = moments.selling
const rush = 1.7

// Where each bottle stands. The first is the one the camera knows.
const places = Array.from({ length: total }, (_, i) => {
  const row = Math.floor(i / columns)
  // Fills out from the middle, so the first is in the middle of the front row.
  const step = i % columns
  const column = step % 2 ? -(step + 1) / 2 : step / 2
  return { x: (column + (row % 2 ? 0.5 : 0)) * gap, z: -row * gap * 0.92 }
})
// When each sells: the far rows first, a little out of order, and quicker and quicker, down to the last one.
const sells = (() => {
  const queue = places
    .map((place, i) => ({ i, turn: i === 0 ? Infinity : place.z + chance(i) * 7 }))
    .sort((a, b) => a.turn - b.turn)
  const times = new Float32Array(total)
  queue.forEach(({ i }, rank) => {
    times[i] = sellFrom + (sellTo - sellFrom) * (rank / (total - 1)) ** (1 / rush)
  })
  return times
})()
// How many are left at a moment of the opening.
export const stockAt = (t: number) => Math.max(0, total - total * span(t, sellFrom, sellTo) ** rush)

const { lastSold } = moments
const { selling } = sections

export const field = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
  // The racks behind sell out with the shelf, and fill with it.
  const room = warehouse(made, {
    runs: hall(-19, 13.5, 2),
    lamps: { y: 10.6, rows: [-4, -11, -18, -25], wide: 34 },
    belts: [{ z: -15.6, from: -20, to: 20, speed: 3.6, tall: 2.5 }],
    robots: [{ z: -17.2, from: -20, to: 20, speed: -3.4, count: 4 }],
    full: (t) => stockAt(t) / total
  })
  group.add(room.group)

  const engraved = engraving()
  const steel = paint("#dedbd6", {
    name: "brushed",
    roughness: 0.26,
    metalness: 1,
    envMapIntensity: 1,
    map: engraved,
    anisotropy: 0.55,
    anisotropyRotation: Math.PI / 2
  })
  const hero = new THREE.Group()
  const fine = bottleShapes(128)
  const body = mesh(fine.body, steel)
  body.rotation.y = Math.PI
  hero.add(body, mesh(fine.cap, made.orange), mesh(fine.loop, made.orange))
  group.add(hero)

  const rough = bottleShapes(28)
  rough.body.rotateY(Math.PI)
  const crowds = [
    crowd(rough.body, steel, total),
    crowd(rough.cap, made.orange, total),
    crowd(rough.loop, made.orange, total)
  ]
  group.add(...crowds)

  const shelf = words("STEEL BOTTLE 32 OZ", { weight: 600, spacing: 0.02 })
  const name = sheet(shelf.texture, 0.075 * shelf.ratio, 0.075, { opacity: 0.7 }, true)
  group.add(at(name, 0, 0.002, 0.34))

  return {
    group,
    pose: (t) => {
      room.pose(t)
      places.forEach(({ x, z }, i) => {
        const gone = span(t, sells[i] ?? 0, (sells[i] ?? 0) + 0.42)
        const s = 1 - easeIn(span(gone, 0.35, 1))
        const y = easeIn(gone) * 2.4 + hop(span(gone, 0, 0.35)) * 0.08
        const ry = easeIn(gone) * 5
        if (i === 0) {
          hero.visible = s > 0.001
          hero.position.set(x, y, z)
          hero.rotation.y = ry
          hero.scale.set(s || 1e-5, s * (1 + 0.8 * gone) || 1e-5, s || 1e-5)
        }
        setAll(crowds, i, i === 0 || s <= 0.001 ? hidden : posed({ x, y, z, ry, s, sy: s * (1 + 0.8 * gone) }))
      })
      sent(crowds)
    },
    // The bottle where its picture on the listing was, then all the rest of them, and back as the last one goes.
    shot: camera([
      { at: selling.from, eye: [0, 0.62, 2.7], look: [0, 0.56, 0], fov: 32, focus: 2.6, aperture: 0.02 },
      { at: selling.from + 1.1, eye: [0.4, 2.4, 6.8], look: [0, 1.25, -3.2], fov: 34, focus: 7, aperture: 0.03 },
      { at: selling.to, eye: [0, 1.5, 4.3], look: [0, 0.85, 0], fov: 32, focus: 4.2, aperture: 0.03 }
    ]),
    light: (t) => blend(tide, alarm, ramp(t, lastSold - 1, lastSold)),
    reach: (t) => {
      const wide = 1 - ramp(t, lastSold - 0.8, lastSold)
      return { center: new THREE.Vector3(0, 0.4, mixed(-0.2, -5, wide)), radius: mixed(2.4, 10.5, wide) }
    }
  }
}
