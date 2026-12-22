import * as THREE from "three"
import { chance } from "../motion"
import { at, crowd, type Materials, mesh, paint, posed, printed, sent, sheet, slab, words } from "./kit"

// The forwarder's ship, loaded, with the order's orange container on the near side. It faces +x, with its waterline at
// y = 0.

export const box = { long: 2.42, tall: 1.02, wide: 0.98 }
const deck = 1.95
const lanes = 5
const columns = 9
const columnAt = (column: number) => -9.4 + column * 2.55
const laneAt = (lane: number) => (lane - (lanes - 1) / 2) * 1.04
const high = [4, 5, 5, 4, 5, 4, 4, 3, 2]
const ours = { column: 5, tier: 2, lane: lanes - 1 }
// Where the order's container sits.
export const berth = [columnAt(ours.column), deck + ours.tier * (box.tall + 0.02), laneAt(ours.lane)] as const

// What the rest of them are painted.
export const tones = [
  "#e6dccb",
  "#3f6b7a",
  "#a14f30",
  "#d8cdbb",
  "#56636f",
  "#c9975d",
  "#8fa7b0",
  "#efe8dc",
  "#7a5540",
  "#35596a"
]

// The containers' ribbed steel, in any color.
export const ribbed = () => {
  const ribs = printed(1024, 256, (context) => {
    context.fillStyle = "#808080"
    context.fillRect(0, 0, 1024, 256)
    for (let x = 24; x < 1000; x += 36) {
      const slope = context.createLinearGradient(x, 0, x + 36, 0)
      slope.addColorStop(0, "#808080")
      slope.addColorStop(0.18, "#ffffff")
      slope.addColorStop(0.5, "#ffffff")
      slope.addColorStop(0.68, "#808080")
      slope.addColorStop(1, "#808080")
      context.fillStyle = slope
      context.fillRect(x, 16, 36, 224)
    }
  }).texture
  ribs.colorSpace = THREE.NoColorSpace
  return (color: THREE.ColorRepresentation) =>
    paint(color, { roughness: 0.55, bumpMap: ribs, bumpScale: 5, envMapIntensity: 0.35 })
}

