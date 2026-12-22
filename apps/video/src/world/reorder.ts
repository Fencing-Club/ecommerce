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

// Copacker itself, filling the picture. First its Restock page, warning what running out will cost. Then everything one
// supplier makes is reordered at once: the page turns into the purchase order, which is sent, and leaves for the factory
// on paper. Bound for Amazon, the order becomes a shipment for each network, checked against what each one takes.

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
  page.fillRect(110, 580, 1280, 5)
  order.lines.forEach((line, i) => {
    const y = 664 + i * 92
    text(line.name, 110, y, "600 50px")
    text(`${count(line.units)} at ${cents(line.cost)}`, 1010, y, "500 44px", quiet, "right")
    text(cents(line.units * line.cost), 1390, y, "600 50px", dark, "right")
    page.fillStyle = "#e7dfd4"
    page.fillRect(110, y + 30, 1280, 3)
  })
  text("Total", 110, 1300, "600 84px")
  text(cents(orderTotal), 1390, 1300, "700 112px", "#c93c00", "right")
  text("30% deposit, 70% before shipping", 110, 1410, "500 50px", quiet)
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
    geometry.scale(0.04, 0.04, 0.04)
    return geometry
  }
  const group = new THREE.Group()
  group.add(mesh(cut(0.17, 0.3), paint("#ffffff", { roughness: 0.4 })))
  group.add(at(mesh(cut(0.02, 0.3), paint("#1f1b18", { roughness: 0.35, envMapIntensity: 0.7 })), 0, 0, 0.03))
  return group
}

// A page taller than the screen, scrolled down: its header and sidebar stay where they are.
const chrome = { x: 240, y: 56 }
const tall = page.height / fits
const scrolled = (screen: Page, name: "restock" | "draft" | "sent", down: number) => {
  const { width, height } = places[name].size
  show(screen, name)
  if (down > 0) {
    const inside = { width: width - chrome.x, height: tall - chrome.y }
    screen.fillStyle = "#ffffff"
    screen.fillRect(chrome.x, chrome.y, inside.width, inside.height)
    show(screen, name, { x: chrome.x, y: chrome.y + down, ...inside }, -down)
  }
  // Whose account it is, at the foot of the sidebar.
  show(screen, name, { x: 0, y: height - 130, width: chrome.x - 1, height: 130 }, tall - height)
}

const { reorder: button, lost, maker } = places.restock
const { submit, first, second } = places.draft
const { awd } = places.sent

// Restock is scrolled to the supplier whose products are due, where each of them is lit in turn.
const listed = maker.y - 96
const pressed = { ...button, y: button.y - listed }
const due = { x: 272, y: 654 - listed, width: 696, tall: 79, count: order.lines.length }

// The order's page: where its rows are, when each is written, and how far it scrolls to show them all.
const lineTall = second.y - first.y
const line = (i: number) => ({ x: 272, y: first.y - 33 + i * lineTall, width: 697, height: lineTall })
const parts = [
  { at: lines[0] - 0.3, ...line(0), y: 196, height: 62 },
  { at: lines[0] - 0.12, ...line(0), y: 268, height: first.y - 33 - 268 },
  ...order.lines.map((_, i) => ({ at: mixed(lines[0], lines[1], i / (order.lines.length - 1)), ...line(i) }))
]
const total = { x: 700, y: 284, width: 236, height: 28 }
const totaled = moments.totaled
const tableAt = (t: number) => 118 * (ramp(t, lines[0] + 0.5, lines[1]) - ramp(t, sends - 1.1, sends - 0.5))
const status = { x: 372, y: 146, width: 130, height: 30 }
const callout = { x: lost.x - 43, y: lost.y - 13, width: 400, height: 47 }

// How far the warning has come off its page.
const lifted = (t: number) => (t < warned[1] ? easeOut(span(t, warned[0] + 0.25, warned[0] + 0.8)) : 0)

// The Restock page: the warning at its top, then everything one supplier makes that's due.
const restock = (screen: Page, t: number, turned: number) => {
  scrolled(screen, "restock", t < opens - 0.5 ? 0 : listed)
  flash(screen, { x: 0, y: 0, ...places.restock.size }, "#1d0502", 0.86 * lifted(t), 0)
  if (t > opens - 0.5) {
    for (let i = 0; i < due.count; i++) {
      const since = t - opens - 0.15 - i * 0.11
      const row = { x: due.x, y: due.y + i * due.tall, width: due.width, height: due.tall }
      flash(screen, row, "#f04e06", since > 0 ? 0.13 * Math.exp(-since * 2.6) : 0, 0)
    }
    flash(screen, pressed, "#000000", 0.16 * ramp(t, press - 0.06, press) * (1 - turned))
  }
}

