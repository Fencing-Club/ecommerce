import * as THREE from "three"
import { chance, clamp, easeIn, easeOut, mixed, ramp, span } from "../motion"
import places from "../screens.json"
import { moments, sections } from "../timeline"
import { camera } from "./camera"
import { facing, golden, late, onScreen, page } from "./desk"
import { at, mesh, paint, sheet, slab, words } from "./kit"
import { blend } from "./light"
import type { Scene } from "./office"
import { flash, type Page, show } from "./screens"

// The desk at night, with nobody at it. The agents the seller already uses land on the desk as they're named, each
// joined to the screen by a line of light. One is asked to reorder, and does the whole job by the time the sun's up.

const { named, asked, plan, order, ship, done } = moments
const { from: opens, to: ends } = sections.agents
const clients = [
  { name: "Claude", x: -0.72, ink: "#ffffff", body: "#c9623f" },
  { name: "ChatGPT", x: 0.62, ink: "#1f1b18", body: "#f6f2ec" }
] as const
const plate = { tall: 0.44, deep: 0.14, z: 0.42 }

export const prompt = "Reorder anything that’s about to run out."

const paper = "#f8f4ee"
const { asking, answered } = places

// The page before it's asked, with the question typed into it a letter at a time.
const typing = (screen: Page, t: number) => {
  show(screen, "asking")
  // Its greeting waits until the camera's on its way in, clear of the film's own headline.
  screen.save()
  screen.globalAlpha = 1 - ramp(t, named[1] + 0.35, named[1] + 0.7)
  screen.fillStyle = paper
  screen.fillRect(200, asking.composer.y - 110, 720, 104)
  screen.restore()
  const typed = prompt.slice(0, Math.round(prompt.length * span(t, asked[0], asked[1] - 0.25)))
  const { x, y } = asking.composer
  screen.font = "500 34px Geist"
  screen.letterSpacing = "-0.8px"
  screen.textAlign = "left"
  screen.textBaseline = "alphabetic"
  screen.fillStyle = "#1f1b18"
  screen.fillText(typed, x + 32, y + 62)
  const writing = t > asked[0] && t < asked[1] - 0.25
  if (writing || (t * 1.6) % 1 < 0.55) {
    screen.fillStyle = "#f4622a"
    screen.fillRect(x + 35 + (typed ? screen.measureText(typed).width : 0), y + 32, 4, 40)
  }
  screen.letterSpacing = "0px"
  flash(screen, asking.send, "#f4622a", ramp(t, asked[1] - 0.12, asked[1]), 26)
}

// The conversation after, in the order the voice tells it: what it's about to do, the products in one order, the order
// sent, then a shipment for each network.
const card = "#ffffff"
type Box = { x: number; y: number; width: number; height: number }
const covered: { part: Box; at: number; on: string; room: number }[] = [
  { part: answered.said, at: asked[1], on: paper, room: 4 },
  { part: answered.reply, at: asked[1] + 0.25, on: paper, room: 6 },
  { part: answered.order, at: plan - 0.2, on: paper, room: 3 },
  ...([0, 1, 2, 3, 4, 5] as const).map((i) => ({
    part: answered[`item${i}`],
    at: plan + 0.02 + i * 0.1,
    on: card,
    room: 5
  })),
  { part: answered.total, at: plan + 0.68, on: card, room: 4 },
  { part: answered.sent, at: order, on: card, room: 3 },
  { part: answered.fba, at: ship, on: paper, room: 3 },
  { part: answered.awd, at: ship + 0.22, on: paper, room: 3 }
]
const answering = (screen: Page, t: number) => {
  screen.fillStyle = paper
  screen.fillRect(0, 0, page.width, page.height)
  for (const { part, at: from, on, room } of covered) {
    const box = { x: part.x - room, y: part.y - room, width: part.width + room * 2, height: part.height + room * 2 }
    const x = easeOut(span(t, from, from + 0.32))
    if (on === card && t > plan - 0.2) {
      // Blank until it's written, along with the card it's on as that slides in.
      screen.fillStyle = card
      screen.fillRect(box.x, box.y + (1 - easeOut(span(t, plan - 0.2, plan + 0.12))) * 26, box.width, box.height)
    }
    if (x > 0) {
      screen.save()
      screen.globalAlpha = x
      show(screen, "answered", box, (1 - x) * 26)
      screen.restore()
    }
  }
  const lights = [
    { part: answered.sent, at: order },
    { part: answered.fba, at: ship },
    { part: answered.awd, at: ship + 0.22 }
  ]
  for (const { part, at: from } of lights) {
    flash(screen, part, "#4ade80", t > from ? 0.18 * Math.exp(-(t - from) * 3.2) : 0, 24)
  }
}

