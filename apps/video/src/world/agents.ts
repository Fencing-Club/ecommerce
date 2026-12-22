import * as THREE from "three"
import { clamp, easeIn, easeOut, mixed, ramp, span, spring } from "../motion"
import places from "../screens.json"
import { moments, sections } from "../timeline"
import { camera } from "./camera"
import type { Light } from "./cinema"
import { at, ground, type Materials, mesh, paint, sheet, slab, tile, logoFace, words } from "./kit"
import { blend, night, sunrise } from "./light"
import { show, window3D } from "./screens"
import type { Set3D } from "./set"
import { hall, warehouse } from "./warehouse"

// Copacker in the middle of a dark floor with the agents around it, joined by lines that light up as they talk.

// The first is the one that's asked. Each has its place on the floor.
const clients = [
  { name: "Claude", x: -3.25, z: 1.7 },
  { name: "ChatGPT", x: 3.25, z: 1.7 },
  { name: "Cursor", x: -4.5, z: -1.1 },
  { name: "Gemini", x: 4.5, z: -1.1 },
  { name: "VS Code", x: -2.35, z: -3 },
  { name: "Codex", x: 2.35, z: -3 }
]
const { linked, asked, plan, order, ship, alongside } = moments
const { from: opens, to: ends } = sections.agents
const pagesAt = [
  { name: "sales", x: -9.6, y: 2.1, z: -4.4, turn: 0.5, wide: 4 },
  { name: "restock", x: -5.2, y: 1.9, z: -6.6, turn: 0.26, wide: 4 },
  { name: "draft", x: 5.2, y: 1.9, z: -6.6, turn: -0.26, wide: 4 },
  { name: "sent", x: 9.6, y: 2.1, z: -4.4, turn: -0.5, wide: 4 }
] as const

const lamp: Light = {
  ...night,
  backdrop: new THREE.Color("#120e0c"),
  sun: new THREE.Color("#ffd2a8"),
  sunPower: 1.1,
  sunFrom: new THREE.Vector3(-0.5, 1.1, 0.75),
  sunSize: 0.12,
  sky: new THREE.Color("#8a7468"),
  skyPower: 0.24,
  reflections: 0.4,
  haze: [10, 36],
  vignette: 0.42,
  bloom: 0.55
}

