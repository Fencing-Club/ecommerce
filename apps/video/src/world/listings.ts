import * as THREE from "three"
import { bestSeller } from "../data"
import { chance, clamp, easeIn, easeOut, hop, mixed, ramp, span, spring } from "../motion"
import places from "../screens.json"
import { moments, sections } from "../timeline"
import { camera } from "./camera"
import { bottleShapes, crowd, engraving, ground, hidden, type Materials, paint, posed, sent, setAll } from "./kit"
import { behind, tide } from "./light"
import { flash, type Page, show, window3D } from "./screens"
import type { Set3D } from "./set"
import { hall, warehouse } from "./warehouse"

// A day's sales, where they happen: the bottle on the seller's own store and on Amazon. Every sale jumps out of its
// page, and the stock on both goes down by one.

const [from, to] = moments.day
const sales = Array.from({ length: bestSeller.perDay }, (_, i) => ({
  at: mixed(from, to, i / (bestSeller.perDay - 1)),
  // Most of them on Amazon.
  amazon: chance(i, 21) < 0.6
}))
// How many of the day's have sold.
export const soldAt = (t: number) => sales.filter(({ at }) => at <= t).length

const page = places.shop.size
const flying = 0.95

export const listings = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
  const room = warehouse(made, {
    runs: hall(-13, 12, 3),
    lamps: { y: 10.6, rows: [-5, -12, -19], wide: 34 },
    belts: [{ z: -6.4, from: -16, to: 16, speed: 3.2 }],
    dust: { count: 90, wide: 12, tall: 5, near: 4, far: -7 }
  })
  group.add(room.group)

  // How lit a page's button is from its last sale.
  const pressed = (t: number, amazon: boolean) =>
    sales.reduce(
      (most, sale) => (sale.amazon === amazon && t >= sale.at ? Math.max(most, 1 - (t - sale.at) / 0.16) : most),
      0
    )
  const left = (t: number) => (bestSeller.inStock + bestSeller.perDay - soldAt(t)).toLocaleString("en-US")
  const store = window3D(made, page, 3.75, (sheet: Page, t) => {
    show(sheet, "shop")
    const { stock, button } = places.shop
    sheet.font = "600 18px Geist"
    sheet.fillStyle = "#15803d"
    sheet.fillText(`${left(t)} in stock`, stock.x, stock.y + 19)
    flash(sheet, button, "#ffffff", 0.45 * pressed(t, false), 15)
  })
  const amazon = window3D(made, page, 3.75, (sheet: Page, t) => {
    show(sheet, "listing")
    const { stock, button } = places.listing
    sheet.fillStyle = "#007600"
    sheet.font = "19px Arial"
    sheet.fillText("In Stock", stock.x, stock.y + 18)
    sheet.fillStyle = "#0f1111"
    sheet.font = "15px Arial"
    sheet.fillText(`${left(t)} left`, stock.x, stock.y + 40)
    flash(sheet, button, "#ffffff", 0.55 * pressed(t, true), 19)
  })
  group.add(store.group, amazon.group)

  const shapes = bottleShapes(48)
  shapes.body.rotateY(Math.PI)
  const steel = paint("#dedbd6", { roughness: 0.26, metalness: 1, envMapIntensity: 1, map: engraving() })
  const units = [
    crowd(shapes.body, steel, sales.length),
    crowd(shapes.cap, made.orange, sales.length),
    crowd(shapes.loop, made.orange, sales.length)
  ]
  group.add(...units)
  const start = new THREE.Vector3()

  const pose = (t: number) => {
    room.pose(t)
    const opens = [spring(t, sections.listings.from - 0.3, 0.8, 11), spring(t, sections.listings.from - 0.18, 0.8, 11)]
    ;[store, amazon].forEach(({ group: each }, i) => {
      const side = i ? 1 : -1
      const x = opens[i] ?? 0
      each.position.set(side * mixed(5.4, 1.98, x), 1.55, -0.3)
      each.rotation.set(0, side * mixed(-1.1, -0.27, x), 0)
      each.updateMatrixWorld()
    })
    store.update(t)
    amazon.update(t)
    sales.forEach((sale, i) => {
      const x = span(t, sale.at, sale.at + flying)
      if (x <= 0 || x >= 1) {
        setAll(units, i, hidden)
        return
      }
      const side = sale.amazon ? 1 : -1
      const window = sale.amazon ? amazon : store
      // Out of the photo on the page, over the camera's shoulder.
      start.copy(window.spot(sale.amazon ? 216 : 294, 560, 0.05)).applyMatrix4(window.group.matrixWorld)
      const go = easeIn(x) * 0.45 + x * 0.55
      setAll(
        units,
        i,
        posed({
          x: mixed(start.x, side * mixed(0.4, 4.4, chance(i, 22)), go),
          y: mixed(start.y, -0.9, go) + hop(x) * (0.9 + chance(i, 23) * 0.7),
          z: mixed(start.z, 6.6, go),
          rx: go * (1.4 + chance(i, 24) * 2.4),
          ry: (chance(i, 25) - 0.5) * 3 * go,
          rz: (chance(i, 26) - 0.5) * 2.6 * go,
          s: mixed(1.05, 0.62, easeOut(clamp(x * 2))) * easeOut(clamp(x * 9))
        })
      )
    })
    sent(units)
  }
  return {
    group,
    pose,
    shot: camera([
      { at: sections.listings.from, eye: [0, 1.55, 6.9], look: [0, 1.78, 0], fov: 34, focus: 7.1, aperture: 0.03 },
      { at: sections.listings.to, eye: [0, 1.7, 7.7], look: [0, 1.8, 0], fov: 34, focus: 7.9, aperture: 0.03 }
    ]),
    light: (t) => ({
      ...behind(tide, 0, 2.6, -30, 0.7),
      exposure: 1.04 + 0.55 * (1 - ramp(t, sections.listings.from, sections.listings.from + 0.3))
    }),
    reach: () => ({ center: new THREE.Vector3(0, 1.4, 0.4), radius: 5.4 })
  }
}
