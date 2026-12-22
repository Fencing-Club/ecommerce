import * as THREE from "three"
import { cents, count, order, orderTotal, supplier } from "../data"
import { clamp, easeIn, easeOut, hop, mixed, ramp, span, spring } from "../motion"
import places from "../screens.json"
import { moments, sections } from "../timeline"
import { camera, shaken } from "./camera"
import { facing, golden, morning, onScreen, page, screenAt } from "./desk"
import { at, lit, type Materials, mesh, paint, printed, sheet, slab } from "./kit"
import { warning } from "./light"
import type { Scene } from "./office"
import { flash, type Page, show, window3D } from "./screens"

// Copacker itself, filling the picture. First its Restock page, warning what running out will cost. Then Reorder is
// pressed: the page turns into the purchase order, which is sent, and leaves for the factory on paper.

const { warned, press, lines, sent: sends, paper, leaves } = moments
const { from: opens, to: ends } = sections.reorder
// These pages are a little smaller than the screen.
const fits = page.width / places.restock.size.width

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
    geometry.scale(0.062, 0.062, 0.062)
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
const callout = { x: 296, y: 388, width: 400, height: 47 }
const { reorder: button, lost } = places.restock
const { submit } = places.draft

// How far the warning has come off its page.
const lifted = (t: number) => (t < warned[1] ? easeOut(span(t, warned[0] + 0.25, warned[0] + 0.8)) : 0)

const draw = (screen: Page, t: number) => {
  screen.save()
  screen.scale(fits, fits)
  const turned = t < press ? 0 : easeOut(span(t, press + 0.08, press + 0.32))
  show(screen, "restock")
  // The page goes dark behind the warning.
  flash(screen, { x: 0, y: 0, ...places.restock.size }, "#2a0703", 0.72 * lifted(t), 0)
  flash(screen, button, "#000000", 0.16 * ramp(t, press - 0.06, press) * (1 - turned))
  if (turned > 0) {
    const { width, height } = places.draft.size
    screen.save()
    screen.globalAlpha = turned
    screen.translate(0, (1 - turned) * 26)
    show(screen, "draft")
    screen.fillStyle = "#ffffff"
    for (const [i, part] of parts.entries()) {
      const x = easeOut(span(t, lines[i] ?? 0, (lines[i] ?? 0) + 0.32))
      if (x < 1) {
        screen.globalAlpha = turned
        screen.fillRect(part.x - 4, part.y - 4, part.width + 8, Math.min(part.height + 8, height - part.y + 4))
        // Where it's about to be written.
        screen.globalAlpha = turned * (1 - x)
        screen.fillStyle = "#efefef"
        for (let y = 14; y + 20 < part.height && i > 0; y += 46) {
          for (const [from, wide] of [
            [12, 170],
            [330, 90],
            [610, 74]
          ] as const) {
            screen.beginPath()
            screen.roundRect(part.x + from, part.y + y, wide, 18, 6)
            screen.fill()
          }
        }
        screen.fillStyle = "#ffffff"
        screen.globalAlpha = x
        screen.save()
        screen.beginPath()
        screen.rect(0, 0, width, height)
        screen.clip()
        show(screen, "draft", part, (1 - x) * 18)
        screen.restore()
      }
    }
    screen.restore()
    const went = span(t, sends, sends + 0.22)
    flash(screen, submit, "#000000", 0.2 * ramp(t, sends - 0.06, sends) * (1 - went))
    if (went > 0) {
      screen.save()
      screen.globalAlpha = went
      screen.fillStyle = "#ffffff"
      screen.fillRect(status.x, status.y, status.width, status.height)
      screen.fillRect(submit.x - 6, submit.y - 4, submit.width + 12, submit.height + 8)
      show(screen, "sent", status)
      screen.restore()
      // Sent: its status is lit for a moment.
      flash(screen, { ...status, x: status.x + 4, width: 62 }, "#22c55e", 0.4 * Math.exp(-(t - sends - 0.1) * 4), 15)
    }
  }
  screen.restore()
}

// A point of one of these pages, as the screen counts it.
const on = (x: number, y: number) => [x * fits, y * fits] as const

