import * as THREE from "three"
import { chance, easeIn, easeOut, hop, mixed, ramp, span, spring } from "../motion"
import { moments, sections } from "../timeline"
import { camera } from "./camera"
import {
  at,
  crowd,
  ground,
  hidden,
  type Materials,
  paint,
  posed,
  sent,
  slab,
  setAll,
  type Store,
  storeFace,
  tile
} from "./kit"
import { behind, sunrise } from "./light"
import { flash, show, window3D } from "./screens"
import type { Set3D } from "./set"
import { hall, warehouse } from "./warehouse"

// The seller's three stores, and every order from each landing in its place in one tidy count, on the floor and on
// Copacker's Sales page.

const stores: { store: Store; x: number; tape: string; share: number }[] = [
  { store: "amazon", x: -3.1, tape: "#ff9900", share: 0.62 },
  { store: "shopify", x: 0, tape: "#95bf47", share: 0.26 },
  { store: "ebay", x: 3.1, tape: "#0064d2", share: 0.12 }
]
const across = 26
const deep = 13
const parcels = across * deep
const size = 0.27
const step = 0.345

const flights = Array.from({ length: parcels }, (_, i) => {
  const pick = chance(i, 1)
  // Most from the first store, fewest from the last.
  const from = [0.6, 0.86, 1].findIndex((share) => pick < share)
  // Fills from the front row back, a little out of order.
  const row = Math.floor(i / across)
  const column = Math.floor(chance(i, 2) * across)
  const opened = moments.stores[from] ?? 0
  const leaves = Math.max(
    opened + 0.35 + chance(i, 4) * 0.5,
    sections.connect.from + 1.3 + (i / parcels) * 3.5 + chance(i, 3) * 0.35
  )
  return { from, row, column, leaves }
})
// Each parcel's place in its row, shuffled so a row fills out of order.
for (let row = 0; row < deep; row++) {
  const mine = flights.filter((flight) => flight.row === row)
  mine
    .map((flight, i) => ({ flight, key: chance(i + row * 57, 9) }))
    .sort((a, b) => a.key - b.key)
    .forEach(({ flight }, column) => {
      flight.column = column
    })
}
const flying = 0.85

// The stores stand in a row, then step in close together at the foot of the page.
const aside = (i: number, t: number) => {
  const x = ramp(t, moments.sales - 0.1 + i * 0.05, moments.sales + 0.6 + i * 0.05)
  return {
    x: mixed(stores[i]?.x ?? 0, (i - 1) * 1.75, x),
    z: mixed(-3.4, -3.1, x),
    s: mixed(1, 0.5, x)
  }
}

// The page's orders: where the first is, how tall each is and how many there are. New ones keep pushing in on top.
const rows = { x: 272, y: 409, width: 816, tall: 55, count: 9 }
const pageSize = { width: 1120, height: 700 }
const ordersAt = (t: number) => {
  const x = Math.max(0, t - moments.sales - 0.5) / 0.32
  return Math.floor(x) + easeOut(span(x % 1, 0, 0.7))
}

