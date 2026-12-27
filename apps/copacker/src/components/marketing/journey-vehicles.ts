import * as THREE from "three"
import { clamp, lerp } from "./easing"
import { type Kit, palette } from "./journey-kit"
import { drawn } from "./scene-kit"

// What carries an order through the journey's world (./journey-world): the trucks, the cranes, the ship and the
// forwarder's containers.

type Point = readonly [number, number]

// A route over the ground, walked by distance so a vehicle keeps a steady pace. The heading looks a little ahead and
// behind, which rounds off the corners.
export function route(points: readonly Point[]) {
  const legs = points.slice(1).map((point, i) => {
    const from = points[i] ?? point
    return { from, to: point, length: Math.hypot(point[0] - from[0], point[1] - from[1]) }
  })
  const length = legs.reduce((total, leg) => total + leg.length, 0)
  const position = (distance: number) => {
    let left = clamp(distance, 0, length)
    for (const [i, leg] of legs.entries()) {
      if (left <= leg.length || i === legs.length - 1) {
        const k = leg.length ? left / leg.length : 0
        return { x: lerp(leg.from[0], leg.to[0], k), z: lerp(leg.from[1], leg.to[1], k) }
      }
      left -= leg.length
    }
    return { x: points[0]?.[0] ?? 0, z: points[0]?.[1] ?? 0 }
  }
  const at = (distance: number) => {
    const here = position(distance)
    const ahead = position(Math.min(length, distance + 0.6))
    const behind = position(Math.max(0, distance - 0.6))
    return { ...here, heading: Math.atan2(-(ahead.z - behind.z), ahead.x - behind.x) }
  }
  return { length, at }
}

// Lettering for both long sides of a trailer or container, centered at x along it.
function lettering(
  { at, decal }: Kit,
  group: THREE.Object3D,
  texture: THREE.Texture,
  { x = 0, y, depth, w, h }: { x?: number; y: number; depth: number; w: number; h: number }
) {
  group.add(at(decal(texture, w, h), x, y, depth / 2 + 0.012))
  const far = decal(texture, w, h)
  far.rotation.y = Math.PI
  group.add(at(far, x, y, -depth / 2 - 0.012))
}

