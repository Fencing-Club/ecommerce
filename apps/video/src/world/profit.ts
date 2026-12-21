import * as THREE from "three"
import { month } from "../data"
import { chance, easeIn, easeOut, hop, mixed, ramp, span, spring } from "../motion"
import { moments, sections } from "../timeline"
import { camera } from "./camera"
import { crowd, ground, hidden, type Materials, paint, posed, printed, sent, setAll } from "./kit"
import { ink } from "./light"
import type { Set3D } from "./set"

// A month's sales as stacks of coins, a thousand dollars each. Every cost takes its share away, and what's left closes
// ranks: the profit.

const perStack = 12
const thickness = 0.074
const radius = 0.215
const gap = 0.485
const deep = 8
const stacks = Math.round(month.sales / 1000)
const { costs, kept: closing } = moments

// Which cost takes each stack, from the right, or none for the ones that stay.
const owners = (() => {
  const list: number[] = []
  month.costs.forEach(({ amount }, i) => list.push(...Array.from({ length: Math.round(amount / 1000) }, () => i)))
  return Array.from({ length: stacks }, (_, i) => list[stacks - 1 - i] ?? -1)
})()
const staying = owners.filter((owner) => owner < 0).length
const columns = Math.ceil(stacks / deep)
const block = { wide: Math.ceil(staying / 6), deep: 6 }

export const profit = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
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
  group.add(coins, marks)

  const pose = (t: number) => {
    let stayed = 0
    for (let i = 0; i < stacks; i++) {
      const column = Math.floor(i / deep)
      const row = i % deep
      const owner = owners[i] ?? -1
      let x = (column - (columns - 1) / 2) * gap
      let z = (row - (deep - 1) / 2) * gap
      const arrive = sections.profit.from + (column / columns) * 0.42 + chance(i) * 0.05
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
    sent([coins, marks])
  }
  const shot = camera([
    { at: 68, eye: [2.6, 2.8, 9.2], look: [-0.6, 0.6, 0], fov: 32, focus: 8.4, aperture: 0.05 },
    { at: 69, eye: [-2.6, 7.4, 18.4], look: [-4.7, 1.9, 0], fov: 34, focus: 18, aperture: 0.05 },
    { at: 71.6, eye: [-3.4, 6.6, 17.2], look: [-4.8, 1.9, 0], fov: 34, focus: 16.8, aperture: 0.05 },
    { at: 72.3, eye: [-1.4, 4.2, 13.2], look: [-2.75, 1.55, 0], fov: 32, focus: 11.6, aperture: 0.06 },
    { at: 74, eye: [-1, 4, 12.6], look: [-2.6, 1.5, 0], fov: 32, focus: 10.8, aperture: 0.06 }
  ])
  return {
    group,
    pose,
    shot,
    light: () => ({ ...ink, haze: [18, 54] }),
    reach: (t) => ({
      center: new THREE.Vector3(0, 0.6, 0),
      radius: mixed(11, 5, spring(t, closing, 1, 9))
    })
  }
}
