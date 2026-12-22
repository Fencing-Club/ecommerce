import * as THREE from "three"
import { bestSeller, leadTime, makes, ships } from "../data"
import { chance, easeBoth, easeIn, easeOut, mixed, ramp, span, spring } from "../motion"
import { moments, sections } from "../timeline"
import { camera, shaken } from "./camera"
import type { Light } from "./cinema"
import {
  at,
  bottleShapes,
  crowd,
  engraving,
  ground,
  type Materials,
  mesh,
  paint,
  posed,
  sent,
  setAll,
  sheet,
  slab,
  words
} from "./kit"
import { ink } from "./light"
import { foliage } from "./plants"
import { lorry, plant } from "./props"
import type { Set3D } from "./set"
import { freighter } from "./ship"
import { warehouse } from "./warehouse"

// Why it's too late to reorder, on one line of days from today: a shelf with as many days of stock as are left, over
// the factory that makes more and the ship that brings it, each as long as it takes. As the voice says how late it is,
// the factory and the ship slide back until the ship is in when the shelf runs out, and where the factory starts is
// the day to have ordered.

const { lasts, made: making, shipped, whole, slides } = moments
const { from: opens, to: ends } = sections.soldOut
const late = leadTime - bestSeller.daysLeft
const day = 0.42
const deep = 4.6
const back = -2
const block = 2.2
const shelfAt = 7.8
const front = back + deep / 2
const cream = "#fff3ee"

// How far the factory and the ship have slid, in days.
const slid = (t: number) => late * easeBoth(span(t, slides[0], slides[1]))

// Where the line of days is marked, for the words over it.
export const todayAt = new THREE.Vector3(0, shelfAt + 1.9, front)
export const orderAt = (t: number) => new THREE.Vector3(-slid(t) * day, shelfAt + 1.9, front)

export const journeyShot = camera([
  { at: opens, eye: [0.9, 9.1, 6.2], look: [3, 8.8, back], fov: 32, focus: 8.2, aperture: 0.07 },
  { at: lasts[1], eye: [3.6, 9, 9.6], look: [3.9, 8.9, back], fov: 32, focus: 10.8, aperture: 0.06 },
  { at: making[0] - 0.45, eye: [4.3, 8.9, 10.3], look: [4, 8.6, back], fov: 32, focus: 11.4, aperture: 0.06 },
  { at: making[1] - 0.1, eye: [5, 4, 13.8], look: [5.3, 2.9, back], fov: 32, focus: 14.2, aperture: 0.06 },
  { at: shipped[0] - 0.2, eye: [5.8, 4, 13.6], look: [5.8, 2.9, back], fov: 32, focus: 14, aperture: 0.06 },
  { at: shipped[1], eye: [16.4, 4.2, 14.4], look: [17.2, 2.9, back], fov: 32, focus: 14.8, aperture: 0.06 },
  { at: whole - 1, eye: [17.8, 4.4, 14.8], look: [18.1, 2.9, back], fov: 32, focus: 15.2, aperture: 0.06 },
  { at: whole + 0.1, eye: [12.4, 6.9, 35], look: [12.5, 6.3, back], fov: 32, focus: 32, aperture: 0.06 },
  { at: slides[0] - 0.1, eye: [11.8, 6.7, 34.4], look: [12.2, 6.3, back], fov: 32, focus: 31.4, aperture: 0.06 },
  { at: slides[1] + 0.1, eye: [-5.2, 6.5, 33.8], look: [-4.9, 6.3, back], fov: 32, focus: 30.8, aperture: 0.06 },
  { at: ends, eye: [-4.4, 6.3, 32.8], look: [-4.7, 6.25, back], fov: 32, focus: 29.4, aperture: 0.06 }
])

