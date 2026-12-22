import * as THREE from "three"
import { month } from "../data"
import { chance, easeIn, easeOut, hop, mixed, ramp, span, spring } from "../motion"
import { moments, sections } from "../timeline"
import { camera } from "./camera"
import type { Light } from "./cinema"
import { crowd, ground, hidden, type Materials, paint, posed, printed, sent, setAll } from "./kit"
import { ink } from "./light"
import { bottle } from "./product"
import type { Set3D } from "./set"
import { hall, warehouse } from "./warehouse"

// The Amazon warehouse the bottles sell from, and a month's sales as stacks of coins, a thousand dollars each. Every cost takes its share away, and what's left closes
// ranks: the profit.

const perStack = 12
const thickness = 0.074
const radius = 0.215
const gap = 0.485
const deep = 8
const stacks = Math.round(month.sales / 1000)
const { costs, kept: closing } = moments
// The coins that keep falling behind the stacks until the costs are taken.
const rain = 220

// Which cost takes each stack, from the right, or none for the ones that stay.
const owners = (() => {
  const list: number[] = []
  month.costs.forEach(({ amount }, i) => list.push(...Array.from({ length: Math.round(amount / 1000) }, () => i)))
  return Array.from({ length: stacks }, (_, i) => list[stacks - 1 - i] ?? -1)
})()
const staying = owners.filter((owner) => owner < 0).length
const columns = Math.ceil(stacks / deep)
const block = { wide: Math.ceil(staying / 6), deep: 6 }

const bright: Light = {
  ...ink,
  backdrop: new THREE.Color("#3d5a78"),
  above: new THREE.Color("#101d2c"),
  halo: new THREE.Color("#8fb6da"),
  floor: new THREE.Color("#2c4460"),
  sun: new THREE.Color("#fff0dc"),
  sunPower: 2.8,
  sky: new THREE.Color("#b9d2e6"),
  skyPower: 0.8,
  reflections: 0.95,
  haze: [18, 58],
  vignette: 0.3,
  bloom: 0.36
}
const stand = new THREE.Vector3(0.4, 0, 2.7)

