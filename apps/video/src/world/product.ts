import * as THREE from "three"
import type { Light, Shot } from "./cinema"
import { at, bottleShapes, engraving, ground, type Materials, mesh, paint } from "./kit"
import { sunrise } from "./light"
import type { Set3D } from "./set"

// The two products on their own, photographed for the store's page, its Amazon listing and the app's thumbnails.

// The steel bottle as the camera sees it close up, facing the front.
export const bottle = (made: Materials) => {
  const hero = new THREE.Group()
  const shapes = bottleShapes(128)
  const steel = paint("#dedbd6", {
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
    mesh(new THREE.LatheGeometry(side, 128), paint("#dedbd6", { roughness: 0.26, metalness: 1, envMapIntensity: 1 }))
  )
  group.add(at(mesh(new THREE.CylinderGeometry(0.222, 0.218, 0.06, 128), made.orange), 0, 0.445, 0))
  const handle = mesh(new THREE.TorusGeometry(0.115, 0.022, 20, 64, Math.PI * 1.1), made.orange)
  handle.rotation.z = -Math.PI * 0.53
  group.add(at(handle, 0.21, 0.22, 0))
  return group
}

const studio: Light = {
  ...sunrise,
  backdrop: new THREE.Color("#f3efe9"),
  above: new THREE.Color("#e2dad0"),
  haloPower: 0.12,
  floor: new THREE.Color("#f3eee7"),
  gloss: 0.16,
  sunFrom: new THREE.Vector3(-0.7, 1.2, 0.9),
  sunPower: 2.1,
  skyPower: 1.5,
  rimPower: 0.8,
  vignette: 0,
  bloom: 0.08
}

export const products = ["bottle", "mug"] as const
export type Product = (typeof products)[number]

export const product = (made: Materials, what: Product): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
  const subject = what === "bottle" ? bottle(made) : mug(made)
  subject.rotation.y = what === "bottle" ? -0.12 : -0.35
  group.add(subject)
  const middle = what === "bottle" ? 0.5 : 0.24
  const away = what === "bottle" ? 2.5 : 1.45
  const shot: Shot = {
    eye: new THREE.Vector3(0, middle + away * 0.14, away),
    target: new THREE.Vector3(what === "bottle" ? 0 : 0.04, middle, 0),
    fov: 28,
    focus: away,
    aperture: 0.004
  }
  return {
    group,
    pose: () => undefined,
    shot: () => shot,
    light: () => studio,
    reach: () => ({ center: new THREE.Vector3(0, 0.4, 0), radius: 1.2 })
  }
}