export function buildTrucks(kit: Kit) {
  const { matte, put, at, block, solid, small, row, contact, font } = kit
  // A truck faces +x in its own frame: a cab up front and a chassis behind it, `length` long.
  const truck = (length: number, cab: THREE.Material = matte.white) => {
    const group = put(new THREE.Group())
    group.add(at(block(1.05, 1.15, 1.3, cab, 0.14), 1.2, 0.3, 0))
    group.add(at(block(0.06, 0.42, 1.08, matte.glass, 0.02), 1.74, 0.85, 0))
    group.add(at(block(length, 0.16, 1.05, matte.ink, 0.03), 0.62 - length / 2, 0.3, 0))
    contact(group, [1 - length * 0.48, 0.071, 0], length + 2.4, 2.15)
    for (const side of [-1, 1]) {
      small(group, 1.21, 1.05, 0.65 * side, 0.71, 0.41, 0.028, matte.glass)
      small(group, 1.54, 1.06, 0.752 * side, 0.08, 0.21, 0.16, matte.ink)
      small(group, 1.02, 0.73, 0.663 * side, 0.15, 0.035, 0.025, matte.cage)
      small(group, 1.736, 0.544, 0.498 * side, 0.036, 0.128, 0.212, matte.lamp)
      small(group, 1.1, 0.327, 0.647 * side, 0.67, 0.075, 0.086, matte.cage)
      small(group, 0.53, 0.534, 0.575 * side, 0.085, 0.74, 0.075, matte.steel)
    }
    row(group, [1.735, 0.48, 0], [0.04, 0.049, 0.636], matte.ink, 4, [0, 0.075, 0])
    small(group, 1.743, 0.315, 0, 0.05, 0.108, 1.14, matte.steel)
    small(group, 1.743, 1.312, 0, 0.085, 0.06, 1.16, matte.cage)
    for (const x of [1.2, 0.2 - length * 0.35, 1.07 - length]) {
      for (const z of [-0.58, 0.58]) {
        const tire = new THREE.CylinderGeometry(0.27, 0.27, 0.2, 16).rotateX(Math.PI / 2)
        const hub = new THREE.CylinderGeometry(0.132, 0.132, 0.224, 24).rotateX(Math.PI / 2)
        group.add(at(solid(tire, matte.ink), x, 0.27, z), at(solid(hub, matte.steel), x, 0.27, z))
      }
    }
    return group
  }

  // Amazon's truck, which picks up the cartons bound for its warehouse in China.
  const amazonMark = drawn(512, 160, (context) => {
    context.fillStyle = palette.navy
    context.font = `700 104px ${font}`
    context.textAlign = "center"
    context.fillText("amazon", 256, 92)
    context.strokeStyle = "#ff9900"
    context.lineWidth = 12
    context.lineCap = "round"
    context.beginPath()
    context.moveTo(110, 116)
    context.quadraticCurveTo(250, 170, 390, 110)
    context.stroke()
    context.beginPath()
    context.moveTo(360, 100)
    context.lineTo(394, 108)
    context.lineTo(382, 140)
    context.stroke()
  })
  const amazon = truck(4.9, matte.navy)
  amazon.add(at(block(4.3, 1.5, 1.3, matte.white, 0.08), -2.3, 0.46, 0))
  lettering(kit, amazon, amazonMark, { x: -2.3, y: 1.22, depth: 1.3, w: 3.2, h: 1 })

  // The forwarder's flatbeds: one to the port, and one from it.
  const pickup = truck(2.9)
  const delivery = truck(5.4)
  const beds: [THREE.Object3D, number, number][] = [
    [delivery, -1.96, 5.19],
    [pickup, -0.855, 2.8]
  ]
  for (const [bed, x, width] of beds) {
    small(bed, x, 0.51, 0, width, 0.095, 1.071, matte.metal)
    for (const z of [-0.53, 0.53]) {
      const start = x - width / 2 + 0.16
      row(bed, [start, 0.502, z], [0.119, 0.042, 0.023], matte.paintLine, Math.floor(width / 0.29), [0.29, 0, 0])
    }
  }

  // FedEx's box truck, which collects the seller's cartons from customs and takes them to its warehouse.
  const fedexMark = drawn(512, 160, (context) => {
    context.font = `800 124px ${font}`
    context.textBaseline = "middle"
    const fed = context.measureText("Fed").width
    const x = 256 - (fed + context.measureText("Ex").width) / 2
    context.fillStyle = "#4d148c"
    context.fillText("Fed", x, 84)
    context.fillStyle = "#ff6200"
    context.fillText("Ex", x + fed, 84)
  })
  const fedex = truck(3.2)
  fedex.add(at(block(3, 1.35, 1.3, matte.white, 0.08), -0.98, 0.46, 0))
  lettering(kit, fedex, fedexMark, { x: -0.98, y: 1.14, depth: 1.3, w: 2.3, h: 0.72 })
  return { amazon, pickup, delivery, fedex }
}

