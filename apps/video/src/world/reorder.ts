import * as THREE from "three"
import { cents, count, order, orderTotal, supplier } from "../data"
import { clamp, easeIn, easeOut, hop, mixed, ramp, span, spring } from "../motion"
import places from "../screens.json"
import { moments, sections } from "../timeline"
import { camera, shaken } from "./camera"
import { at, ground, lit, type Materials, mesh, paint, printed, sheet, slab } from "./kit"
import { vivid, warning } from "./light"
import { flash, show, window3D } from "./screens"
import type { Set3D } from "./set"
import { hall, warehouse } from "./warehouse"

// Copacker itself. First its Restock page, warning what running out will cost. Then Reorder is pressed: the page turns
// into the purchase order, which is sent, and goes off to the supplier on paper.

const { warned, press, lines, sent: sends, paper, leaves } = moments
const { from: opens, to: ends } = sections.reorder
const wide = 6.4

const paperSize = { w: 1500, h: 1500 }
// The purchase order as it prints.
const purchaseOrder = (page: CanvasRenderingContext2D) => {
  const dark = "#1f1b18"
  const quiet = "#6f675f"
  const text = (
    words: string,
    x: number,
    y: number,
    font: string,
    color: string = dark,
    align: CanvasTextAlign = "left"
  ) => {
    page.font = `${font} Geist`
    page.fillStyle = color
    page.textAlign = align
    page.fillText(words, x, y)
  }
  page.fillStyle = "#ffffff"
  page.fillRect(0, 0, paperSize.w, paperSize.h)
  page.fillStyle = "#f04e06"
  page.fillRect(0, 0, paperSize.w, 26)
  text("Purchase order", 110, 200, "600 104px")
  text(order.number, 110, 290, "500 60px", quiet)
  text("To", 110, 430, "500 48px", quiet)
  text(supplier, 110, 506, "600 64px")
  text("From", 880, 430, "500 48px", quiet)
  text("Ridgeline Goods", 880, 506, "600 64px")
  page.fillStyle = dark
  page.fillRect(110, 590, 1280, 5)
  order.lines.forEach((line, i) => {
    const y = 730 + i * 240
    text(line.name, 110, y, "600 72px")
    text(`${count(line.units)} units at ${cents(line.cost)}`, 110, y + 80, "500 54px", quiet)
    text(cents(line.units * line.cost), 1390, y, "600 72px", dark, "right")
    page.fillStyle = "#e7dfd4"
    page.fillRect(110, y + 126, 1280, 4)
  })
  text("Total", 110, 1270, "600 84px")
  text(cents(orderTotal), 1390, 1270, "700 112px", "#c93c00", "right")
  text("30% deposit, 70% before shipping", 110, 1390, "500 54px", quiet)
}

const pointer = () => {
  const shape = new THREE.Shape()
  const points = [
    [0, 0],
    [0, -2.7],
    [0.7, -2.05],
    [1.15, -3.1],
    [1.65, -2.9],
    [1.2, -1.85],
    [2.15, -1.85]
  ] as const
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)))
  shape.closePath()
  const cut = (grow: number, depth: number) => {
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelSize: grow,
      bevelThickness: 0.05,
      bevelSegments: 4
    })
    geometry.scale(0.2, 0.2, 0.2)
    return geometry
  }
  const group = new THREE.Group()
  group.add(mesh(cut(0.17, 0.3), paint("#ffffff", { roughness: 0.4 })))
  group.add(at(mesh(cut(0.02, 0.3), paint("#1f1b18", { roughness: 0.35, envMapIntensity: 0.7 })), 0, 0, 0.03))
  return group
}

// The parts of the order's page that write themselves, one after another.
const parts = [
  { x: 272, y: 196, width: 700, height: 62 },
  { x: 272, y: 268, width: 700, height: 222 },
  { x: 272, y: 500, width: 700, height: 140 }
]
const status = { x: 372, y: 146, width: 130, height: 30 }

// How far the warning has come off its page.
const lifted = (t: number) => (t < warned[1] ? easeOut(span(t, warned[0] + 0.3, warned[0] + 0.85)) : 0)