// The order, writing itself a line at a time, then adding itself up.
const written = (screen: Page, t: number) => {
  const down = tableAt(t)
  scrolled(screen, "draft", down)
  screen.save()
  screen.beginPath()
  screen.rect(chrome.x, chrome.y, places.draft.size.width, tall)
  screen.clip()
  screen.translate(0, -down)
  for (const { at: from, ...part } of parts) {
    const x = easeOut(span(t, from, from + 0.3))
    if (x < 1) {
      screen.fillStyle = "#ffffff"
      screen.fillRect(part.x - 2, part.y, part.width + 4, part.height + (part.y === 196 ? 6 : 1))
      screen.save()
      screen.globalAlpha = x
      show(screen, "draft", part, (1 - x) * 22)
      screen.restore()
    }
    flash(screen, part, "#f04e06", t > from ? 0.12 * Math.exp(-(t - from) * 3.4) : 0, 0)
  }
  const added = easeOut(span(t, totaled, totaled + 0.3))
  if (added < 1 && t > lines[0] - 0.2) {
    screen.fillStyle = "#ffffff"
    screen.fillRect(total.x, total.y, total.width, total.height)
    screen.save()
    screen.globalAlpha = added
    show(screen, "draft", total)
    screen.restore()
  }
  flash(screen, { ...total, x: 866, width: 70 }, "#f04e06", t > totaled ? 0.3 * Math.exp(-(t - totaled) * 3) : 0, 8)
  screen.restore()
}

// The shipment: the order's now bound for Amazon, so its one table parts into a shipment for each network.
const place = { x: 480, y: 209, width: 210, height: 30 }
const { from: ships } = sections.shipment
const { planned, checks } = moments
const shipments = (screen: Page, t: number) => {
  const down = (awd.y - 330) * ramp(t, planned + 0.35, planned + 1)
  const parted = easeOut(span(t, planned, planned + 0.4))
  if (parted < 1) {
    show(screen, "draft")
    show(screen, "sent", status)
    screen.fillStyle = "#ffffff"
    screen.fillRect(submit.x - 6, submit.y - 4, submit.width + 12, submit.height + 8)
    // Where it's going.
    const bound = span(t, ships + 0.25, ships + 0.45)
    if (bound > 0) {
      screen.save()
      screen.globalAlpha = bound
      screen.fillRect(place.x, place.y - 2, place.width, place.height + 6)
      show(screen, "sent", place, 2)
      screen.restore()
      flash(screen, { x: 503, y: 212, width: 98, height: 28 }, "#f04e06", 0.3 * Math.exp(-(t - ships - 0.3) * 3), 14)
    }
  }
  if (parted > 0) {
    screen.save()
    screen.globalAlpha = parted
    screen.translate(0, (1 - parted) * 30)
    scrolled(screen, "sent", down)
    screen.restore()
  }
  // The page dims behind its rules.
  flash(screen, { x: 0, y: 0, width: 1000, height: tall }, "#17110d", 0.55 * ramp(t, checks - 0.05, checks + 0.4), 0)
}

const draw = (screen: Page, t: number) => {
  screen.save()
  screen.scale(fits, fits)
  if (t >= ships) {
    shipments(screen, t)
    screen.restore()
    return
  }
  const turned = t < press ? 0 : easeOut(span(t, press + 0.08, press + 0.32))
  if (turned < 1) {
    restock(screen, t, turned)
  }
  if (turned > 0) {
    screen.save()
    screen.globalAlpha = turned
    screen.translate(0, (1 - turned) * 26)
    written(screen, t)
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
      flash(screen, { ...status, x: status.x + 4, width: 100 }, "#22c55e", 0.4 * Math.exp(-(t - sends - 0.1) * 4), 15)
    }
  }
  screen.restore()
}

// A point of one of these pages, as the screen counts it.
const on = (x: number, y: number) => [x * fits, y * fits] as const

