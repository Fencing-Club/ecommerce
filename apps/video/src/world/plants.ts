import * as THREE from "three"
import { chance, mixed } from "../motion"
import { joined } from "./kit"

// Things that grow, leaf by leaf: a shrub, a tree and a flower.

// A leaf standing on its stalk: pointed, and folded a little down its middle.
const leaf = (long: number, wide: number) => {
  const shape = new THREE.BufferGeometry()
  const rows = [0, 0.18, 0.42, 0.68, 1]
  const half = [0.08, 0.72, 1, 0.66, 0]
  const points: number[] = []
  rows.forEach((up, i) => {
    const w = (half[i] ?? 0) * wide
    const bend = 0.28 * long * up * up
    points.push(-w, up * long, bend + w * 0.35, 0, up * long, bend, w, up * long, bend + w * 0.35)
  })
  const corners = rows.slice(1).flatMap((_, i) => {
    const k = i * 3
    return [k, k + 1, k + 4, k, k + 4, k + 3, k + 1, k + 2, k + 5, k + 1, k + 5, k + 4]
  })
  shape.setAttribute("position", new THREE.Float32BufferAttribute(points, 3))
  shape.setIndex(corners)
  shape.computeVertexNormals()
  return shape
}

type Round = { radius: number; tall?: number; leaves: number; size: number; seed: number }
// A ball of leaves, all of them pointing out of it.
export const foliage = ({ radius, tall = radius, leaves, size, seed }: Round) => {
  const one = leaf(size, size * 0.3)
  const up = new THREE.Vector3(0, 1, 0)
  return joined(
    Array.from({ length: leaves }, (_, i) => {
      const y = mixed(-0.55, 1, chance(i, seed))
      const turn = i * 2.399963 + chance(i, seed + 1)
      const flat = Math.sqrt(1 - y * y)
      const out = new THREE.Vector3(Math.cos(turn) * flat, y, Math.sin(turn) * flat)
      const deep = mixed(0.62, 1, Math.sqrt(chance(i, seed + 2)))
      const way = out
        .clone()
        .add(new THREE.Vector3(chance(i, seed + 3) - 0.5, chance(i, seed + 4) * 0.7, chance(i, seed + 5) - 0.5))
        .normalize()
      const s = mixed(0.7, 1.25, chance(i, seed + 6))
      const pose = new THREE.Matrix4().compose(
        new THREE.Vector3(out.x * radius * deep, out.y * tall * deep, out.z * radius * deep),
        new THREE.Quaternion()
          .setFromUnitVectors(up, way)
          .multiply(new THREE.Quaternion().setFromAxisAngle(up, chance(i, seed + 7) * 6.283)),
        new THREE.Vector3(s, s, s)
      )
      return one.clone().applyMatrix4(pose)
    })
  )
}

// A flower facing up: a ring of petals over another, and the petals' own middle.
export const flower = (size: number) => {
  const petal = leaf(size, size * 0.42)
  const petals = joined(
    Array.from({ length: 11 }, (_, i) => {
      const inner = i > 5
      return petal
        .clone()
        .scale(inner ? 0.7 : 1, inner ? 0.7 : 1, inner ? 0.7 : 1)
        .rotateX(inner ? 0.75 : 1.25)
        .rotateY(i * 1.0472 + (inner ? 0.5 : 0))
    })
  )
  const middle = new THREE.SphereGeometry(size * 0.2, 14, 10).scale(1, 0.7, 1).translate(0, size * 0.08, 0)
  return { petals, middle }
}
