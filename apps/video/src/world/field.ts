import * as THREE from "three"
import { bestSeller } from "../data"
import { chance, clamp, easeIn, easeOut, hop, mixed, ramp, span, spring } from "../motion"
import { moments, sections } from "../timeline"
import { camera, shaken } from "./camera"
import {
  at,
  bottleShapes,
  crowd,
  engraving,
  ground,
  hidden,
  logoFace,
  type Materials,
  mesh,
  paint,
  posed,
  sent,
  setAll,
  sheet,
  tile,
  words
} from "./kit"
import { alarm, behind, blend, night, sunrise, tide } from "./light"
import type { Set3D } from "./set"
import { hall, warehouse } from "./warehouse"

// The best-seller and all its stock, standing on the floor: 1,140 bottles with one out in front. They sell until none
// are left, the logo lands and the shelf fills again from where it hit. The film comes back here at the end, with the
// bottle still in stock.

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

const { lands, landsAgain, lastSold } = moments
const { seller, selling, soldOut, reveal, stocked, end } = sections
// The film comes here three times: to sell out, for the logo, and to end.
const emptied = (t: number) => t < reveal.from
const back = (t: number) => t >= stocked.from
const tileAt = { x: 0, z: 1.15 }
const cheers = [
  [landsAgain, 0.5],
  [moments.handled, 0.75]
] as const

// The front bottle turns to face the camera as each of its scenes opens.
const heroTurn = (t: number) => {
  if (emptied(t)) {
    return mixed(-2.4, 0, easeOut(span(t, 0, 2.6)))
  }
  return back(t) ? mixed(0.35, 0, ramp(t, stocked.from, stocked.to)) : 0
}

// How far the shadows reach, from the front bottle alone (0) to the whole field (1).
const shadowsWide = (t: number) => {
  if (emptied(t)) {
    return t < selling.from ? 0 : 1 - ramp(t, lastSold - 0.8, lastSold)
  }
  return back(t)
    ? 1 - ramp(t, stocked.from + 1, stocked.from + 2) * (1 - ramp(t, landsAgain, landsAgain + 0.4))
    : 1 - ramp(t, reveal.to - 0.5, reveal.to)
}