export const profit = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
  const room = warehouse(made, {
    runs: hall(-15, 17, 2, 11),
    lamps: { y: 10.8, rows: [-6, -13, -20], wide: 46 },
    robots: [
      { z: -5.4, from: -30, to: 30, speed: 5.2, count: 6 },
      { z: -9, from: -30, to: 30, speed: -4.4, count: 6 }
    ],
    belts: [{ z: -12.4, from: -30, to: 30, speed: 3.4, tall: 2.6 }],
    dust: { count: 120, wide: 20, tall: 7, near: 6, far: -9, color: "#ffd490" }
  })
  group.add(room.group)
  const edge = 0.012
  const coin = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(radius - edge, 0),
      new THREE.Vector2(radius, edge),
      new THREE.Vector2(radius, thickness - edge),
      new THREE.Vector2(radius - edge, thickness),
      new THREE.Vector2(radius * 0.84, thickness),
      new THREE.Vector2(radius * 0.8, thickness - 0.012),
      new THREE.Vector2(0, thickness - 0.012)
    ],
    36
  )
  const gold = paint("#f0b04a", { roughness: 0.28, metalness: 1, envMapIntensity: 1.05 })
  const coins = crowd(coin, gold, stacks * perStack)
  const mark = printed(256, 256, (context) => {
    context.fillStyle = "#8a5410"
    context.font = "700 210px Geist"
    context.textAlign = "center"
    context.textBaseline = "middle"
    context.fillText("$", 128, 140)
  }).texture
  const top = new THREE.PlaneGeometry(radius * 1.15, radius * 1.15).rotateX(-Math.PI / 2)
  top.translate(0, thickness - 0.009, 0)
  const marks = crowd(
    top,
    paint("#ffffff", { map: mark, transparent: true, roughness: 0.5, depthWrite: false }),
    stacks
  )
  marks.castShadow = false
  const pouring = crowd(coin, gold, rain)
  pouring.castShadow = false
  group.add(coins, marks, pouring)
  // One of the bottles they came from, in front of them.
  const hero = bottle(made)
  hero.position.copy(stand)
  hero.rotation.y = -0.1
  group.add(hero)

  const pose = (t: number) => {
    room.pose(t)
    let stayed = 0
    for (let i = 0; i < stacks; i++) {
      const column = Math.floor(i / deep)
      const row = i % deep
      const owner = owners[i] ?? -1
      let x = (column - (columns - 1) / 2) * gap
      let z = (row - (deep - 1) / 2) * gap
      const arrive = sections.profit.from + 0.18 + (Math.abs(column - columns / 2) / columns) * 0.7 + chance(i) * 0.05
      let squeeze = 1
      let lift = 0
      if (owner < 0) {
        const to = {
          x: (Math.floor(stayed / block.deep) - (block.wide - 1) / 2) * gap,
          z: ((stayed % block.deep) - (block.deep - 1) / 2) * gap
        }
        const start = closing - 0.35 + chance(i, 4) * 0.12
        const move = ramp(t, start, start + 0.42)
        x = mixed(x, to.x, move)
        z = mixed(z, to.z, move)
        lift = hop(span(t, start, start + 0.42)) * 0.5
        const since = t - closing - 0.1
        squeeze = since > 0 ? 1 - 0.07 * Math.exp(-since * 10) * Math.cos(since * 30) : 1
        stayed++
      }
      const leaves = owner < 0 ? 1e6 : (costs[owner] ?? 0) + ((columns - column) % 10) * 0.018 + chance(i, 1) * 0.1
      for (let level = 0; level < perStack; level++) {
        const n = i * perStack + level
        const fall = span(t, arrive + level * 0.012, arrive + level * 0.012 + 0.22)
        // Off the top first, up and away to the right.
        const go = span(t, leaves + (perStack - level) * 0.012, leaves + (perStack - level) * 0.012 + 0.62)
        const gone = easeIn(go)
        const y = level * thickness * squeeze + (1 - easeIn(fall)) * 2.6 + lift * (0.6 + level * 0.05)
        const wobble = (chance(n, 3) - 0.5) * 0.016
        const at =
          fall <= 0 || go >= 1
            ? hidden
            : posed({
                x: x + wobble + gone * (7 + chance(n, 5) * 4),
                y: y + hop(go * 0.62) * (1.6 + chance(n, 6) * 1.6) + gone * 1.6,
                z: z + wobble - gone * (2 + chance(n, 7) * 5),
                rx: gone * 9 * (chance(n, 8) - 0.5),
                ry: chance(n, 9) * 6,
                rz: gone * -8 * chance(n, 10),
                s: easeOut(fall)
              })
        coins.setMatrixAt(n, at)
        if (level === perStack - 1) {
          setAll([marks], i, at === hidden || go > 0 ? hidden : posed({ x: x + wobble, y, z: z + wobble, s: 1 }))
        }
      }
    }
    const stops = ramp(t, (costs[0] ?? 0) - 0.3, (costs[0] ?? 0) + 0.3)
    for (let i = 0; i < rain; i++) {
      const drop = (t * mixed(0.5, 0.8, chance(i, 81)) + chance(i, 82)) % 1
      const spin = t * mixed(3, 9, chance(i, 83)) + i
      pouring.setMatrixAt(
        i,
        chance(i, 84) < stops
          ? hidden
          : posed({
              x: (chance(i, 85) - 0.5) * 26,
              y: (1 - drop) * 11 - 0.3,
              z: mixed(-3.2, -9, chance(i, 86)),
              rx: spin,
              rz: spin * 0.6,
              s: 1.25
            })
      )
    }
    sent([coins, marks, pouring])
  }
  // Out from the bottle that's just been bought, to a month of them.
  const { from, to } = sections.profit
  const shot = camera([
    {
      at: from,
      eye: [stand.x, 1.02, stand.z + 2.5],
      look: [stand.x, 0.62, stand.z],
      fov: 32,
      focus: 2.5,
      aperture: 0.04
    },
    {
      at: from + 0.24,
      eye: [stand.x, 1.04, stand.z + 2.7],
      look: [stand.x, 0.64, stand.z],
      fov: 32,
      focus: 2.7,
      aperture: 0.04
    },
    { at: from + 1, eye: [-6.4, 5.2, 17.2], look: [-3.9, 2.3, 0], fov: 34, focus: 16.4, aperture: 0.05 },
    { at: closing - 0.4, eye: [-5.6, 4.9, 16.2], look: [-3.9, 2.25, 0], fov: 34, focus: 15.4, aperture: 0.05 },
    { at: closing + 0.3, eye: [-3.4, 3.4, 11.4], look: [-2.45, 1.75, 0], fov: 34, focus: 10.8, aperture: 0.05 },
    { at: to, eye: [-3, 3.2, 10.8], look: [-2.35, 1.7, 0], fov: 34, focus: 10.2, aperture: 0.05 }
  ])
  return {
    group,
    pose,
    shot,
    light: () => bright,
    reach: (t) => ({
      center: new THREE.Vector3(0, 0.6, 0),
      radius: mixed(11, 5, spring(t, closing, 1, 9))
    })
  }
}