// The empty warehouse with most of its lights off, so what's in it stands out.
const emptied: Light = {
  ...ink,
  backdrop: new THREE.Color("#262a2d"),
  above: new THREE.Color("#0b0d0e"),
  halo: new THREE.Color("#b06a48"),
  haloPower: 0.16,
  haloAt: new THREE.Vector3(6, 2, -40),
  haloSize: 0.4,
  floor: new THREE.Color("#54575a"),
  gloss: 0.9,
  rim: new THREE.Color("#ffb488"),
  rimPower: 1.6,
  sun: new THREE.Color("#fff3e6"),
  sunPower: 2.6,
  sunFrom: new THREE.Vector3(-0.6, 1, 0.9),
  sunSize: 0.09,
  sky: new THREE.Color("#d3dade"),
  skyPower: 0.45,
  haze: [14, 62],
  vignette: 0.42
}

// A name and how many days it takes, printed on the front of its block.
const face = (name: string, days: number, color: string, scale = 1) => {
  const group = new THREE.Group()
  const small = words(name, { color, weight: 500, spacing: -0.02 })
  const large = words(`${days} days`, { color, weight: 700, spacing: -0.04 })
  const [one, two] = [0.78 * scale, 1.22 * scale]
  const plain = { roughness: 0.7, envMapIntensity: 0.1 }
  group.add(
    at(sheet(small.texture, one * small.ratio, one, plain), (one * small.ratio) / 2, 1.38, 0.008),
    at(sheet(large.texture, two * large.ratio, two, plain), (two * large.ratio) / 2, 0.56, 0)
  )
  return group
}

