import * as THREE from "three"
import { bestSeller } from "../data"
import { chance, clamp, easeIn, easeOut, hop, mixed, span } from "../motion"
import places from "../screens.json"
import { moments, sections } from "../timeline"
import { camera } from "./camera"
import { bottleAt, facing, morning, onScreen, page } from "./desk"
import { bottleShapes, crowd, engraving, hidden, type Materials, paint, posed, sent, setAll } from "./kit"
import type { Scene } from "./office"
import { flash, type Page, show } from "./screens"

// The best-seller on the seller's desk, then a day of its sales on the screen behind it: the seller's own store and the
// Amazon listing, side by side. Every sale jumps out of its page, and the stock on both goes down by one. It ends on the
// store's picture of the bottle, which the next scene picks up with the bottle itself.

const [from, to] = moments.day
const sales = Array.from({ length: bestSeller.perDay }, (_, i) => ({
  at: mixed(from, to, i / (bestSeller.perDay - 1)),
  // Most of them on Amazon.
  amazon: chance(i, 21) < 0.6
}))
// How many of the day's have sold.
export const soldAt = (t: number) => sales.filter(({ at }) => at <= t).length

// Where each site's window is on the screen, and how large.
const { width, height } = places.shop.size
const scale = 0.69
const windows = {
  shop: { x: 30, y: 196 },
  listing: { x: page.width - 30 - width * scale, y: 196 }
}
// The middle of the bottle in each picture, and how tall it is there.
const pictured = { x: 173, y: 381, tall: 441 }
const inPicture = (name: keyof typeof windows) => ({
  x: windows[name].x + pictured.x * scale,
  y: windows[name].y + pictured.y * scale
})
const flying = 0.62

const wallpaper = (sheet: Page) => {
  const sky = sheet.createLinearGradient(0, 0, page.width, page.height)
  sky.addColorStop(0, "#0f4a4d")
  sky.addColorStop(1, "#0a2a31")
  sheet.fillStyle = sky
  sheet.fillRect(0, 0, page.width, page.height)
}

export const listings = (made: Materials): Scene => {
  const group = new THREE.Group()
  // How lit a page's button is from its last sale.
  const pressed = (t: number, amazon: boolean) =>
    sales.reduce(
      (most, sale) => (sale.amazon === amazon && t >= sale.at ? Math.max(most, 1 - (t - sale.at) / 0.16) : most),
      0
    )
  const left = (t: number) => (bestSeller.inStock + bestSeller.perDay - soldAt(t)).toLocaleString("en-US")
  const site = (sheet: Page, name: keyof typeof windows, draw: () => void) => {
    const { x, y } = windows[name]
    sheet.save()
    sheet.translate(x, y)
    sheet.scale(scale, scale)
    sheet.shadowColor = "rgb(0 0 0 / 0.45)"
    sheet.shadowBlur = 90
    sheet.shadowOffsetY = 40
    sheet.fillStyle = "#ffffff"
    sheet.beginPath()
    sheet.roundRect(0, 0, width, height, 20)
    sheet.fill()
    sheet.shadowColor = "transparent"
    sheet.clip()
    show(sheet, name)
    draw()
    sheet.restore()
  }
  const draw = (sheet: Page, t: number) => {
    wallpaper(sheet)
    const sold = String(soldAt(t))
    sheet.fillStyle = "#fff6ec"
    sheet.textBaseline = "alphabetic"
    sheet.textAlign = "left"
    sheet.letterSpacing = "-5px"
    sheet.font = "600 118px Geist"
    const number = sheet.measureText("00").width
    sheet.font = "600 72px Geist"
    sheet.letterSpacing = "-3px"
    const label = sheet.measureText("sold today").width
    const start = (page.width - number - 26 - label) / 2
    sheet.fillText("sold today", start + number + 26, 152)
    sheet.font = "600 118px Geist"
    sheet.letterSpacing = "-5px"
    sheet.textAlign = "right"
    sheet.fillText(sold, start + number, 152)
    sheet.textAlign = "left"
    sheet.letterSpacing = "0px"
    site(sheet, "shop", () => {
      const { stock, button } = places.shop
      sheet.font = "600 32px Geist"
      sheet.letterSpacing = "-0.6px"
      sheet.fillStyle = "#15803d"
      sheet.fillText(`${left(t)} in stock`, stock.x, stock.y + 33)
      sheet.letterSpacing = "0px"
      flash(sheet, button, "#ffffff", 0.45 * pressed(t, false), 20)
    })
    site(sheet, "listing", () => {
      const { stock, button } = places.listing
      sheet.fillStyle = "#007600"
      sheet.font = "30px Arial"
      sheet.fillText("In Stock", stock.x, stock.y + 27)
      sheet.fillStyle = "#0f1111"
      sheet.font = "26px Arial"
      sheet.fillText(`${left(t)} left`, stock.x, stock.y + 61)
      flash(sheet, button, "#ffffff", 0.55 * pressed(t, true), 31)
    })
  }

  const shapes = bottleShapes(48)
  shapes.body.rotateY(Math.PI)
  const steel = paint("#dedbd6", {
    name: "brushed",
    roughness: 0.26,
    metalness: 1,
    envMapIntensity: 1,
    map: engraving()
  })
  const units = [
    crowd(shapes.body, steel, sales.length),
    crowd(shapes.cap, made.orange, sales.length),
    crowd(shapes.loop, made.orange, sales.length)
  ]
  group.add(...units)
  const pose = (t: number) => {
    sales.forEach((sale, i) => {
      const x = span(t, sale.at, sale.at + flying)
      if (x <= 0 || x >= 1) {
        setAll(units, i, hidden)
        return
      }
      const { x: px, y: py } = inPicture(sale.amazon ? "listing" : "shop")
      const start = onScreen(px, py, 0.02)
      const go = easeIn(x) * 0.5 + x * 0.5
      // Out of the picture and down past the camera, under the words.
      setAll(
        units,
        i,
        posed({
          x: mixed(start.x, start.x * 0.55 + (chance(i, 22) - 0.5) * 0.9, go),
          y: mixed(start.y - 0.13, 0.12, go) + hop(x) * 0.06,
          z: mixed(start.z, 1.2, go),
          rx: go * (0.8 + chance(i, 24) * 1.6),
          ry: (chance(i, 25) - 0.5) * 3 * go,
          rz: (chance(i, 26) - 0.5) * 2.4 * go,
          s: mixed(0.3, 0.24, go) * easeOut(clamp(x * 9))
        })
      )
    })
    sent(units)
  }

  const { x, y } = inPicture("shop")
  return {
    group,
    draw,
    pose,
    shot: camera([
      { at: 0, eye: [2.2, 0.62, 2.45], look: [0.62, 0.52, 0.3], fov: 32, focus: 2.3, aperture: 0.024 },
      {
        at: sections.seller.to - 0.35,
        eye: [1.72, 0.68, 2.72],
        look: [0.6, 0.56, 0.2],
        fov: 32,
        focus: 2.38,
        aperture: 0.024
      },
      { at: sections.listings.from + 0.55, ...facing(560, 352, 1190) },
      { at: sections.listings.to - 0.6, ...facing(560, 352, 1120), hold: true },
      { at: sections.listings.to, ...facing(x, y, (pictured.tall * scale) / 0.742 / (9 / 16)) }
    ]),
    light: () => morning,
    hero: (t) => ({ turn: mixed(-1.1, 0.26, easeOut(span(t, 0, 2.4))), at: bottleAt })
  }
}
