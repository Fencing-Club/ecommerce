import * as THREE from "three"
import { chance, easeIn, easeOut, mixed, ramp, span, spring } from "../motion"
import { moments, sections } from "../timeline"
import { camera, shaken } from "./camera"
import type { Light } from "./cinema"
import { at, crowd, type Materials, mesh, paint, posed, printed, slab } from "./kit"
import { sunrise } from "./light"
import { bottle } from "./product"
import type { Set3D } from "./set"

// A customer's front door in the morning. Their parcel lands on the mat, opens, and there's the bottle.

const { delivered, opened } = moments
const { from, to } = sections.doorstep
// The porch's floor is the ground.
const parcel = { w: 0.86, h: 0.62, d: 0.7 }

const morning: Light = {
  ...sunrise,
  backdrop: new THREE.Color("#ffe2b8"),
  above: new THREE.Color("#8cc3d6"),
  haloPower: 0,
  gloss: 0,
  sun: new THREE.Color("#ffe3ba"),
  sunPower: 4,
  sunFrom: new THREE.Vector3(-0.9, 0.95, 0.85),
  sunSize: 0.03,
  sky: new THREE.Color("#e4eff5"),
  skyPower: 1.1,
  rimPower: 0.8,
  haze: [60, 200],
  vignette: 0.2,
  bloom: 0.26
}

const doormat = () =>
  printed(1200, 700, (context) => {
    context.fillStyle = "#a9773f"
    context.fillRect(0, 0, 1200, 700)
    for (let i = 0; i < 9000; i++) {
      context.strokeStyle = chance(i, 1) < 0.5 ? "#8a5d2d" : "#c79557"
      context.globalAlpha = 0.5
      const x = chance(i, 2) * 1200
      const y = chance(i, 3) * 700
      context.beginPath()
      context.moveTo(x, y)
      context.lineTo(x + (chance(i, 4) - 0.5) * 10, y + 9)
      context.stroke()
    }
    context.globalAlpha = 1
    context.strokeStyle = "#3b2512"
    context.lineWidth = 16
    context.strokeRect(46, 46, 1108, 608)
  }).texture