export const freighter = (made: Materials) => {
  const ship = new THREE.Group()
  const outline = (scale: number) => {
    const shape = new THREE.Shape()
    const w = 2.9 * scale
    const tail = -17 * scale
    shape.moveTo(tail, -w * 0.9)
    shape.quadraticCurveTo(tail + 0.4, -w, tail + 2.4, -w)
    shape.lineTo(8, -w)
    shape.bezierCurveTo(12, -w, 15.6, -w * 0.5, 17.6 * scale, 0)
    shape.bezierCurveTo(15.6, w * 0.5, 12, w, 8, w)
    shape.lineTo(tail + 2.4, w)
    shape.quadraticCurveTo(tail + 0.4, w, tail, w * 0.9)
    shape.closePath()
    return shape
  }
  const hull = (scale: number, deep: number, bevel: number) =>
    new THREE.ExtrudeGeometry(outline(scale), {
      depth: deep,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 32
    }).rotateX(-Math.PI / 2)
  const dark = paint("#22303a", { roughness: 0.42, envMapIntensity: 0.55 })
  const white = paint("#f6f1e8", { roughness: 0.5 })
  const planks = paint("#5a4a3f", { roughness: 0.9 })
  ship.add(at(mesh(hull(0.995, 3.1, 0.06), dark), 0, -1.6, 0))
  ship.add(at(mesh(hull(1.006, 0.5, 0), paint("#a8391a", { roughness: 0.6 })), 0, -0.35, 0))
  ship.add(at(mesh(hull(1.008, 0.1, 0), white), 0, 1.12, 0))
  ship.add(at(mesh(hull(0.97, 0.05, 0), planks), 0, 1.56, 0))
  // The raised bow.
  const bow = new THREE.Shape()
  bow.moveTo(11.6, -2.42)
  bow.bezierCurveTo(13.6, -2.2, 16, -1.2, 17.5, 0)
  bow.bezierCurveTo(16, 1.2, 13.6, 2.2, 11.6, 2.42)
  bow.closePath()
  ship.add(
    at(
      mesh(
        new THREE.ExtrudeGeometry(bow, {
          depth: 0.85,
          bevelEnabled: true,
          bevelSize: 0.06,
          bevelThickness: 0.06,
          bevelSegments: 2,
          curveSegments: 24
        }).rotateX(-Math.PI / 2),
        dark
      ),
      0,
      1.5,
      0
    )
  )
  ship.add(at(mesh(slab(0.12, 2.6, 0.12, 0.04), white), 14.6, 2.3, 0))
  const mark = words("PACIFIC LINK", { color: "#f6f1e8", weight: 700, spacing: 0.06 })
  for (const side of [1, -1]) {
    const name = sheet(mark.texture, 0.95 * mark.ratio, 0.95, { roughness: 0.5 })
    name.rotation.y = side > 0 ? 0 : Math.PI
    ship.add(at(name, -3, 0.52, side * 2.98))
  }
  // The bridge and funnel, aft.
  const house = new THREE.Group()
  house.add(mesh(slab(2.5, 5.6, 4.7, 0.12), white))
  house.add(at(mesh(slab(2.9, 0.75, 6.1, 0.1), white), 0.1, 5.2, 0))
  house.add(at(mesh(slab(2.94, 0.36, 6.14, 0.05), made.glass), 0.1, 5.42, 0))
  for (let floor = 0; floor < 4; floor++) {
    house.add(at(mesh(slab(2.54, 0.22, 3.9, 0.03), made.glass), 0, 1.1 + floor * 1.02, 0))
    house.add(at(mesh(slab(1.9, 0.22, 4.74, 0.03), made.glass), 0, 1.1 + floor * 1.02, 0))
  }
  house.add(at(mesh(slab(0.14, 1.9, 0.14, 0.04), white), 0.3, 5.9, 0))
  house.add(at(mesh(slab(0.1, 0.1, 1.7, 0.04), white), 0.3, 7.2, 0))
  ship.add(at(house, -13, 1.6, 0))
  ship.add(at(mesh(slab(1.3, 4.6, 1.7, 0.25), made.orange), -15.3, 1.6, 0))
  ship.add(at(mesh(slab(1.34, 0.6, 1.74, 0.25), made.ink), -15.3, 5.7, 0))

  const steelBox = ribbed()
  const shape = new THREE.BoxGeometry(box.long, box.tall, box.wide).translate(0, box.tall / 2, 0)
  const spots = Array.from({ length: columns }, (_, column) =>
    Array.from({ length: lanes }, (_unused, lane) =>
      Array.from(
        { length: Math.max(1, (high[column] ?? 0) - (chance(column * 7 + lane, 12) > 0.72 ? 1 : 0)) },
        (_other, tier) => ({
          column,
          lane,
          tier
        })
      )
    )
  )
    .flat(2)
    .filter(({ column, lane, tier }) => column !== ours.column || lane !== ours.lane || tier !== ours.tier)
  const cargo = crowd(shape, steelBox("#ffffff"), spots.length)
  spots.forEach(({ column, lane, tier }, i) => {
    cargo.setMatrixAt(i, posed({ x: columnAt(column), y: deck + tier * (box.tall + 0.02), z: laneAt(lane) }))
    cargo.setColorAt(i, new THREE.Color(tones[Math.floor(chance(i, 21) * tones.length)]))
  })
  sent([cargo])
  ship.add(cargo)
  ship.add(at(mesh(slab(columns * 2.55 + 0.2, deck - 1.58, lanes * 1.04 + 0.1, 0.04), made.ink), 0.8, 1.58, 0))
  const our = new THREE.Group()
  our.add(mesh(shape, steelBox("#f04e06")))
  const print = words("RIDGELINE", { color: "#ffffff", weight: 700, spacing: 0.02 })
  our.add(
    at(sheet(print.texture, 0.42 * print.ratio, 0.42, { roughness: 0.5 }), 0, box.tall * 0.56, box.wide / 2 + 0.012)
  )
  const number = words("PO-1042", { color: "#ffffff", weight: 600, spacing: 0.02 })
  our.add(
    at(sheet(number.texture, 0.2 * number.ratio, 0.2, { roughness: 0.5 }), 0, box.tall * 0.24, box.wide / 2 + 0.012)
  )
  ship.add(at(our, ...berth))
  return { ship, our }
}