export const reorder = (made: Materials): Scene => {
  const group = new THREE.Group()
  const each = onScreen(1, 0).x - onScreen(0, 0).x
  const line = window3D(made, callout, callout.width * fits * each, (strip, t) => {
    strip.translate(-callout.x, -callout.y)
    show(strip, "restock", callout)
    flash(strip, callout, "#dc2626", 0.14 + 0.05 * Math.sin(t * 9))
  })
  const lineAt = onScreen(...on(callout.x + callout.width / 2, callout.y + callout.height / 2), 0.012)
  // Out to the middle of the picture.
  const lineTo = onScreen(...on(lost.x + 285, lost.y - 25), 0.5)
  const cursor = pointer()
  group.add(line.group, cursor)

  const front = printed(paperSize.w, paperSize.h, purchaseOrder)
  const across = 1.05
  const paperSheet = new THREE.Group()
  paperSheet.add(
    at(mesh(slab(across, across, 0.008, 0.003, 1), made.white), 0, -across / 2, 0),
    at(
      sheet(front.texture, across - 0.01, across - 0.01, { roughness: 0.75, ...lit(front.texture, 0.35) }),
      0,
      0,
      0.006
    )
  )
  group.add(paperSheet)

  const over = onScreen(...on(button.x + button.width * 0.6, button.y + button.height * 0.6), 0.03)
  const send = onScreen(...on(submit.x + submit.width * 0.6, submit.y + submit.height * 0.62), 0.03)
  const away = onScreen(1250, 900, 0.2)

  return {
    group,
    draw,
    pose: (t) => {
      const off = lifted(t)
      line.group.visible = off > 0
      if (off > 0) {
        line.update(t)
        line.group.position.lerpVectors(lineAt, lineTo, off)
      }
      // In to Reorder, over to Submit, then out of the way.
      const near = ramp(t, opens + 0.1, press - 0.06)
      const over_ = ramp(t, sends - 0.9, sends - 0.1)
      const out = ramp(t, sends + 0.25, sends + 0.9)
      cursor.visible = t > opens - 0.1 && t < sends + 0.9
      cursor.position.copy(away).lerp(over, near).lerp(send, over_).lerp(away, out)
      const click = hop(span(t, press - 0.1, press + 0.14)) + hop(span(t, sends - 0.1, sends + 0.14))
      cursor.position.z += 0.03 + hop(over_) * 0.08 - click * 0.035

      // Its paper copy lifts off the screen, and off to the factory.
      const lift = spring(t, paper, 0.75, 7)
      const go = easeIn(span(t, leaves, leaves + 0.65))
      paperSheet.visible = lift > 0
      paperSheet.position.set(
        mixed(screenAt.x, 0.2, lift) - go * 3.4,
        mixed(screenAt.y, 1.32, lift) + go * 1.1,
        mixed(screenAt.z, 0.55, lift) + go * 1.4
      )
      paperSheet.rotation.set(-0.05 - go * 0.5, mixed(0, -0.16, lift) + go * 1.1, mixed(0, 0.05, lift) + go * 0.5)
      paperSheet.scale.setScalar(mixed(0.5, 1, clamp(lift, 0, 1.1)))
    },
    shot: (t) => shaken(shot(t), t - press, 0.006, 0.3),
    light: (t) => (t < opens ? { ...morning, ...warningRoom } : golden)
  }
}
const warningRoom = { sun: warning.rim, sunPower: 1.4, sky: warning.halo, skyPower: 0.7 }

// Close on the warning. Then on the button, up to the order as it's written, across to send it, and back into the room.
const shot = camera([
  { at: warned[0], ...facing(...on(lost.x + 285, lost.y - 60), 900) },
  { at: warned[1], ...facing(...on(lost.x + 285, lost.y - 20), 770), hold: true },
  { at: opens, ...facing(...on(612, 470), 900) },
  { at: press - 0.1, ...facing(...on(650, 500), 780) },
  { at: press + 0.12, ...facing(...on(650, 500), 770) },
  { at: press + 0.42, ...facing(...on(622, 325), 880) },
  { at: sends - 1.05, ...facing(...on(622, 330), 850) },
  { at: sends - 0.1, ...facing(...on(612, 262), 800) },
  { at: paper + 0.02, ...facing(...on(612, 260), 812) },
  { at: leaves, eye: [0.35, 1.6, 3.4], look: [0.05, 1.42, -0.6], fov: 34, focus: 2.9, aperture: 0.012 },
  { at: ends, eye: [0.5, 1.64, 3.55], look: [0, 1.42, -0.6], fov: 34, focus: 3.2, aperture: 0.012 }
])
