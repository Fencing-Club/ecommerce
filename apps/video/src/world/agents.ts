import * as THREE from "three"
import { clamp, easeOut, mixed, ramp, span, spring } from "../motion"
import { moments, sections } from "../timeline"
import { camera } from "./camera"
import { facing, golden, late, onScreen, page } from "./desk"
import { at, type Materials, mesh, paint, sheet, slab, words } from "./kit"
import { blend } from "./light"
import type { Scene } from "./office"
import type { Page } from "./screens"
import { splash } from "./stores"

// The desk at night, with nobody at it. The agents the seller already uses stand round the screen, joined to Copacker by
// lines that light up as they talk. One is asked to reorder, and by the time the sun comes up it's done.

// The first two are named, and the first is the one that's asked. Each has its place on the desk.
const clients = [
  { name: "Claude", x: -0.86, z: 0.62, opens: 3.3 },
  { name: "ChatGPT", x: 0.22, z: 0.62, opens: 3.75 },
  { name: "Cursor", x: -1.7, z: -0.02, opens: 4 },
  { name: "Gemini", x: -0.72, z: -0.12, opens: 4.1 },
  { name: "VS Code", x: 0.36, z: -0.12, opens: 4.2 },
  { name: "Codex", x: 1.42, z: -0.12, opens: 4.3 }
]
const { linked, asked, plan, works, alongside } = moments
const { from: opens, to: ends } = sections.agents

export const prompt = "Reorder anything that’s about to run out, and send it to Amazon."
export const jobs = ["Created PO-1042", "Sent PO-1042 to your supplier", "Planned the Amazon shipment"] as const

// The words of a line that fit in a width, row by row.
const wrapped = (screen: Page, text: string, width: number) =>
  text.split(" ").reduce<string[]>((rows, word) => {
    const row = rows.at(-1)
    const longer = row ? `${row} ${word}` : word
    if (row && screen.measureText(longer).width > width) {
      return [...rows, word]
    }
    return [...rows.slice(0, -1), longer]
  }, [])

// The conversation with the agent.
const chat = (screen: Page, t: number) => {
  screen.fillStyle = "#2a2420"
  screen.fillRect(0, 0, page.width, page.height)
  const typed = prompt.slice(0, Math.round(prompt.length * span(t, asked[0], asked[1])))
  const sent = ramp(t, plan - 0.35, plan)
  screen.textBaseline = "alphabetic"
  // Who's being asked, until the answer needs the room.
  const heading = 1 - ramp(t, plan - 0.35, plan - 0.1)
  screen.globalAlpha = heading
  screen.textAlign = "left"
  screen.fillStyle = "#fff6ec"
  screen.font = "600 46px Geist"
  screen.letterSpacing = "-1.4px"
  screen.fillText("Claude", 96, 152)
  screen.textAlign = "right"
  screen.fillStyle = "#c9bdb1"
  screen.font = "500 34px Geist"
  screen.letterSpacing = "-0.6px"
  screen.fillText("Connected to Copacker", 1024, 150)
  screen.globalAlpha = 1
  screen.textAlign = "left"
  screen.font = "500 52px Geist"
  screen.letterSpacing = "-1.5px"
  const lines = wrapped(screen, prompt, 850)
  const box = { x: 90, y: mixed(228, 66, sent), width: 940, height: 74 + lines.length * 66 }
  screen.fillStyle = "#463d36"
  screen.beginPath()
  screen.roundRect(box.x, box.y, box.width, box.height, 34)
  screen.fill()
  screen.strokeStyle = "rgb(255 255 255 / 0.14)"
  screen.lineWidth = 2
  screen.stroke()
  screen.fillStyle = "#fff6ec"
  let before = 0
  let end = { x: box.x + 46, y: box.y + 78 }
  lines.forEach((line, i) => {
    const shown = line.slice(0, Math.max(0, typed.length - before))
    before += line.length + 1
    const y = box.y + 78 + i * 66
    screen.fillText(shown, box.x + 46, y)
    if (shown) {
      end = { x: box.x + 46 + screen.measureText(shown).width, y }
    }
  })
  if (sent <= 0 && (t < asked[1] || t % 0.8 < 0.4)) {
    screen.fillStyle = "#f04e06"
    screen.fillRect(end.x + 8, end.y - 44, 5, 56)
  }
  // What it's done, checked off.
  jobs.forEach((job, i) => {
    const x = easeOut(span(t, (works[i] ?? 0) - 0.1, (works[i] ?? 0) + 0.2))
    if (x <= 0) {
      return
    }
    const y = 344 + i * 104
    screen.globalAlpha = x
    screen.fillStyle = "#16a34a"
    screen.beginPath()
    screen.arc(box.x + 62, y, 32, 0, 7)
    screen.fill()
    screen.strokeStyle = "#ffffff"
    screen.lineWidth = 7
    screen.lineCap = screen.lineJoin = "round"
    screen.beginPath()
    screen.moveTo(box.x + 48, y + 1)
    screen.lineTo(box.x + 58, y + 11)
    screen.lineTo(box.x + 77, y - 10)
    screen.stroke()
    screen.fillStyle = "#fff6ec"
    screen.font = "600 54px Geist"
    screen.fillText(job, box.x + 122, y + 19)
    screen.globalAlpha = 1
  })
  screen.letterSpacing = "0px"
}