export const agents = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
  const room = warehouse(made, {
    runs: hall(-15, 14, 3, 11),
    lamps: { y: 10.8, rows: [-5, -12, -19], wide: 40, power: 3 },
    robots: [
      { z: -7.4, from: -20, to: 20, speed: 4.4, count: 5 },
      { z: -10.4, from: -22, to: 22, speed: -3.6, count: 4 }
    ],
    dust: { count: 170, wide: 15, tall: 6, near: 7, far: -8, color: "#ff9a52" }
  })
  group.add(room.group)
  // The app's pages the agents work in, hung in the air behind them.
  const pages = pagesAt.map(({ name, x, y, z, turn, wide }) => {
    const page = window3D(made, places[name].size, wide, (sheet) => show(sheet, name))
    page.group.position.set(x, y, z)
    page.group.rotation.y = turn
    group.add(page.group)
    return page
  })
  const logo = tile(1.9, 0.46, made.orange, logoFace(), 0.62, 1.1)
  group.add(at(logo, 0, 0, 0.6))
  const slate = paint("#2b2521", { roughness: 0.45, envMapIntensity: 0.5 })
  const plates = clients.map(({ name, x, z }, i) => {
    const plate = new THREE.Group()
    const print = words(name, { color: "#ffffff", weight: 600 })
    const wide = 0.5 * print.ratio + 0.45
    plate.add(mesh(slab(wide, 0.98, 0.3, 0.14, 6), i === 0 ? made.white : slate))
    const label = i === 0 ? words(name, { color: "#1f1b18", weight: 600 }) : print
    plate.add(
      at(
        sheet(label.texture, 0.5 * label.ratio, 0.5, {
          roughness: 0.5,
          emissive: "#ffffff",
          emissiveMap: label.texture,
          emissiveIntensity: i === 0 ? 0 : 0.35
        }),
        0.02,
        0.48,
        0.152
      )
    )
    plate.position.set(x, 0, z)
    plate.rotation.y = -x * 0.05
    group.add(plate)
    return plate
  })
  // The lines between them, lying on the floor, and the light that runs along each.
  const lines = clients.map((place) => {
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(place.x, 0.03, place.z),
      new THREE.Vector3(place.x * 0.62, 0.03, mixed(place.z, 0.6, 0.35)),
      new THREE.Vector3(place.x * 0.2, 0.03, 0.6)
    ])
    const steps = 90
    const wire = mesh(new THREE.TubeGeometry(path, steps, 0.022, 8), paint("#4a3f38", { roughness: 0.6 }))
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff5a10").multiplyScalar(1.7) })
    const live = new THREE.Mesh(new THREE.TubeGeometry(path, steps, 0.027, 8), glow)
    const beads = Array.from({ length: 3 }, () => {
      const bead = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 16, 12),
        new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffa060").multiplyScalar(5) })
      )
      group.add(bead)
      return bead
    })
    group.add(wire, live)
    return { path, live, beads, steps }
  })
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.96, 1, 96).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color("#ff5a10").multiplyScalar(1.7),
      transparent: true,
      depthWrite: false
    })
  )
  group.add(at(halo, 0, 0.012, 0.6))

  const pose = (t: number) => {
    room.pose(t)
    pages.forEach(({ group: page, update }, i) => {
      const up = spring(t, linked + 0.7 + i * 0.14, 0.75, 8)
      page.visible = up > 0
      if (page.visible) {
        update(t)
        page.position.y = (pagesAt[i]?.y ?? 0) + Math.sin(t * 1.1 + i * 1.7) * 0.09 - (1 - up) * 1.6
        page.scale.setScalar(Math.max(1e-4, up))
      }
    })
    const settle = spring(t, opens, 0.7, 9)
    logo.position.y = 0
    logo.rotation.y = mixed(-0.5, 0, settle)
    const beat = [linked + 0.5, plan, order, ship, alongside].reduce(
      (sum, when) => sum + (t > when ? Math.exp(-(t - when) * 7) : 0),
      0
    )
    logo.scale.setScalar(1 + 0.035 * beat)
    plates.forEach((plate, i) => {
      const start = i === 0 ? opens + 0.25 : linked + 0.55 + i * 0.16
      const up = spring(t, start, 0.6, 13)
      plate.scale.setScalar(Math.max(1e-4, up))
    })
    lines.forEach(({ path, live, beads, steps }, i) => {
      const start = i === 0 ? linked : linked + 0.85 + i * 0.16
      const reach = ramp(t, start, start + 0.5)
      live.visible = reach > 0
      live.geometry.setDrawRange(0, Math.floor(reach * steps) * 48)
      beads.forEach((bead, k) => {
        const trip = (t - start - 0.4) * 0.75 + k / beads.length + i * 0.13
        const x = trip - Math.floor(trip)
        bead.visible = t > start + 0.4
        bead.position.copy(path.getPoint((k + i) % 2 ? 1 - x : x)).y = 0.06
        bead.scale.setScalar(easeOut(clamp(x * 6)) * easeOut(clamp((1 - x) * 6)))
      })
    })
    const wave = span(t, linked + 0.45, linked + 1.5)
    halo.visible = wave > 0 && wave < 1
    halo.scale.setScalar(1.2 + easeOut(wave) * 6)
    halo.material.opacity = (1 - wave) ** 2
  }
  const shot = camera([
    { at: opens, eye: [2.4, 1.8, 8], look: [-1.3, 1.4, 0.4], fov: 32, focus: 8, aperture: 0.04 },
    { at: linked, eye: [-1.2, 2.2, 8.2], look: [-0.8, 1.5, 0.4], fov: 32, focus: 7.9, aperture: 0.04 },
    // Up and back as the agents join, then down to the one that's asked.
    { at: linked + 1.5, eye: [-0.3, 3.7, 11.8], look: [0, 1.55, -0.2], fov: 32, focus: 11.4, aperture: 0.03 },
    { at: asked[0] - 0.4, eye: [0.4, 3.9, 12.2], look: [0, 1.55, -0.3], fov: 32, focus: 11.8, aperture: 0.03 },
    { at: plan, eye: [0.2, 2.4, 9.4], look: [0, 0.6, 0], fov: 32, focus: 8.8, aperture: 0.06 },
    { at: alongside, eye: [0.3, 2.4, 7.4], look: [0, 1, 0.6], fov: 32, focus: 6.4, aperture: 0.03 },
    { at: ends, eye: [0, 1.4, 3.6], look: [0, 0.95, 0.6], fov: 32, focus: 2.8, aperture: 0.03 }
  ])
  return {
    group,
    pose,
    shot,
    light: (t) => blend(lamp, { ...sunrise, haze: [9, 30] }, easeIn(span(t, ends - 0.5, ends))),
    reach: () => ({ center: new THREE.Vector3(0, 0.6, -0.4), radius: 7 })
  }
}