export const field = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
  // The racks behind sell out with the shelf, and fill with it.
  const room = warehouse(made, {
    runs: hall(-19, 13.5, 2),
    lamps: { y: 10.6, rows: [-4, -11, -18, -25], wide: 34 },
    belts: [{ z: -15.6, from: -20, to: 20, speed: 3.6, tall: 2.5 }],
    robots: [{ z: -17.2, from: -20, to: 20, speed: -3.4, count: 4 }],
    dust: { count: 150, wide: 16, tall: 6, near: 5, far: -12 },
    full: (t) => {
      if (emptied(t)) {
        return stockAt(t) / total
      }
      return back(t) ? 1 : ramp(t, lands + 0.1, lands + 1.7)
    }
  })
  group.add(room.group)

  const engraved = engraving()
  const steel = paint("#dedbd6", {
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

  const logo = tile(1.7, 0.42, made.orange, logoFace(), 0.62, 0.3)
  group.add(logo)
  // Air pushed out along the floor where the logo lands.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.94, 1, 96).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: "#ff8a3d", transparent: true, opacity: 0, depthWrite: false })
  )
  group.add(at(ring, tileAt.x, 0.01, tileAt.z))
  const shelf = words("STEEL BOTTLE 32 OZ", { weight: 600, spacing: 0.02 })
  const name = sheet(shelf.texture, 0.075 * shelf.ratio, 0.075, { opacity: 0.7 }, true)
  group.add(at(name, 0, 0.002, 0.34))

  const pose = (t: number) => {
    room.pose(t)
    const landing = back(t) ? landsAgain : lands
    for (let i = 0; i < total; i++) {
      const { x, z } = places[i] ?? { x: 0, z: 0 }
      const lift = { y: 0, s: 1, sy: 1, ry: 0 }
      if (emptied(t)) {
        const x = span(t, sells[i] ?? 0, (sells[i] ?? 0) + 0.42)
        lift.y = easeIn(x) * 2.4 + hop(span(x, 0, 0.35)) * 0.08
        lift.s = 1 - easeIn(span(x, 0.35, 1))
        lift.sy = lift.s * (1 + 0.8 * x)
        lift.ry = easeIn(x) * 5
      } else if (!back(t)) {
        // The shelf fills outward from the logo, each bottle dropping the last little way into place.
        const away = Math.hypot(x - tileAt.x, z - tileAt.z)
        const start = lands + 0.1 + away * 0.085 + chance(i, 3) * 0.12
        const fall = span(t, start, start + 0.24)
        lift.s = fall > 0 ? easeOut(span(fall, 0, 0.6)) : 0
        lift.y = (1 - easeIn(fall)) * 1.5
        const landed = t - start - 0.24
        lift.sy = lift.s * (landed > 0 ? 1 - 0.13 * Math.exp(-landed * 13) * Math.cos(landed * 34) : 1)
      } else {
        // At the end they sell all the time, and there's always another.
        const cycle = 2.2 + chance(i, 5) * 9
        const x = ((t + chance(i, 7) * cycle) % cycle) / 0.42
        if (i > 0 && x < 1 && t < landsAgain) {
          lift.y = easeIn(x) * 2.4
          lift.s = 1 - easeIn(span(x, 0.35, 1))
          lift.sy = lift.s * (1 + 0.8 * x)
        } else if (i > 0 && t < landsAgain) {
          lift.s = lift.sy = spring((x - 1) * 0.42, 0, 0.5, 17)
        }
      }
      // The shelf jumps in a ring around the logo as it lands, and again on the last word.
      for (const [when, high] of cheers) {
        const start = when + Math.hypot(x - tileAt.x, z - tileAt.z) * 0.07
        const jump = span(t, start, start + 0.46)
        lift.y += hop(jump) * high
        lift.ry += easeOut(jump) * Math.PI * 2 * (jump < 1 ? 1 : 0)
      }
      if (i === 0) {
        hero.visible = lift.s > 0.001
        hero.position.set(x, lift.y, z)
        hero.rotation.y = lift.ry + heroTurn(t)
        hero.scale.set(lift.s || 1e-5, lift.sy || 1e-5, lift.s || 1e-5)
      }
      setAll(crowds, i, i === 0 || lift.s <= 0.001 ? hidden : posed({ x, z, ...lift }))
    }
    sent(crowds)
    // In the dark opening only the one bottle shows.
    for (const each of crowds) {
      each.visible = t >= sections.selling.from
    }

    const drop = span(t, landing - 0.34, landing)
    logo.visible = drop > 0
    const since = t - landing
    const squash = since > 0 ? 0.07 * Math.exp(-since * 9) * Math.cos(since * 30) : 0
    logo.position.set(tileAt.x, (1 - easeIn(drop)) * 9, tileAt.z)
    logo.scale.set(1 + squash * 0.7, 1 - squash, 1 + squash * 0.7)
    logo.rotation.set(0, (1 - drop) * -0.7, (1 - drop) * 0.25)

    const wave = span(t, landing, landing + 0.9)
    ring.visible = wave > 0 && wave < 1
    ring.scale.setScalar(0.8 + easeOut(wave) * 9)
    ring.material.opacity = 0.7 * (1 - wave) ** 2
    name.visible = t >= sections.selling.from
  }

  const open = camera([
    { at: seller.from, eye: [0.62, 0.5, 1.72], look: [-0.38, 0.58, 0], fov: 32, focus: 1.8, aperture: 0.02 },
    {
      at: seller.to,
      eye: [0.25, 0.62, 2.05],
      look: [-0.42, 0.55, 0],
      fov: 32,
      focus: 2.05,
      aperture: 0.02,
      hold: true
    },
    // The bottle where its picture on the listing was, then all the rest of them.
    { at: selling.from, eye: [0, 0.62, 2.7], look: [0, 0.56, 0], fov: 32, focus: 2.6, aperture: 0.02 },
    { at: selling.from + 1.1, eye: [0.4, 2.4, 6.8], look: [0, 1.25, -3.2], fov: 34, focus: 7, aperture: 0.03 },
    { at: selling.to, eye: [0, 1.5, 4.3], look: [0, 0.85, 0], fov: 32, focus: 4.2, aperture: 0.03 }
  ])
  const refill = camera([
    { at: lands, eye: [0, 1.1, 7.2], look: [0, 1.5, 1.1], fov: 34, focus: 6, aperture: 0.03 },
    { at: lands + 1.2, eye: [0, 2, 8.3], look: [0, 1.62, 1.1], fov: 34, focus: 7.2, aperture: 0.03 },
    { at: reveal.to - 0.65, eye: [0, 2.25, 7.9], look: [0, 1.62, 1.1], fov: 34, focus: 6.8, aperture: 0.03 },
    { at: reveal.to, eye: [0, 0.95, 2.3], look: [0, 0.87, 1.1], fov: 30, focus: 1, aperture: 0.01 }
  ])
  const close = camera([
    { at: stocked.from, eye: [0.9, 2.6, 7.4], look: [0, 1.4, -3], fov: 34, focus: 7.4, aperture: 0.03 },
    { at: stocked.from + 2, eye: [0.5, 1.75, 4.9], look: [0, 1.05, -0.6], fov: 32, focus: 4.9, aperture: 0.03 },
    { at: stocked.to, eye: [0.25, 1.5, 4.2], look: [0, 1, -0.4], fov: 32, focus: 4.2, aperture: 0.03 },
    { at: landsAgain + 1.2, eye: [-1.7, 1.7, 8.6], look: [0, 1.05, 1.1], fov: 34, focus: 7.6, aperture: 0.035 },
    // Up and around, to take in the whole building at work.
    { at: landsAgain + 3.4, eye: [0.5, 2.7, 10.1], look: [0, 1.2, 0.6], fov: 34, focus: 9, aperture: 0.035 },
    { at: end.to, eye: [1.5, 3.2, 10.7], look: [0, 1.25, 0.4], fov: 34, focus: 9.6, aperture: 0.035 }
  ])
  return {
    group,
    pose,
    shot: (t) => {
      if (emptied(t)) {
        return open(t)
      }
      return back(t) ? shaken(close(t), t - landsAgain, 0.07) : shaken(refill(t), t - lands, 0.16)
    },
    light: (t) => {
      if (t < soldOut.from) {
        return t < sections.selling.from
          ? behind(night, 0.9, 1.1, -14)
          : blend(tide, alarm, ramp(t, lastSold - 1, lastSold))
      }
      if (!back(t)) {
        return {
          ...blend(night, behind(sunrise, 0, 3.4, -30), clamp(ramp(t, lands - 0.02, lands + 0.35))),
          exposure: 1 + 0.5 * Math.exp(-(t - lands) * 7)
        }
      }
      return { ...behind(sunrise, 0, 3.4, -30), haze: [14, 58] }
    },
    reach: (t) => {
      const wide = shadowsWide(t)
      return { center: new THREE.Vector3(0, 0.4, mixed(-0.2, -5, wide)), radius: mixed(2.4, 10.5, wide) }
    }
  }
}