export const reorder = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
  const room = warehouse(made, {
    runs: hall(-13, 12, 3),
    lamps: { y: 10.6, rows: [-5, -12, -19], wide: 34 },
    belts: [{ z: -6, from: -16, to: 16, speed: 3.6 }],
    robots: [{ z: -3.4, from: -14, to: 14, speed: -4, count: 3 }],
    dust: { count: 100, wide: 12, tall: 6, near: 6, far: -8 }
  })
  group.add(room.group)
  const { reorder: button, lost } = places.restock
  const { submit } = places.draft
  const callout = { x: 296, y: 388, width: 648, height: 47 }
  const screen = window3D(made, places.restock.size, wide, (page, t) => {
    const turned = t < press ? 0 : easeOut(span(t, press + 0.08, press + 0.32))
    show(page, "restock")
    // The page goes dark behind the warning.
    const { width: across, height: down } = places.restock.size
    flash(page, { x: 0, y: 0, width: across, height: down }, "#2a0703", 0.8 * lifted(t))
    flash(page, button, "#000000", 0.16 * ramp(t, press - 0.06, press) * (1 - turned))
    if (turned <= 0) {
      return
    }
    const { width, height } = places.draft.size
    page.save()
    page.globalAlpha = turned
    page.translate(0, (1 - turned) * 26)
    show(page, "draft")
    page.fillStyle = "#ffffff"
    for (const [i, part] of parts.entries()) {
      const x = easeOut(span(t, lines[i] ?? 0, (lines[i] ?? 0) + 0.32))
      if (x < 1) {
        page.globalAlpha = turned
        page.fillRect(part.x - 4, part.y - 4, part.width + 8, Math.min(part.height + 8, height - part.y + 4))
        page.globalAlpha = x
        page.save()
        page.beginPath()
        page.rect(0, 0, width, height)
        page.clip()
        show(page, "draft", part, (1 - x) * 18)
        page.restore()
      }
    }
    page.restore()
    const went = span(t, sends, sends + 0.22)
    flash(page, submit, "#000000", 0.2 * ramp(t, sends - 0.06, sends) * (1 - went))
    if (went > 0) {
      page.save()
      page.globalAlpha = went
      page.fillStyle = "#ffffff"
      page.fillRect(status.x, status.y, status.width, status.height)
      page.fillRect(submit.x - 6, submit.y - 4, submit.width + 12, submit.height + 8)
      show(page, "sent", status)
      page.restore()
    }
  })
  group.add(screen.group)
  const each = wide / places.restock.size.width
  const line = window3D(made, callout, callout.width * each, (page, t) => {
    page.translate(-callout.x, -callout.y)
    show(page, "restock", callout)
    flash(page, callout, "#dc2626", 0.14 + 0.05 * Math.sin(t * 9))
  })
  const lineAt = screen.spot(callout.x + callout.width / 2, callout.y + callout.height / 2)
  screen.group.add(line.group)
  const cursor = pointer()
  screen.group.add(cursor)

  const front = printed(paperSize.w, paperSize.h, purchaseOrder)
  const across = 2.5
  const paperSheet = new THREE.Group()
  paperSheet.add(
    at(mesh(slab(across, across, 0.014, 0.006, 1), made.white), 0, -across / 2, 0),
    at(sheet(front.texture, across - 0.02, across - 0.02, { roughness: 0.75, ...lit(front.texture, 0.4) }), 0, 0, 0.01)
  )
  group.add(paperSheet)

  const over = screen.spot(button.x + button.width * 0.6, button.y + button.height * 0.6, 0.12)
  const send = screen.spot(submit.x + submit.width * 0.6, submit.y + submit.height * 0.62, 0.12)
  const away = screen.spot(1120, 900, 0.6)
  const middle = new THREE.Vector3(0, 2.3, 0)

  const pose = (t: number) => {
    room.pose(t)
    screen.group.position.copy(middle)
    screen.group.rotation.set(0, t < opens ? -0.12 : mixed(-0.24, -0.08, ramp(t, press + 0.2, press + 1)), 0)
    screen.group.updateMatrixWorld()
    screen.update(t)
    const off = lifted(t)
    line.group.visible = off > 0
    if (off > 0) {
      line.update(t)
      line.group.position.set(lineAt.x, lineAt.y + off * 0.05, lineAt.z + 0.03 + off * 0.42)
      line.group.rotation.set(-0.05 * off, 0.1 * off, 0)
    }
    // In to Reorder, over to Submit, then out of the way.
    const near = ramp(t, opens, press - 0.06)
    const across = ramp(t, sends - 0.9, sends - 0.1)
    const out = ramp(t, sends + 0.25, sends + 0.9)
    cursor.visible = t > opens - 0.1 && t < sends + 0.9
    cursor.position.copy(away).lerp(over, near).lerp(send, across).lerp(away, out)
    const click = hop(span(t, press - 0.1, press + 0.14)) + hop(span(t, sends - 0.1, sends + 0.14))
    cursor.position.z += 0.1 + hop(across) * 0.3 - click * 0.12

    // Its paper copy lifts off the page, and off to the supplier.
    const lift = spring(t, paper, 0.75, 7)
    const go = easeIn(span(t, leaves, leaves + 0.8))
    paperSheet.visible = lift > 0
    paperSheet.position.set(
      mixed(0.4, 2.35, lift) + go * 7,
      mixed(2.2, 2.15, lift) + go * 3.6,
      mixed(0.15, 2.1, lift) - go * 4
    )
    paperSheet.rotation.set(-0.05 - go * 0.5, mixed(-0.24, -0.34, lift) - go * 1.1, mixed(0, -0.07, lift) - go * 0.5)
    paperSheet.scale.setScalar(mixed(0.4, 1, clamp(lift, 0, 1.1)))
  }

  // Close on the warning, then on the button, and back to take in the page beside the headline.
  const { x, y } = screen.spot(lost.x + 165, lost.y - 26).add(middle)
  const point = screen.spot(button.x - 150, button.y - 60).add(middle)
  const title = screen.spot(650, 205).add(middle)
  const shot = camera([
    { at: warned[0], eye: [x + 0.7, y - 0.3, 4.6], look: [x + 0.25, y, 0], fov: 34, focus: 4.6, aperture: 0.03 },
    {
      at: warned[1],
      eye: [x + 0.25, y - 0.12, 3.1],
      look: [x + 0.05, y - 0.05, 0],
      fov: 34,
      focus: 3.1,
      aperture: 0.03,
      hold: true
    },
    {
      at: opens,
      eye: [point.x + 0.2, point.y + 0.1, 3.9],
      look: [point.x, point.y - 0.15, 0],
      fov: 32,
      focus: 3.7,
      aperture: 0.04
    },
    {
      at: press + 0.1,
      eye: [point.x + 0.1, point.y + 0.05, 3.1],
      look: [point.x + 0.1, point.y - 0.2, 0],
      fov: 32,
      focus: 2.9,
      aperture: 0.04
    },
    { at: press + 0.65, eye: [-0.9, 2.9, 8.7], look: [0, 3.04, 0], fov: 32, focus: 8.7, aperture: 0.04 },
    { at: sends - 0.95, eye: [-0.6, 2.92, 8.5], look: [0, 3.05, 0], fov: 32, focus: 8.5, aperture: 0.04 },
    {
      at: sends - 0.05,
      eye: [title.x + 0.2, title.y - 0.1, 4.7],
      look: [title.x, title.y, 0],
      fov: 32,
      focus: 4.7,
      aperture: 0.04
    },
    {
      at: paper + 0.05,
      eye: [title.x + 0.3, title.y - 0.1, 4.5],
      look: [title.x, title.y, 0],
      fov: 32,
      focus: 4.5,
      aperture: 0.04
    },
    { at: leaves, eye: [0.5, 2.7, 9.3], look: [0.12, 2.9, 0], fov: 32, focus: 8.6, aperture: 0.04 },
    { at: ends, eye: [0.9, 2.8, 9.2], look: [0.3, 2.95, 0], fov: 32, focus: 8.6, aperture: 0.04 }
  ])
  return {
    group,
    pose,
    shot: (t) => shaken(shot(t), t - press, 0.02, 0.3),
    light: (t) => (t < opens ? warning : vivid),
    reach: () => ({ center: new THREE.Vector3(0.2, 1.8, 0), radius: 5.4 })
  }
}