export const agents = (): Scene => {
  const group = new THREE.Group()
  const plates = clients.map(({ name, x, ink, body }, i) => {
    const label = words(name, { color: ink, weight: 600 })
    const tall = plate.tall * 0.56
    const wide = tall * label.ratio + plate.tall * 0.62
    const each = new THREE.Group()
    each.add(
      mesh(
        slab(wide, plate.tall, plate.deep, 0.066, 8),
        paint(body, { name: "painted", roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.2 })
      ),
      at(
        sheet(label.texture, tall * label.ratio, tall, {
          roughness: 0.5,
          emissive: "#ffffff",
          emissiveMap: label.texture,
          emissiveIntensity: 0.8
        }),
        0.012,
        plate.tall / 2,
        plate.deep / 2 + 0.002
      )
    )
    each.rotation.y = -x * 0.16
    group.add(each)
    return { each, x, land: named[i] ?? 0, i }
  })
  // A soft light on their fronts, from where the seller would sit.
  const lamp = at(new THREE.PointLight("#ffe6cc", 9, 0, 2), 2.3, 2.6, 1.6)
  group.add(lamp)

  // A line of light from each of them to the screen, and what runs along it while it works.
  const steps = 80
  const lines = plates.map(({ x, land }) => {
    const foot = onScreen(560 + Math.sign(x) * 90, 700, 0.03)
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x * 0.98, 0.014, plate.z - 0.08),
      new THREE.Vector3(x * 0.8, 0.014, plate.z - 0.45),
      new THREE.Vector3(foot.x, 0.014, foot.z + 0.42),
      new THREE.Vector3(foot.x, 0.03, foot.z + 0.06),
      foot
    ])
    const live = new THREE.Mesh(
      new THREE.TubeGeometry(path, steps, 0.011, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff6a1c").multiplyScalar(1.7) })
    )
    const beads = Array.from({ length: 3 }, () => {
      const bead = new THREE.Mesh(
        new THREE.SphereGeometry(0.03, 20, 14),
        new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffc48a").multiplyScalar(4) })
      )
      group.add(bead)
      return bead
    })
    group.add(live)
    return { path, live, beads, starts: land + 0.05 }
  })

  return {
    group,
    dark: (t) => 1 - ramp(t, done, ends - 0.05),
    draw: (screen, t) => (t < asked[1] ? typing(screen, t) : answering(screen, t)),
    pose: (t) => {
      lamp.intensity = 9 * (1 - ramp(t, asked[0] - 1, asked[0] - 0.4))
      for (const { each, x, land } of plates) {
        const drop = span(t, land - 0.24, land)
        const since = t - land
        const squash = since > 0 ? 0.1 * Math.exp(-since * 9) * Math.cos(since * 30) : 0
        each.visible = drop > 0
        each.position.set(x, (1 - easeIn(drop)) * 2.2, plate.z)
        each.scale.set(1 + squash * 0.6, 1 - squash, 1)
      }
      lines.forEach(({ path, live, beads, starts }, i) => {
        const reach = ramp(t, starts, starts + 0.35)
        live.visible = reach > 0
        live.geometry.setDrawRange(0, Math.floor(reach * steps) * 60)
        beads.forEach((bead, k) => {
          const trip = Math.max(0, t - starts - 0.35) * 0.8 + k / beads.length + chance(i, 3)
          const x = trip % 1
          bead.visible = t > starts + 0.35
          bead.position.copy(path.getPoint((k + i) % 2 ? 1 - x : x))
          bead.scale.setScalar(easeOut(clamp(x * 6)) * easeOut(clamp((1 - x) * 6)) + 1e-4)
        })
      })
    },
    shot: camera([
      { at: opens, eye: [1.9, 1.9, 4.5], look: [0.05, 0.92, -0.6], fov: 34, focus: 4.8, aperture: 0.014 },
      { at: named[0] - 0.3, eye: [0.75, 1.72, 4.05], look: [-0.02, 0.7, -0.4], fov: 34, focus: 4.1, aperture: 0.012 },
      { at: named[1] + 0.5, eye: [0.2, 1.64, 3.8], look: [-0.02, 0.6, -0.4], fov: 34, focus: 3.7, aperture: 0.012 },
      { at: asked[0] - 0.05, ...facing(560, 330, 1080) },
      { at: asked[1], ...facing(560, 336, 1040) },
      { at: plan, ...facing(560, 314, 1046) },
      { at: order + 0.4, ...facing(560, 312, 1036) },
      { at: ship - 0.1, ...facing(560, 390, 1010) },
      { at: done, ...facing(560, 392, 1016) },
      { at: ends, eye: [0.3, 1.5, 3.1], look: [0.05, 1.08, -0.6], fov: 34, focus: 3.5, aperture: 0.012 }
    ]),
    light: (t) => blend(late, golden, ramp(t, done, ends - 0.05)),
    // Out of the way.
    hero: (t) => ({ turn: mixed(-0.35, -0.4, ramp(t, opens, ends)), at: new THREE.Vector3(1.62, 0, 0.1) })
  }
}
