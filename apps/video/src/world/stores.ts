import * as THREE from "three"
import { splashed } from "../logo"
import { chance, clamp, easeIn, easeOut, hop, mixed, ramp, span } from "../motion"
import places from "../screens.json"
import { moments, sections } from "../timeline"
import { camera } from "./camera"
import { facing, golden, onScreen, page } from "./desk"
import {
  crowd,
  drawLogo,
  hidden,
  type Materials,
  paint,
  posed,
  sent,
  setAll,
  slab,
  type Store,
  storeFace,
  tile
} from "./kit"
import type { Scene } from "./office"
import { flash, type Page, show } from "./screens"

// The seller connects their three stores: each lands on the desk as it's named, and its orders run into the screen. Then
// the screen fills the picture with every unit left, going down as they sell.

const stores: { store: Store; x: number; tape: string; share: number }[] = [
  { store: "amazon", x: -0.98, tape: "#ff9900", share: 0.62 },
  { store: "shopify", x: 0, tape: "#95bf47", share: 0.88 },
  { store: "ebay", x: 0.98, tape: "#0064d2", share: 1 }
]
const standing = 0.05
const size = 0.66
const parcels = 190
const flying = 0.72
const flights = Array.from({ length: parcels }, (_, i) => {
  const pick = chance(i, 1)
  const from = stores.findIndex(({ share }) => pick < share)
  const opened = moments.stores[from] ?? 0
  return { from, leaves: opened + 0.2 + chance(i, 3) * (moments.stock - 0.72 - opened) }
})

// The units left of every product, each going down as it sells: how many there are, and how long between its sales.
const { units, next } = places.stock
const onHand = units.x + 107
const products = [
  { units: 3702, every: 0.5 },
  { units: 1331, every: 1.3 },
  { units: 1464, every: 1.2 },
  { units: 738, every: 1.9 },
  { units: 1220, every: 1.5 },
  { units: 732, every: 2 },
  { units: 1576, every: 1.7 }
]
const left = (sheet: Page, t: number) => {
  show(sheet, "stock")
  sheet.font = "400 14px Geist"
  sheet.textAlign = "right"
  sheet.textBaseline = "alphabetic"
  products.forEach((product, i) => {
    const time = t - moments.stock - 0.3 - chance(i, 91) * 0.3
    const sold = Math.floor(Math.max(0, time) / product.every)
    if (sold <= 0) {
      return
    }
    const y = units.y + i * (next.y - units.y)
    const lit = Math.max(0, 1 - (time % product.every) / 0.24)
    for (const x of [units.x, onHand]) {
      sheet.fillStyle = "#ffffff"
      sheet.fillRect(x - 6, y - 4, units.width + 10, units.height + 8)
      flash(sheet, { x: x - 9, y: y - 5, width: units.width + 18, height: 28 }, "#f04e06", 0.2 * lit, 7)
      sheet.fillStyle = "#0a0a0a"
      sheet.fillText((product.units - sold).toLocaleString("en-US"), x + units.width, y + 14)
    }
  })
  sheet.textAlign = "left"
}

// The front of the logo's carton, filling the screen: the film goes in to the carton, and comes out of the screen.
const kraft = "#da9f64"
const closest = 600
const splash = (sheet: Page, shown: number) => {
  const size = splashed * closest * (9 / 16)
  sheet.save()
  sheet.globalAlpha = shown
  sheet.fillStyle = kraft
  sheet.fillRect(0, 0, page.width, page.height)
  drawLogo(sheet, (page.width - size) / 2, (page.height - size) / 2, size)
  sheet.restore()
}

// The page of stores is a little smaller than the screen.
const fits = page.width / places.stores.size.width
const cards = ["amazon", "shopify", "ebay"] as const
const connecting = (sheet: Page, t: number) => {
  sheet.fillStyle = "#ffffff"
  sheet.fillRect(0, 0, page.width, page.height)
  sheet.save()
  sheet.scale(fits, fits)
  sheet.translate(0, 20)
  // Only the stores: what's under them is for later.
  const whole = { x: 0, y: 0, width: places.stores.size.width, height: 0 }
  show(sheet, "connected", { ...whole, height: 540 })
  cards.forEach((name, i) => {
    const on = t >= (moments.stores[i] ?? 0) + 0.12
    const { x, y, width, height } = places.connected[name]
    const before = places.stores[name]
    if (!on) {
      sheet.fillStyle = "#ffffff"
      sheet.fillRect(x - 2, y - 2, width + 4, height + 4)
      show(sheet, "stores", { ...before, x: before.x - 1, width: before.width + 2 }, y - before.y)
    }
    const since = t - (moments.stores[i] ?? 0) - 0.12
    flash(sheet, { x, y, width, height }, "#22c55e", since > 0 ? 0.28 * Math.exp(-since * 4) : 0, 12)
  })
  sheet.restore()
}