export const agents = (made: Materials): Scene => {
  const group = new THREE.Group()
  const slate = paint("#2b2521", { roughness: 0.45, envMapIntensity: 0.5 })
  const plates = clients.map(({ name, x, z }, i) => {
    const plate = new THREE.Group()
    const named = i < 2
    const tall = named ? 0.22 : 0.15
    const label = words(name, { color: named ? "#1f1b18" : "#ffffff", weight: 600 })
    const wide = tall * label.ratio + tall * 0.8
    plate.add(mesh(slab(wide, tall * 1.75, 0.09, 0.05, 5), named ? made.white : slate))
    plate.add(
      at(
        sheet(label.texture, tall * label.ratio, tall, {
          roughness: 0.5,
          emissive: "#ffffff",
          emissiveMap: label.texture,
          emissiveIntensity: named ? 0 : 0.5
        }),
        0.006,
        tall * 0.86,
        0.047
      )
    )
    plate.position.set(x, 0, z)
    plate.rotation.y = -x * 0.1
    group.add(plate)
    return plate
  })
  // The lines between them, and the light that runs along each.
  const lines = clients.map((place, i) => {
    const foot = onScreen(560 + (i % 2 ? 1 : -1) * (60 + i * 26), 700, 0.02)
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(place.x, 0.015, place.z - 0.05),
      new THREE.Vector3(mixed(place.x, foot.x, 0.45), 0.015, mixed(place.z, foot.z, 0.5)),
      new THREE.Vector3(foot.x, 0.02, foot.z + 0.12),
      foot
    ])
    const steps = 70
    const live = new THREE.Mesh(
      new THREE.TubeGeometry(path, steps, 0.009, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff5a10").multiplyScalar(2.4) })
    )
    const beads = Array.from({ length: 2 }, () => {
      const bead = new THREE.Mesh(
        new THREE.SphereGeometry(0.028, 16, 12),
        new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffa060").multiplyScalar(6) })
      )
      group.add(bead)
      return bead
    })
    group.add(live)
    return { path, live, beads, steps }
  })

  return {
    group,
    dark: (t) => 1 - ramp(t, alongside + 0.05, ends - 0.02),
    draw: (screen, t) => {
      if (t < asked[0] - 0.5) {
        const beat = clients.reduce((sum, { opens: when }) => {
          const since = t - opens - when - 0.3
          return sum + (since > 0 ? Math.exp(-since * 6) : 0)
        }, 0)
        splash(screen, 290 * (1 + 0.05 * beat), 1, 130)
        return
      }
      chat(screen, t)
    },
    pose: (t) => {
      plates.forEach((plate, i) => {
        const up = spring(t, opens + (clients[i]?.opens ?? 0) - 0.12, 0.6, 14)
        plate.visible = up > 0
        plate.scale.setScalar(Math.max(1e-4, up))
      })
      lines.forEach(({ path, live, beads, steps }, i) => {
        const start = opens + (clients[i]?.opens ?? 0) + 0.12
        const reach = ramp(t, start, start + 0.4)
        live.visible = reach > 0
        live.geometry.setDrawRange(0, Math.floor(reach * steps) * 48)
        beads.forEach((bead, k) => {
          const trip = (t - start - 0.4) * 0.9 + k / beads.length + i * 0.13
          const x = trip - Math.floor(trip)
          bead.visible = t > start + 0.4
          bead.position.copy(path.getPoint((k + i) % 2 ? 1 - x : x))
          bead.scale.setScalar(easeOut(clamp(x * 6)) * easeOut(clamp((1 - x) * 6)))
        })
      })
    },
    shot: camera([
      { at: opens, eye: [2.5, 1.85, 4.3], look: [0.1, 0.7, -0.5], fov: 34, focus: 4.4, aperture: 0.02 },
      { at: linked + 0.6, eye: [1.05, 1.75, 4], look: [-0.05, 0.6, -0.4], fov: 34, focus: 4, aperture: 0.016 },
      { at: asked[0] - 0.75, eye: [0.2, 1.72, 3.85], look: [-0.05, 0.6, -0.4], fov: 34, focus: 3.7, aperture: 0.016 },
      { at: asked[0] - 0.05, ...facing(560, 350, 1330) },
      { at: plan, ...facing(560, 350, 1200) },
      { at: alongside, ...facing(560, 368, 1120) },
      { at: ends, eye: [0.35, 1.42, 2.6], look: [0.2, 1.08, -0.6], fov: 34, focus: 2.9, aperture: 0.012 }
    ]),
    light: (t) => blend(late, golden, ramp(t, alongside + 0.05, ends - 0.02))
  }
}