export const journey = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))
  // Its racks are bare: it's all sold.
  const room = warehouse(made, {
    runs: [{ x: 4, z: -21, bays: 17, levels: 7 }],
    lamps: { y: 17.5, rows: [-8, -17], wide: 76, power: 2 },
    full: () => 0
  })
  group.add(room.group)

  const dark = paint("#1d1a19", { roughness: 0.6 })
  // The shelf: today's stock, a row of bottles for each day it lasts.
  const shelf = new THREE.Group()
  const long = bestSeller.daysLeft * day
  shelf.add(
    at(mesh(slab(long, 0.95, 1.9, 0.08), dark), long / 2, -0.95, 0),
    at(mesh(slab(long + 0.02, 0.09, 1.94, 0.03, 1), made.orange), long / 2, -0.07, 0)
  )
  const lasting = words(`Stock lasts ${bestSeller.daysLeft} days`, { color: cream, weight: 600, spacing: -0.035 })
  shelf.add(at(sheet(lasting.texture, 0.8 * lasting.ratio, 0.8, { roughness: 0.7 }), long / 2, -0.5, 0.955))
  group.add(at(shelf, 0, shelfAt, front - 0.95))
  const shapes = bottleShapes(40)
  shapes.body.rotateY(Math.PI)
  const steel = paint("#dedbd6", {
    name: "brushed",
    roughness: 0.26,
    metalness: 1,
    envMapIntensity: 1,
    map: engraving()
  })
  const rows = 3
  const stock = [
    crowd(shapes.body, steel, bestSeller.daysLeft * rows),
    crowd(shapes.cap, made.orange, bestSeller.daysLeft * rows),
    crowd(shapes.loop, made.orange, bestSeller.daysLeft * rows)
  ]
  shelf.add(...stock)

  // The order: the days it takes to make, then the days it takes to ship.
  const order = new THREE.Group()
  group.add(order)
  const supplier = new THREE.Group()
  const forwarder = new THREE.Group()
  forwarder.position.x = makes * day
  order.add(supplier, forwarder)
  const [land, sea] = [makes * day - 0.1, ships * day - 0.1]
  supplier.add(
    at(mesh(slab(land, block, deep, 0.16), made.white), land / 2, 0, back),
    at(face("Supplier makes it", makes, "#1f1b18"), 0.42, 0.12, front + 0.004)
  )
  const { group: works, chimneys } = plant(made)
  supplier.add(at(works, 0.55, block, back - 0.55))
  // Its yard: trees along the front, lamps, and a truck waiting for the next load.
  const bark = paint("#6b4a33", { name: "timber", roughness: 0.9 })
  const green = paint("#3d6f3f", { name: "leaf", roughness: 0.55, side: THREE.DoubleSide })
  const crown = foliage({ radius: 0.3, tall: 0.42, leaves: 420, size: 0.13, seed: 5 })
  for (const [x, s] of [
    [0.5, 1],
    [1.5, 0.86],
    [2.55, 1.08],
    [3.6, 0.92],
    [4.65, 1.02]
  ] as const) {
    const tree = new THREE.Group()
    tree.add(
      at(mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.5, 14).translate(0, 0.25, 0), bark), 0, 0, 0),
      at(mesh(crown, green), 0, 0.72, 0)
    )
    tree.scale.setScalar(s)
    tree.rotation.y = x * 5
    supplier.add(at(tree, x, block, back + 1.75))
  }
  const truck = lorry(made, "#e34603", "#efe8dc")
  truck.scale.setScalar(0.62)
  supplier.add(at(truck, 8.3, block, back + 0.35))
  const puffs = 22
  const smoke = crowd(new THREE.IcosahedronGeometry(0.3, 3), paint("#fff0e4", { name: "smoke", roughness: 1 }), puffs)
  smoke.receiveShadow = false
  supplier.add(smoke)
  // What it makes comes out along a belt to the quay.
  const [beltFrom, beltTo] = [6.35, land - 0.1]
  const belt = beltTo - beltFrom
  supplier.add(at(mesh(slab(belt, 0.34, 0.72, 0.05, 2), dark), (beltFrom + beltTo) / 2, block, back + 1.25))
  const boxes = 9
  const box = slab(0.44, 0.34, 0.44, 0.02, 2)
  const run = crowd(box, made.card, boxes)
  supplier.add(run)

  // The ship on its stretch of sea.
  const water = paint("#1a6f7c", { name: "water", roughness: 0.14, envMapIntensity: 0.9 })
  const surface = new THREE.PlaneGeometry(sea - 0.16, deep - 0.16, 110, 34).rotateX(-Math.PI / 2)
  const waves = mesh(surface, water)
  waves.castShadow = false
  forwarder.add(
    at(mesh(slab(sea, block - 0.12, deep, 0.16), paint("#135562", { roughness: 0.4 })), sea / 2, 0, back),
    at(waves, sea / 2, block - 0.03, back),
    at(face("Forwarder ships it", ships, "#ffffff"), 0.42, 0.06, front + 0.004)
  )
  const { ship } = freighter(made)
  ship.scale.setScalar(0.33)
  forwarder.add(ship)

  // A notch for every one of the days.
  const notches = crowd(slab(0.05, 0.2, 0.02, 0.004, 1), paint("#ffffff", { roughness: 0.6 }), leadTime)
  notches.castShadow = false
  Array.from({ length: leadTime }, (_, i) => {
    notches.setMatrixAt(i, posed({ x: (i + 0.5) * day, y: block - 0.26, z: front + 0.006, s: 1 }))
    notches.setColorAt(i, new THREE.Color(i < makes ? "#c9b7a5" : "#7fc4cc"))
  })
  order.add(notches)

  // A post for each day that's named.
  const post = () => {
    const pole = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, shelfAt + 1.9, 0.045).translate(0, (shelfAt + 1.9) / 2, 0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffb04a").multiplyScalar(2) })
    )
    group.add(pole)
    return pole
  }
  const [now, then] = [post(), post()]

  const pose = (t: number) => {
    room.pose(t)
    for (let i = 0; i < bestSeller.daysLeft * rows; i++) {
      const nth = Math.floor(i / rows)
      const up = spring(t, mixed(lasts[0], lasts[1], nth / bestSeller.daysLeft) + (i % rows) * 0.03, 0.55, 18)
      setAll(stock, i, posed({ x: (nth + 0.5) * day, y: 0.02, z: (1 - (i % rows)) * 0.52, s: 1.18 * up, ry: 0.1 }))
    }
    sent(stock)

    order.position.x = -slid(t) * day
    const [built, sails] = [spring(t, making[0], 0.72, 10), spring(t, shipped[0], 0.72, 10)]
    notches.count = Math.round(
      makes * ramp(t, making[0] + 0.2, making[1]) + ships * ramp(t, shipped[0] + 0.2, shipped[1])
    )
    supplier.visible = built > 0
    forwarder.visible = sails > 0
    supplier.scale.set(easeOut(span(t, making[0], making[0] + 0.5)) + 1e-4, built + 1e-4, 1)
    forwarder.scale.set(easeOut(span(t, shipped[0], shipped[0] + 0.5)) + 1e-4, sails + 1e-4, 1)
    for (let i = 0; i < puffs; i++) {
      const [chimney, tall] = chimneys[i % 2 ? 1 : 0]
      const life = (t * 0.55 + i / puffs + chance(i, 71) * 0.03) % 1
      smoke.setMatrixAt(
        i,
        posed({
          x: 0.55 + chimney + life * 1.7 + Math.sin(i * 3 + t * 2) * 0.09,
          y: block + tall + easeOut(life) * 1.7,
          z: back - 1.05 + Math.cos(i * 5) * 0.1,
          s: mixed(0.35, 1.5, life) * (1 - easeIn(span(life, 0.62, 1)))
        })
      )
    }
    for (let i = 0; i < boxes; i++) {
      const along = (t * 0.42 + i / boxes) % 1
      const ends = Math.min(along, 1 - along)
      run.setMatrixAt(
        i,
        posed({ x: beltFrom + along * belt, y: block + 0.35, z: back + 1.25, s: Math.min(1, ends * 14) })
      )
    }
    sent([smoke, run])

    // It crosses while the voice counts the days, and it's in by the end.
    const crossed = ramp(t, shipped[0] - 0.2, shipped[1] + 1.2)
    ship.position.set(mixed(5.7, sea - 6.1, crossed), block + 0.02 + Math.sin(t * 2.2) * 0.03, back - 0.1)
    ship.rotation.set(Math.sin(t * 1.7) * 0.018, 0, Math.sin(t * 2.1 + 1) * 0.01)
    const { position } = surface.attributes
    if (position) {
      for (let i = 0; i < position.count; i++) {
        const [x, z] = [position.getX(i), position.getZ(i)]
        position.setY(
          i,
          0.045 * Math.sin(x * 2.1 + t * 4) +
            0.035 * Math.sin(z * 3.4 - t * 3 + x) +
            0.02 * Math.sin(x * 5.3 - t * 5 + z * 2)
        )
      }
      position.needsUpdate = true
      surface.computeVertexNormals()
    }

    const tall = easeOut(span(t, lasts[0] - 0.4, lasts[0]))
    now.scale.y = Math.max(1e-4, tall)
    now.position.set(0, 0, front + 0.1)
    then.visible = slid(t) > 1
    then.position.set(-slid(t) * day, 0, front + 0.1)
  }

  return {
    group,
    pose,
    shot: (t) => shaken(journeyShot(t), t - slides[1] + 0.06, 0.09, 0.4),
    light: (t) => ({
      ...emptied,
      haze: [mixed(14, 27, ramp(t, whole - 1, whole)), mixed(50, 74, ramp(t, whole - 1, whole))],
      exposure: mixed(0.35, 1, ramp(t, opens, opens + 0.5)) * mixed(1, 0.3, ramp(t, ends - 0.6, ends - 0.02))
    }),
    reach: (t) => {
      const wide = ramp(t, whole - 1, whole)
      const x = journeyShot(t).target.x
      return { center: new THREE.Vector3(x, 3.4, back), radius: mixed(9, 16, wide) }
    }
  }
}