export const storefronts = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
  const room = warehouse(made, {
    runs: hall(-15, 13, 3),
    lamps: { y: 10.6, rows: [-6, -13, -20], wide: 34 },
    belts: [
      { z: -7, from: -18, to: 18, speed: 4.2 },
      { z: -10, from: -18, to: 18, speed: -3.4, tall: 2.4 }
    ],
    dust: { count: 110, wide: 14, tall: 6, near: 5, far: -8 }
  })
  group.add(room.group)
  const tiles = stores.map(({ store, x }) => {
    const face = tile(2, 0.4, made.white, storeFace(store), store === "ebay" ? 0.8 : 0.66)
    group.add(at(face, x, 0, -3.4))
    return face
  })
  const boxes = crowd(slab(size, size, size, 0.02, 2), made.card, parcels)
  const tapes = crowd(
    slab(size * 0.22, size * 1.012, size * 1.012, 0.004, 1),
    paint("#ffffff", { roughness: 0.4 }),
    parcels
  )
  flights.forEach(({ from }, i) => tapes.setColorAt(i, new THREE.Color(stores[from]?.tape)))
  group.add(boxes, tapes)
  const sales = window3D(made, pageSize, 6.6, (page, t) => {
    show(page, "sales")
    page.save()
    page.beginPath()
    page.rect(rows.x, rows.y, rows.width, pageSize.height - rows.y)
    page.clip()
    const came = ordersAt(t)
    for (let slot = -1; slot < 6; slot++) {
      const number = slot - Math.floor(came)
      const row = ((number % rows.count) + rows.count) % rows.count
      const y = slot + (came % 1)
      const part = { x: rows.x, y: rows.y + row * rows.tall, width: rows.width, height: rows.tall }
      show(page, "sales", part, (y - row) * rows.tall)
      // A new order is lit for a moment.
      const fresh = 1 - span(y, 0, 1.6)
      flash(page, { ...part, y: rows.y + y * rows.tall }, "#f04e06", 0.16 * fresh * span(came, 0, 1), 0)
    }
    page.restore()
  })
  group.add(sales.group)

  const pose = (t: number) => {
    room.pose(t)
    tiles.forEach((face, i) => {
      const opens = moments.stores[i] ?? 0
      const drop = span(t, opens - 0.24, opens)
      const since = t - opens
      const squash = since > 0 ? 0.1 * Math.exp(-since * 9) * Math.cos(since * 30) : 0
      // Gives a little kick each time an order leaves.
      const kick = flights.reduce(
        (sum, { from, leaves }) => (from === i && t > leaves && t < leaves + 0.14 ? sum + 0.012 : sum),
        0
      )
      face.visible = drop > 0
      face.position.y = (1 - easeIn(drop)) * 5
      const place = aside(i, t)
      face.position.x = place.x
      face.position.z = place.z
      face.scale.set((1 + squash * 0.7 + kick) * place.s, (1 - squash + kick) * place.s, place.s)
      face.rotation.y = (1 - easeOut(span(t, opens - 0.24, opens + 0.4))) * (i - 1 || 0.4) * -0.6
    })
    const up = spring(t, moments.sales, 0.82, 8)
    sales.group.visible = up > 0
    sales.group.position.set(0, mixed(7.6, 3.2, up), -3.6)
    sales.group.rotation.set(mixed(-0.6, 0.02, up), mixed(-0.5, -0.05, up), 0)
    if (up > 0) {
      sales.update(t)
    }
    flights.forEach(({ from, row, column, leaves }, i) => {
      const x = span(t, leaves, leaves + flying)
      if (x <= 0) {
        setAll([boxes, tapes], i, hidden)
        return
      }
      // Out from the foot of the store and low, so its logo stays in view.
      const place = aside(from, leaves)
      const start = { x: place.x, y: 0.1, z: place.z + 0.35 }
      const end = { x: (column - (across - 1) / 2) * step, z: 3.1 - row * step }
      const landed = t - leaves - flying
      const settle = landed > 0 ? 1 - 0.18 * Math.exp(-landed * 14) * Math.cos(landed * 34) : 1
      setAll(
        [boxes, tapes],
        i,
        posed({
          x: mixed(start.x, end.x, x),
          y: mixed(start.y, 0, x) + hop(x) * (0.3 + chance(i, 6) * 0.5),
          z: mixed(start.z, end.z, x),
          rx: (1 - x) * -4 * (chance(i, 8) - 0.2),
          ry: (1 - x) * 5 * (chance(i, 7) - 0.5),
          s: spring(x, 0, 0.8, 16),
          sy: spring(x, 0, 0.8, 16) * settle
        })
      )
    })
    sent([boxes, tapes])
  }
  const shot = camera([
    { at: sections.connect.from, eye: [-3.4, 1.3, 2.6], look: [-2.6, 1.45, -3.4], fov: 32, focus: 6, aperture: 0.03 },
    { at: moments.stores[0] + 0.4, eye: [-1.2, 1.7, 4.6], look: [-0.7, 1.7, -3.4], fov: 32, focus: 8, aperture: 0.03 },
    { at: moments.stores[2] + 0.15, eye: [0.2, 3.7, 8.8], look: [0, 2, -0.9], fov: 34, focus: 10.5, aperture: 0.03 },
    { at: moments.sales + 0.7, eye: [0.5, 2.7, 5.9], look: [0, 2.62, -3.6], fov: 34, focus: 9.5, aperture: 0.03 },
    { at: sections.connect.to, eye: [0.8, 2.8, 4.8], look: [0.1, 2.68, -3.6], fov: 34, focus: 8.4, aperture: 0.03 }
  ])
  return {
    group,
    pose,
    shot,
    light: () => behind(sunrise, 0, 4, -30),
    reach: (t) => ({
      center: new THREE.Vector3(0, 0.5, -0.5),
      radius: mixed(6, 7.5, ramp(t, moments.stores[0], moments.sales))
    })
  }
}
