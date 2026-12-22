import * as THREE from "three"
import type { Light } from "./cinema"
import { type Color, type KindName, kinds, single } from "./goods"
import { at, bottleShapes, engraving, type Materials, materials, mesh, paint } from "./kit"
import { tide } from "./light"
import type { Set3D } from "./set"

// The products on their own: the two the film holds up close, and a studio that photographs every one of them for the
// store's page, its Amazon listing and the app.

// The steel bottle as the camera sees it close up, facing the front.
export const bottle = (made: Materials) => {
  const hero = new THREE.Group()
  const shapes = bottleShapes(128)
  const steel = paint("#dedbd6", {
    name: "brushed",
    roughness: 0.26,
    metalness: 1,
    envMapIntensity: 1,
    map: engraving(),
    anisotropy: 0.55,
    anisotropyRotation: Math.PI / 2
  })
  const body = mesh(shapes.body, steel)
  body.rotation.y = Math.PI
  hero.add(body, mesh(shapes.cap, made.orange), mesh(shapes.loop, made.orange))
  return hero
}

export const mug = (made: Materials) => {
  const group = new THREE.Group()
  const side = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.17, 0),
    new THREE.Vector2(0.185, 0.015),
    new THREE.Vector2(0.21, 0.4),
    new THREE.Vector2(0.214, 0.42)
  ]
  group.add(
    mesh(
      new THREE.LatheGeometry(side, 128),
      paint("#dedbd6", { name: "brushed", roughness: 0.26, metalness: 1, envMapIntensity: 1 })
    )
  )
  group.add(at(mesh(new THREE.CylinderGeometry(0.222, 0.218, 0.06, 128), made.orange), 0, 0.445, 0))
  const handle = mesh(new THREE.TorusGeometry(0.115, 0.022, 20, 64, Math.PI * 1.1), made.orange)
  handle.rotation.z = -Math.PI * 0.53
  group.add(at(handle, 0.21, 0.22, 0))
  return group
}

// A sweep of white paper under a big soft lamp.
const lit: Light = {
  ...tide,
  backdrop: new THREE.Color("#f4f2ef"),
  above: new THREE.Color("#f4f2ef"),
  haloPower: 0,
  floor: new THREE.Color("#f4f2ef"),
  gloss: 0,
  sun: new THREE.Color("#fffaf2"),
  sunFrom: new THREE.Vector3(-0.7, 1.2, 0.9),
  sunPower: 1.5,
  sunSize: 0.2,
  sky: new THREE.Color("#ffffff"),
  skyPower: 0.8,
  rimPower: 0.5,
  haze: [3.5, 7],
  exposure: 1,
  vignette: 0,
  bloom: 0
}

// Every product with a picture in the app, by the picture's name.
export const portraits = [
  ["bottle", "steelBottle"],
  ["mug", "mug", "sage"],
  ["tumbler", "tumbler", "teal"],
  ["kettle", "kettle", "rust"],
  ["jar", "jar", "navy"],
  ["pot", "pot"],
  ["lantern", "lantern"],
  ["bowls", "bowls", "white"],
  ["cooler", "cooler", "sage"],
  ["drybag", "dryBag", "mustard"],
  ["blanket", "blankets", "rust"],
  ["flask", "flask", "sky"],
  ["press", "canister", "sand"],
  ["stove", "stove"],
  ["headlamp", "headlamp"],
  ["firstaid", "firstAid"]
] as const satisfies readonly (readonly [string, KindName, Color?])[]

// Each of them in turn, filling a square in the middle of the picture. The time says which.
export const studio = (): Set3D => {
  const made = materials()
  const all = kinds(made)
  const group = new THREE.Group()
  const paper = mesh(
    new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2),
    paint("#e9e6e1", { name: "paper", roughness: 1 })
  )
  group.add(paper)
  const subjects = portraits.map(([, kind, dye]) => {
    const subject = single(all[kind], dye)
    subject.rotation.y = -0.32
    group.add(subject)
    const box = new THREE.Box3().setFromObject(subject)
    return { subject, middle: box.getCenter(new THREE.Vector3()), size: box.getSize(new THREE.Vector3()) }
  })
  const seen = (n: number) => {
    const found = subjects[Math.round(n)]
    if (!found) {
      throw new Error(`There's no product ${n}`)
    }
    return found
  }
  return {
    group,
    pose: (n) => {
      for (const each of subjects) {
        each.subject.visible = each === seen(n)
      }
    },
    shot: (n) => {
      const { middle, size } = seen(n)
      const away = Math.max(size.x * 0.95, size.y) * 2.5 + size.z / 2
      return {
        eye: new THREE.Vector3(middle.x, middle.y + away * 0.2, middle.z + away),
        target: middle.clone(),
        fov: 28,
        focus: away,
        aperture: 0.002
      }
    },
    light: () => lit,
    reach: () => ({ center: new THREE.Vector3(0, 0.4, 0), radius: 1.2 })
  }
}