export const reorder = (made: Materials): Scene => {
  const group = new THREE.Group()
  const each = onScreen(1, 0).x - onScreen(0, 0).x
  // What each network asks of a carton, off the page and checked a rule at a time.
  const asks = (["fba", "awd"] as const).map((name, n) => {
    const rules = { fba: [170, 218, 246, 294, 342], awd: [170, 198, 226, 254, 282, 310] }[name]
    const { size } = places[name]
    const card = window3D(made, size, 1.22, (sheet, t) => {
      sheet.fillStyle = "#ffffff"
      sheet.fillRect(0, 0, size.width, size.height)
      show(sheet, name)
      rules.forEach((y, i) => {
        const x = spring(t, checks + 0.42 + n * 0.12 + i * 0.13, 0.5, 18)
        if (x <= 0) {
          return
        }
        sheet.fillStyle = "#ffffff"
        sheet.fillRect(12, y - 11, 22, 22)
        sheet.save()
        sheet.translate(24, y)
        sheet.scale(x, x)
        sheet.fillStyle = "#16a34a"
        sheet.beginPath()
        sheet.arc(0, 0, 9.5, 0, 7)
        sheet.fill()
        sheet.strokeStyle = "#ffffff"
        sheet.lineWidth = 2.2
        sheet.lineCap = sheet.lineJoin = "round"
        sheet.beginPath()
        sheet.moveTo(-4, 0.4)
        sheet.lineTo(-1.2, 3.2)
        sheet.lineTo(4.2, -3)
        sheet.stroke()
        sheet.restore()
      })
    })
    group.add(card.group)
    return { ...card, from: onScreen(560, 380, 0.01), to: new THREE.Vector3(n ? 0.6 : -0.6, 1.3, -0.12), n }
  })
  const warns = window3D(made, callout, callout.width * fits * each, (strip, t) => {
    strip.translate(-callout.x, -callout.y)
    show(strip, "restock", callout)
    flash(strip, callout, "#dc2626", 0.14 + 0.05 * Math.sin(t * 9))
  })
  const lineAt = onScreen(...on(callout.x + callout.width / 2, callout.y + callout.height / 2), 0.012)
  // Out to the middle of the picture.
  const lineTo = onScreen(...on(lost.x + 285, lost.y - 25), 0.5)
  const cursor = pointer()
  group.add(warns.group, cursor)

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

  const over = onScreen(...on(pressed.x + pressed.width * 0.6, pressed.y + pressed.height * 0.6), 0.03)
  const send = onScreen(...on(submit.x + submit.width * 0.6, submit.y + submit.height * 0.62), 0.03)
  const away = onScreen(1250, 900, 0.2)

  return {
    group,
    draw,
    pose: (t) => {
      const off = lifted(t)
      warns.group.visible = off > 0
      if (off > 0) {
        warns.update(t)
        warns.group.position.lerpVectors(lineAt, lineTo, off)
      }
      // In to Reorder, over to Submit, then out of the way.
      const near = ramp(t, opens + 0.1, press - 0.06)
      const over_ = ramp(t, sends - 0.9, sends - 0.1)
      const out = ramp(t, sends + 0.25, sends + 0.9)
      cursor.visible = t > opens - 0.1 && t < sends + 0.9
      cursor.position.copy(away).lerp(over, near).lerp(send, over_).lerp(away, out)
      const click = hop(span(t, press - 0.1, press + 0.14)) + hop(span(t, sends - 0.1, sends + 0.14))
      cursor.position.z += 0.03 + hop(over_) * 0.08 - click * 0.035

      for (const card of asks) {
        const x = spring(t, checks - 0.05 + card.n * 0.12, 0.85, 7.5)
        card.group.visible = x > 0 && t > ships
        if (card.group.visible) {
          card.update(t)
          card.group.position.lerpVectors(card.from, card.to, x)
          card.group.rotation.set(0, (card.n ? -0.2 : 0.2) * x, 0)
          card.group.scale.setScalar(mixed(0.45, 0.86, clamp(x, 0, 1.1)))
        }
      }

      // Its paper copy lifts off the screen, and off to the factory.
      const lift = spring(t, paper, 0.75, 7)
      const go = easeIn(span(t, leaves, leaves + 0.65))
      paperSheet.visible = lift > 0 && t < ships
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

// Close on the warning. Then on everything that's due and its button, up to the order as it's written, across to send it,
// and back into the room. Last, on the order as it becomes shipments, and back as their rules come off the page.
const shot = camera([
  { at: warned[0], ...facing(...on(lost.x + 285, lost.y - 60), 900) },
  { at: warned[1], ...facing(...on(lost.x + 285, lost.y - 20), 770), hold: true },
  { at: opens, ...facing(...on(610, 345), 960) },
  { at: press - 0.1, ...facing(...on(650, 320), 830) },
  { at: press + 0.12, ...facing(...on(650, 320), 820) },
  { at: press + 0.42, ...facing(...on(622, 340), 880) },
  { at: sends - 1.05, ...facing(...on(622, 345), 860) },
  { at: sends - 0.1, ...facing(...on(612, 280), 800) },
  { at: paper + 0.02, ...facing(...on(612, 278), 812) },
  { at: leaves, eye: [0.35, 1.6, 3.4], look: [0.05, 1.42, -0.6], fov: 34, focus: 2.9, aperture: 0.012 },
  { at: ends, eye: [0.5, 1.64, 3.55], look: [0, 1.42, -0.6], fov: 34, focus: 3.2, aperture: 0.012, hold: true },
  { at: ships + 0.001, ...facing(...on(612, 290), 860) },
  { at: planned, ...facing(...on(616, 310), 820) },
  { at: checks - 0.4, ...facing(...on(616, 325), 850) },
  { at: checks + 0.35, eye: [0, 1.46, 2.7], look: [0, 1.38, -0.6], fov: 34, focus: 2.82, aperture: 0.006 },
  { at: sections.shipment.to, eye: [0, 1.46, 2.6], look: [0, 1.38, -0.6], fov: 34, focus: 2.67, aperture: 0.006 }
])