// The two ship-to-shore cranes: legs astride the road, and a boom out over the water along z = 3. Each comes back as a
// function that hangs its hoist over x, with its cable reaching down to `bottom`.
export function buildCranes(kit: Kit) {
  const { scene, matte, put, at, block, decal, small, row, beam, stripes } = kit
  const crane = (x: number, from: number, to: number) => {
    const group = put(new THREE.Group(), x, 0, 3)
    for (const dx of [-1.1, 1.1]) {
      for (const dz of [-1.5, 1.5]) {
        group.add(at(block(0.26, 6.2, 0.26, matte.orange, 0.04), dx, 0, dz))
        small(scene, x + dx, 0.23, 3 + dz * 1.0067, 0.55, 0.46, 0.56, matte.ink)
        small(scene, x + dx, 0.6, 3 + dz * 1.0067, 0.3, 0.14, 0.32, matte.brass)
      }
      group.add(at(block(0.3, 0.3, 3.3, matte.orange, 0.04), dx, 5.9, 0))
    }
    for (const dz of [-1.5, 1.5]) {
      group.add(at(block(2.5, 0.26, 0.3, matte.orange, 0.04), 0, 3.4, dz))
    }
    for (const dz of [-1.51, 1.51]) {
      for (let i = 0; i < 4; i++) {
        const brace = small(scene, x, 1.22 + i * 1.36, 3 + dz, 2.59, 0.074, 0.08, matte.orangeSoft)
        brace.rotation.z = i % 2 ? -0.56 : 0.56
      }
      scene.add(at(decal(stripes, 2.12, 0.25), x, 5.97, 3 + dz + 0.15))
    }
    small(scene, x - 0.4, 6.3, 3, 0.75, 0.57, 1.15, matte.railing)
    small(scene, x - 0.4, 6.4, 3.58, 0.62, 0.21, 0.035, matte.glass)

    const reach = Math.abs(to - from)
    group.add(at(block(reach, 0.34, 0.55, matte.orange, 0.05), (from + to) / 2 - x, 6.2, 0))
    group.add(at(block(1.5, 0.9, 1.3, matte.white, 0.1), (from < to ? from + 0.9 : from - 0.9) - x, 6.54, 0))
    const trolley = at(block(0.7, 0.26, 0.7, matte.ink, 0.05), 0, 5.94, 0)
    const cable = block(0.05, 1, 0.05, matte.ink, 0.01)
    group.add(trolley, cable)
    return (hoistX: number, bottom: number) => {
      trolley.position.x = hoistX - x
      cable.position.set(hoistX - x, bottom, 0)
      cable.scale.y = Math.max(0.01, 5.95 - bottom)
    }
  }
  // The lattice over each boom, and the mast its stays hang from.
  const rigging = (x: number, side: number, length: number) => {
    for (const z of [2.54, 3.46]) {
      small(scene, x, 7.7, z, 0.136, 3.38, 0.152, matte.orange)
      small(scene, x + side * length * 0.42, 6.81, z, length * 1.18, 0.067, 0.069, matte.orangeSoft)
      for (let i = -2; i < 11; i++) {
        beam(scene, [x + i * side, 6.33, z], [x + (i + 0.5) * side, 6.8, z], 0.052, matte.orange)
        beam(scene, [x + (i + 0.5) * side, 6.8, z], [x + (i + 1) * side, 6.33, z], 0.052, matte.orange)
      }
      for (const end of [-2.18, length * 0.51, length * 0.946]) {
        beam(scene, [x, 9.2, z], [x + end * side, 6.786, z], 0.037, matte.cage)
      }
    }
    small(scene, x, 9.363, 3, 0.22, 0.15, 1.29, matte.metal)
    small(scene, x, 9.54, 3, 0.09, 0.22, 0.09, matte.lamp)
    row(scene, [x + 0.3, 6.4, 3], [0.052, 0.035, 0.79], matte.zinc, 10, [0, 0.294, 0])
  }
  rigging(-1.8, 1, 11.2)
  rigging(36.1, -1, 9.5)
  return { out: crane(-1.8, -4.2, 9.4), home: crane(36.1, 41.4, 26.6) }
}

export type Bay = { x: number; tier: number; z: number }
// The deck's bays, two tiers of two. Every one is full except the two the forwarder's containers take.
const bays = [-2.2, 0.15, 2.5]
export const orderBay: Bay = { x: 0.15, tier: 1, z: 0.5 }
export const otherBay: Bay = { x: 2.5, tier: 1, z: -0.5 }