export const doorstep = (made: Materials): Set3D => {
  const group = new THREE.Group()
  // The boards of the porch, and of the wall.
  const boards = crowd(slab(9, 0.1, 0.42, 0.012, 1), paint("#b9a48d", { roughness: 0.75 }), 22)
  for (let i = 0; i < 22; i++) {
    boards.setMatrixAt(i, posed({ x: 0, y: -0.1, z: -1.4 + i * 0.44 }))
  }
  const siding = crowd(slab(9, 0.36, 0.08, 0.02, 1), paint("#f1e7d8", { roughness: 0.8 }), 18)
  for (let i = 0; i < 18; i++) {
    siding.setMatrixAt(i, posed({ x: 0, y: i * 0.35, z: -1.5, rx: 0.06 }))
  }
  group.add(boards, siding)

  // The door, its frame, handle and number.
  const teal = paint("#1f6f70", { roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.3, envMapIntensity: 0.5 })
  const deep = paint("#195e60", { roughness: 0.45, envMapIntensity: 0.4 })
  const brass = paint("#e2b260", { roughness: 0.25, metalness: 1 })
  group.add(
    at(mesh(slab(2.7, 5.4, 0.12, 0.02, 2), made.white), 0, 0, -1.46),
    at(mesh(slab(2.24, 5.1, 0.12, 0.02, 2), teal), 0, 0.06, -1.4)
  )
  for (const [x, y, tall] of [
    [-0.52, 0.4, 1.35],
    [0.52, 0.4, 1.35],
    [-0.52, 2.05, 2.6],
    [0.52, 2.05, 2.6]
  ] as const) {
    group.add(
      at(mesh(slab(0.8, tall, 0.05, 0.02, 2), deep), x, y, -1.34),
      at(mesh(slab(0.62, tall - 0.18, 0.05, 0.03, 2), teal), x, y + 0.09, -1.32)
    )
  }
  group.add(
    at(mesh(slab(0.12, 0.5, 0.05, 0.03, 3), brass), 0.98, 1.9, -1.33),
    at(mesh(new THREE.SphereGeometry(0.095, 32, 20), brass), 0.98, 2.12, -1.24)
  )
  const mat = mesh(slab(2.2, 0.035, 1.2, 0.015, 2), paint("#5c3d1e", { roughness: 1 }))
  const top = mesh(
    new THREE.PlaneGeometry(2.14, 1.14).rotateX(-Math.PI / 2),
    paint("#ffffff", { map: doormat(), roughness: 1, envMapIntensity: 0.05 })
  )
  group.add(at(mat, 0, 0, -0.42), at(top, 0, 0.037, -0.42))

  // A pot of flowers each side.
  const green = paint("#4a8a4e", { roughness: 0.6, envMapIntensity: 0.4 })
  const petals = paint("#ff7a3c", { roughness: 0.55, envMapIntensity: 0.3 })
  for (const side of [-1, 1]) {
    const pot = new THREE.Group()
    pot.add(
      mesh(
        new THREE.LatheGeometry(
          [
            new THREE.Vector2(0, 0),
            new THREE.Vector2(0.3, 0),
            new THREE.Vector2(0.4, 0.62),
            new THREE.Vector2(0.44, 0.62),
            new THREE.Vector2(0.44, 0.7),
            new THREE.Vector2(0.36, 0.7)
          ],
          48
        ),
        paint("#c76a3c", { roughness: 0.7 })
      )
    )
    const leaves = crowd(new THREE.SphereGeometry(0.13, 10, 8).scale(1, 0.62, 0.8), green, 70)
    const flowers = crowd(new THREE.SphereGeometry(0.062, 12, 8), petals, 26)
    const spread = (i: number, salt: number, r: number) => {
      const turn = chance(i, salt) * 6.283
      const rise = chance(i, salt + 1)
      const out = Math.sqrt(1 - (rise * 0.86) ** 2) * r
      return { x: Math.cos(turn) * out, y: 0.74 + rise * r * 1.15, z: Math.sin(turn) * out, ry: turn, rz: rise }
    }
    for (let i = 0; i < 70; i++) {
      leaves.setMatrixAt(i, posed({ ...spread(i, 11 + side, 0.46), s: mixed(0.7, 1.3, chance(i, 15)) }))
    }
    for (let i = 0; i < 26; i++) {
      flowers.setMatrixAt(i, posed({ ...spread(i, 21 + side, 0.55), s: mixed(0.8, 1.3, chance(i, 25)) }))
    }
    pot.add(leaves, flowers)
    group.add(at(pot, side * 1.85, 0, -0.95))
  }

  // The parcel, open on top once it's opened.
  const { w, h, d } = parcel
  const thin = 0.016
  const box = new THREE.Group()
  box.add(
    mesh(slab(w, thin, d, 0.005, 1), made.card),
    at(mesh(slab(w, h, thin, 0.005, 1), made.card), 0, 0, d / 2),
    at(mesh(slab(w, h, thin, 0.005, 1), made.card), 0, 0, -d / 2),
    at(mesh(slab(thin, h, d, 0.005, 1), made.card), w / 2, 0, 0),
    at(mesh(slab(thin, h, d, 0.005, 1), made.card), -w / 2, 0, 0)
  )
  const smile = printed(900, 360, (context) => {
    context.strokeStyle = context.fillStyle = "#2f2419"
    context.lineWidth = 34
    context.lineCap = "round"
    context.beginPath()
    context.moveTo(150, 120)
    context.quadraticCurveTo(440, 300, 716, 136)
    context.stroke()
    context.beginPath()
    context.moveTo(640, 92)
    context.quadraticCurveTo(720, 80, 768, 100)
    context.quadraticCurveTo(772, 160, 736, 214)
    context.stroke()
  }).texture
  const print = mesh(
    new THREE.PlaneGeometry(0.6, 0.24),
    paint("#ffffff", { map: smile, transparent: true, roughness: 0.8 })
  )
  print.castShadow = false
  box.add(at(print, 0, h * 0.46, d / 2 + thin))
  const flaps = [-1, 1].map((side) => {
    const fold = at(new THREE.Group(), 0, h, (side * d) / 2)
    fold.add(at(mesh(slab(w, thin, d / 2, 0.004, 1), made.card), 0, 0, (-side * d) / 4))
    box.add(fold)
    return { fold, side }
  })
  group.add(box)
  const hero = bottle(made)
  group.add(hero)

  const shot = camera([
    { at: from, eye: [-1.5, 1.35, 4.3], look: [0.05, 1.05, -0.6], fov: 34, focus: 4.6, aperture: 0.02 },
    { at: opened, eye: [-0.8, 1.45, 3.7], look: [0, 0.95, -0.4], fov: 34, focus: 3.9, aperture: 0.03 },
    { at: to - 0.12, eye: [-0.05, 1.5, 2.55], look: [0, 1.26, -0.4], fov: 32, focus: 2.95, aperture: 0.04 },
    { at: to, eye: [0, 1.5, 2.4], look: [0, 1.26, -0.4], fov: 32, focus: 2.8, aperture: 0.04 }
  ])
  return {
    group,
    pose: (t) => {
      const fall = easeIn(span(t, delivered - 0.3, delivered))
      const since = t - delivered
      const squash = since > 0 ? 0.08 * Math.exp(-since * 13) * Math.cos(since * 38) : 0
      box.position.set(0, 0.04 + (1 - fall) * 2.6, -0.4)
      box.rotation.set((1 - fall) * 0.2, mixed(0.5, 0.06, fall), (1 - fall) * -0.16)
      box.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6)
      const lid = spring(t, opened - 0.08, 0.6, 11)
      for (const { fold, side } of flaps) {
        fold.rotation.x = side * 2.5 * lid
      }
      // The bottle rises out, turning to face the front.
      const rise = easeOut(span(t, opened + 0.02, opened + 0.7))
      hero.visible = t > opened - 0.1
      hero.position.set(0, mixed(-0.32, 0.78, rise) + Math.sin((t - opened) * 3) * 0.012 * rise, -0.4)
      hero.rotation.y = mixed(-3.6, 0, easeOut(span(t, opened, to - 0.15)))
      hero.scale.setScalar(mixed(0.62, 0.92, ramp(t, opened, opened + 0.5)))
    },
    shot: (t) => shaken(shot(t), t - delivered, 0.02, 0.25),
    light: () => morning,
    reach: () => ({ center: new THREE.Vector3(0, 1.2, -0.4), radius: 3 })
  }
}