export const storefronts = (made: Materials): Scene => {
  const group = new THREE.Group()
  const tiles = stores.map(({ store }) => {
    const face = tile(size, 0.15, made.white, storeFace(store), store === "ebay" ? 0.8 : 0.66, 0.25)
    group.add(face)
    return face
  })
  const boxes = crowd(slab(0.1, 0.1, 0.1, 0.008, 2), made.card, parcels)
  const tapes = crowd(slab(0.024, 0.102, 0.102, 0.002, 1), paint("#ffffff", { roughness: 0.4 }), parcels)
  flights.forEach(({ from }, i) => tapes.setColorAt(i, new THREE.Color(stores[from]?.tape)))
  group.add(boxes, tapes)
  const shot = camera([
    // Out of the logo's carton, which the film has just gone in to.
    { at: sections.connect.from, ...facing(560, 350, closest) },
    { at: sections.connect.from + 0.2, ...facing(560, 350, 680) },
    {
      at: moments.stores[0] + 0.05,
      eye: [-0.5, 1.5, 3.5],
      look: [-0.12, 0.8, -0.6],
      fov: 34,
      focus: 3.5,
      aperture: 0.014
    },
    {
      at: moments.stores[2] + 0.25,
      eye: [0.2, 1.52, 3.65],
      look: [0.04, 0.8, -0.6],
      fov: 34,
      focus: 3.7,
      aperture: 0.014
    },
    { at: moments.stock + 0.35, ...facing(664, 416, 900) },
    { at: sections.connect.to, ...facing(660, 424, 868) }
  ])
  return {
    group,
    draw: (sheet, t) => {
      const turned = ramp(t, moments.stock - 0.12, moments.stock + 0.22)
      if (turned < 1) {
        connecting(sheet, t)
        const shown = 1 - span(t, sections.connect.from + 0.5, sections.connect.from + 0.7)
        if (shown > 0) {
          splash(sheet, shown)
        }
      }
      if (turned > 0) {
        sheet.save()
        sheet.beginPath()
        sheet.rect(0, page.height * (1 - turned), page.width, page.height)
        sheet.clip()
        left(sheet, t)
        sheet.restore()
      }
    },
    pose: (t) => {
      tiles.forEach((face, i) => {
        const opens = moments.stores[i] ?? 0
        const drop = span(t, opens - 0.24, opens)
        const since = t - opens
        const squash = since > 0 ? 0.1 * Math.exp(-since * 9) * Math.cos(since * 30) : 0
        const kick = flights.reduce(
          (sum, { from, leaves }) => (from === i && t > leaves && t < leaves + 0.14 ? sum + 0.01 : sum),
          0
        )
        face.visible = drop > 0 && t < moments.stock + 0.6
        face.position.set(stores[i]?.x ?? 0, (1 - easeIn(drop)) * 2.4, standing)
        face.scale.set(1 + squash * 0.7 + kick, 1 - squash + kick, 1)
        face.rotation.y = (1 - easeOut(span(t, opens - 0.24, opens + 0.4))) * (i - 1 || 0.4) * -0.6 - (i - 1) * 0.12
      })
      flights.forEach(({ from, leaves }, i) => {
        const x = span(t, leaves, leaves + flying)
        if (x <= 0 || x >= 1) {
          setAll([boxes, tapes], i, hidden)
          return
        }
        const start = { x: stores[from]?.x ?? 0, y: size * 0.75, z: standing - 0.1 }
        const end = onScreen(560 + (chance(i, 11) - 0.5) * 560, 330 + (chance(i, 12) - 0.5) * 260, 0)
        const go = easeIn(x) * 0.6 + x * 0.4
        setAll(
          [boxes, tapes],
          i,
          posed({
            x: mixed(start.x, end.x, go) + (chance(i, 13) - 0.5) * hop(x) * 0.7,
            y: mixed(start.y, end.y, go) + hop(x) * (0.3 + chance(i, 6) * 0.35),
            z: mixed(start.z, end.z, go) + hop(x) * 0.35,
            rx: x * 5 * (chance(i, 8) - 0.5),
            ry: x * 6 * (chance(i, 7) - 0.5),
            s: easeOut(clamp(x * 6)) * (1 - easeIn(clamp((x - 0.82) / 0.18)) * 0.8)
          })
        )
      })
      sent([boxes, tapes])
    },
    shot,
    light: () => golden,
    // Out of the stores' way.
    hero: () => ({ turn: -0.4, at: new THREE.Vector3(1.72, 0, 0.12) })
  }
}