// The ship: a dark hull with an orange band, a white bridge aft and a deck of containers. It faces +x, with its
// waterline at y = 0 of its own frame. With it, the forwarder's two containers, which it carries.
export function buildShip(kit: Kit) {
  const { matte, put, at, block, solid, cylinder, rounded, small, row, word, paint, ribs, coats, font } = kit
  const ship = put(new THREE.Group())
  const outline = (scale: number) => {
    const shape = new THREE.Shape()
    shape.moveTo(-5.2 * scale, -1.45 * scale)
    shape.lineTo(2.6 * scale, -1.45 * scale)
    shape.bezierCurveTo(4 * scale, -1.45 * scale, 5 * scale, -0.8 * scale, 5.6 * scale, 0)
    shape.bezierCurveTo(5 * scale, 0.8 * scale, 4 * scale, 1.45 * scale, 2.6 * scale, 1.45 * scale)
    shape.lineTo(-5.2 * scale, 1.45 * scale)
    shape.closePath()
    return shape
  }
  const hull = (scale: number, depth: number, bevel: number) =>
    new THREE.ExtrudeGeometry(outline(scale), {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 18
    }).rotateX(-Math.PI / 2)
  ship.add(at(solid(hull(1, 1.5, 0.12), matte.ink), 0, -0.9, 0))
  ship.add(at(solid(hull(1.012, 0.2, 0), matte.orange), 0, 0.12, 0))
  ship.add(at(solid(hull(0.96, 0.04, 0), paint(palette.ink)), 0, 0.71, 0))
  // The bridge stands aft of the deck's bays, clear of them, and a deck above the containers.
  ship.add(at(block(1.4, 2.5, 2.4, matte.white, 0.1), -4.15, 0.72, 0))
  ship.add(at(block(1.44, 0.28, 2.44, matte.glass, 0.04), -4.15, 2.78, 0))
  ship.add(at(block(0.56, 0.9, 0.7, matte.orange, 0.08), -4.45, 3.22, 0))
  for (const side of [-1, 1]) {
    row(ship, [-4.72, 2.92, side * 1.225], [0.025, 0.29, 0.04], matte.white, 6, [0.23, 0, 0])
    row(ship, [-3.42, 0.89, side * 1.28], [0.027, 0.36, 0.027], matte.railing, 13, [0.635, 0, 0])
    small(ship, 0.39, 1.04, side * 1.28, 7.73, 0.028, 0.028, matte.railing)
    small(ship, 0.39, 0.91, side * 1.28, 7.73, 0.025, 0.025, matte.railing)
    row(ship, [-4.65, 2.2, side * 1.21], [0.132, 0.18, 0.03], matte.glass, 5, [0.25, 0, 0])
    small(ship, -4.42, 3.98, side * 0.36, 0.52, 0.11, 0.042, matte.ink)
    // The bridge's decks and rails.
    for (let deck = 0; deck < 4; deck++) {
      const y = 1.12 + 0.47 * deck
      small(ship, -4.166, y, 1.233 * side, 1.52, 0.05, 0.221, matte.shipSteel)
      row(ship, [-4.784, y + 0.226, 1.214 * side], [0.14, 0.115, 0.034], matte.obsidian, 5, [0.28, 0, 0])
      small(ship, -4.148, y + 0.17, 1.341 * side, 1.41, 0.03, 0.023, matte.shipSteel)
      row(ship, [-4.806, y + 0.081, 1.341 * side], [0.026, 0.164, 0.023], matte.shipSteel, 6, [0.263, 0, 0])
    }
    small(ship, -4.138, 3.218, 1.227 * side, 1.765, 0.092, 0.434, matte.metal)
    small(ship, -4.138, 2.75, 1.244 * side, 1.724, 0.087, 0.399, matte.shipSteel)
    for (const x of [-3.39, -1.032, 1.327, 3.678]) {
      small(ship, x, 1.66, side * 1.088, 0.046, 1.85, 0.051, matte.graphite)
      small(ship, x, 1.665, side * 1.052, 0.054, 1.865, 0.028, matte.signal)
    }
    row(ship, [-4.873, 0.487, 1.563 * side], [0.108, 0.104, 0.021], matte.metal, 14, [0.55, 0, 0])
    small(ship, -4.93, 0.53, 1.561 * side, 0.038, 0.24, 0.023, matte.ceramic)
    // The frames round the containers.
    for (const x of bays) {
      for (const tier of [0, 1]) {
        const y = 0.76 + tier * 0.98
        for (const dx of [-1.082, 1.082]) {
          small(ship, x + dx, y + 0.468, side * 0.994, 0.043, 0.92, 0.029, matte.metal)
        }
        for (const dy of [0.043, 0.919]) {
          small(ship, x, y + dy, side * 0.989, 2.26, 0.05, 0.028, matte.graphite)
        }
      }
    }
  }
  // The mast, funnels and foredeck.
  small(ship, -3.75, 3.75, 0, 0.065, 1.11, 0.065, matte.ink)
  small(ship, -3.75, 4.13, 0, 0.052, 0.047, 1.08, matte.steel)
  small(ship, -3.75, 4.32, 0, 0.093, 0.123, 0.093, matte.lamp)
  for (const x of [3.95, 4.22]) {
    small(ship, x, 0.85, 0, 0.17, 0.22, 0.54, matte.cage)
  }
  ship.add(at(word("B A Y L I N E", { width: 1.54 }), 1.335, 0.503, 1.59))
  for (const x of [-4.57, -4.32]) {
    ship.add(at(cylinder(0.086, 0.37, matte.obsidian), x, 4.032, 0))
  }
  for (const x of [-4, -3.85, -3.68]) {
    small(ship, x, 3.83, -0.43, 0.03, 1.17, 0.03, matte.zinc)
  }
  for (const x of [4, 4.65]) {
    ship.add(at(cylinder(0.148, 0.13, matte.zinc), x, 0.76, 0), at(cylinder(0.069, 0.045, matte.obsidian), x, 0.89, 0))
  }
  small(ship, 4.97, 1.334, 0, 0.041, 1.25, 0.041, matte.metal)
  small(ship, 4.97, 1.965, 0, 0.06, 0.076, 0.06, matte.lamp)
  row(ship, [-4.62, 3.434, 0.44], [0.054, 0.39, 0.04], matte.metal, 6, [0.183, 0, 0])

  const deckAt = ({ x, tier, z }: Bay) => new THREE.Vector3(x, 0.76 + tier * 0.98, z)
  const geometry = rounded(2.3, 0.96, 0.96, 0.05)
  const container = (color: string) =>
    solid(geometry, paint(color, { map: ribs, bumpMap: ribs, bumpScale: 0.035, metalness: 0.35, roughness: 0.48 }))
  const same = (a: Bay, b: Bay) => a.x === b.x && a.tier === b.tier && a.z === b.z
  const loads = bays
    .flatMap((x) => [0, 1].flatMap((tier) => [-0.5, 0.5].map((z) => ({ x, tier, z }))))
    .filter((bay) => !same(bay, orderBay) && !same(bay, otherBay))
  const tones = ["#ffffff", "#17181a", "#cf9a5f", "#dfe3e6", "#ffffff", "#3a3d42"]
  for (const [i, bay] of loads.entries()) {
    const { y } = deckAt(bay)
    ship.add(at(container(tones[i % tones.length] ?? palette.cream), bay.x, y, bay.z))
  }
  // A third tier, over the bays that stay full.
  const topped: [number, number, number][] = [
    [-2.2, -0.5, 6],
    [-2.2, 0.5, 1],
    [2.5, 0.5, 4]
  ]
  for (const [x, z, coat] of topped) {
    small(ship, x, 3.077, z, 2.28, 0.746, 0.946, coats[coat]).castShadow = true
    small(ship, x - 0.73, 3.24, z + 0.48, 0.51, 0.083, 0.023, matte.paintLine)
    small(ship, x + 0.884, 3.27, z + 0.48, 0.212, 0.135, 0.023, matte.signal)
  }

  // The forwarder's two containers, lettered on both sides.
  const mark = drawn(512, 128, (context) => {
    context.fillStyle = "#ffffff"
    context.font = `800 60px ${font}`
    context.textAlign = "center"
    context.fillText("BAYLINE", 256, 66)
    context.font = `600 30px ${font}`
    context.fillText("FREIGHT", 256, 106)
  })
  const branded = (color: string) => {
    const group = put(new THREE.Group())
    group.add(container(color))
    lettering(kit, group, mark, { y: 0.5, depth: 0.96, w: 1.9, h: 0.48 })
    return group
  }

  // The wake behind the ship while it sails: a white trail that widens and fades behind the stern.
  const trail = drawn(256, 128, (context) => {
    const along = context.createLinearGradient(256, 0, 0, 0)
    along.addColorStop(0, "rgba(255,255,255,0.9)")
    along.addColorStop(1, "rgba(255,255,255,0)")
    context.fillStyle = along
    context.beginPath()
    context.moveTo(256, 44)
    context.lineTo(0, 0)
    context.lineTo(0, 128)
    context.lineTo(256, 84)
    context.closePath()
    context.fill()
  })
  const foam = new THREE.MeshBasicMaterial({ map: trail, transparent: true, opacity: 0, depthWrite: false })
  const wake = put(new THREE.Mesh(new THREE.PlaneGeometry(7, 3.2).rotateX(-Math.PI / 2), foam))

  return {
    ship,
    // The one the order travels in, and the one beside it.
    ordered: branded(palette.orange),
    other: branded(palette.ink),
    // Where a bay is on the board.
    aboard: (bay: Bay) => deckAt(bay).applyMatrix4(ship.matrixWorld),
    // Puts the ship at x, rocking on the water, with its wake as strong as `speed`, 0 to 1.
    sail(x: number, speed: number, time: number) {
      ship.position.set(x, -0.3 + Math.sin(time * 1.3) * 0.05, 3)
      ship.rotation.set(Math.sin(time * 1.1) * 0.012, 0, Math.sin(time * 0.9) * 0.02 + speed * 0.01)
      ship.updateMatrixWorld()
      wake.position.set(x - 8.6, -0.2, 3)
      wake.scale.set(0.5 + speed * 0.8, 1, 0.6 + speed * 0.5)
      foam.opacity = 0.16 * speed
    }
  }
}
