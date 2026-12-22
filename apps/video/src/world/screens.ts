import { staticFile } from "remotion"
import * as THREE from "three"
import places from "../screens.json"
import { fps } from "../timeline"
import { at, type Materials, mesh, paint, printed } from "./kit"

// The app's own pages, and the store's, photographed by scripts/screens.ts, and the windows that show them in the
// scenes. Everything drawn in a window is placed in the page's own pixels.

const names = [
  "shop",
  "listing",
  "stores",
  "connected",
  "sales",
  "stock",
  "restock",
  "draft",
  "sent",
  "fba",
  "awd",
  "asking",
  "answered"
] as const
type Name = (typeof names)[number]

const pictures = new Map<Name, HTMLImageElement>()
let loading: Promise<unknown> | undefined
export const screensReady = () =>
  (loading ??= Promise.all(
    names.map(async (name) => {
      const image = new Image()
      image.src = staticFile(`screens/${name}.png`)
      await image.decode()
      pictures.set(name, image)
    })
  ))

type Box = { x: number; y: number; width: number; height: number }
export type Page = CanvasRenderingContext2D

// Draws a page, or the part of it asked for, at the same place in the window or `down` from it.
export const show = (page: Page, name: Name, part?: Box, down = 0) => {
  const image = pictures.get(name)
  if (!image) {
    throw new Error(`The ${name} screen isn't loaded`)
  }
  const { width, height } = places[name].size
  const box = part ?? { x: 0, y: 0, width, height }
  const scale = image.width / width
  page.drawImage(
    image,
    box.x * scale,
    box.y * scale,
    box.width * scale,
    box.height * scale,
    box.x,
    box.y + down,
    box.width,
    box.height
  )
}

const corner = 14
const rounded = (w: number, h: number, r: number) => {
  const shape = new THREE.Shape()
  shape.moveTo(-w / 2 + r, -h / 2)
  shape.lineTo(w / 2 - r, -h / 2)
  shape.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0)
  shape.lineTo(w / 2, h / 2 - r)
  shape.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2)
  shape.lineTo(-w / 2 + r, h / 2)
  shape.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI)
  shape.lineTo(-w / 2, -h / 2 + r)
  shape.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5)
  return shape
}

// A window standing in a scene, `wide` across, its middle at its group's own place. `draw` paints its page.
export const window3D = (
  made: Materials,
  size: { width: number; height: number },
  wide: number,
  draw: (page: Page, t: number) => void,
  rim: THREE.Material = made.white
) => {
  const each = wide / size.width
  const tall = size.height * each
  const sharp = 3
  const thick = wide * 0.012
  const group = new THREE.Group()
  const body = new THREE.ExtrudeGeometry(rounded(wide, tall, corner * each), {
    depth: thick,
    bevelEnabled: true,
    bevelSize: thick * 0.3,
    bevelThickness: thick * 0.3,
    bevelSegments: 3,
    curveSegments: 10
  })
  body.translate(0, 0, -thick * 1.3)
  group.add(mesh(body, rim))
  const paper = (t: number) => (page: Page) => {
    page.save()
    page.scale(sharp, sharp)
    page.beginPath()
    page.roundRect(0, 0, size.width, size.height, corner)
    page.clip()
    draw(page, t)
    page.restore()
  }
  const print = printed(size.width * sharp, size.height * sharp, () => undefined)
  // Lit from within, like any screen, with a little of the room on its glass.
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(wide, tall),
    paint("#0a0a0a", {
      name: "screen",
      emissive: "#ffffff",
      emissiveMap: print.texture,
      emissiveIntensity: 1.08,
      map: print.texture,
      transparent: true,
      roughness: 0.24,
      envMapIntensity: 0.22
    })
  )
  group.add(at(glass, 0, 0, thick * 0.02))
  let drawn = Number.NaN
  return {
    group,
    // Paints the page as it is in a moment's frame, once however many exposures the frame takes.
    update: (t: number) => {
      const frame = Math.round(t * fps)
      if (frame !== drawn) {
        drawn = frame
        print.redraw(paper(frame / fps))
      }
    },
    // Where a point on the page is, `out` in front of the glass, in the window's own space.
    spot: (x: number, y: number, out = 0) =>
      new THREE.Vector3((x - size.width / 2) * each, (size.height / 2 - y) * each, out)
  }
}

// A mark over part of a page: a button pressed, or a line to look at.
export const flash = (page: Page, { x, y, width, height }: Box, color: string, strength: number, radius = 9) => {
  if (strength <= 0) {
    return
  }
  page.save()
  page.globalAlpha = strength
  page.fillStyle = color
  page.beginPath()
  page.roundRect(x, y, width, height, radius)
  page.fill()
  page.restore()
}
