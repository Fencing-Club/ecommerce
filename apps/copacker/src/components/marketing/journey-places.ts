import * as THREE from "three"
import { type Kit, palette, type Point3 } from "./journey-kit"
import { drawn } from "./scene-kit"

// The places an order passes through in the journey's world (./journey-world): the factory and its packing line, the
// warehouses, and customs.

// Lights up as stock comes in.
const doorway = ({ paint }: Kit, color: string = palette.glass, roughness = 0.4) =>
  paint(color, { roughness, emissive: palette.lamplight, emissiveIntensity: 0 })

// Lotus Manufacturing: a sawtooth-roofed factory with an orange door at the head of its packing line, and a chimney.
export function buildFactory(kit: Kit) {
  const { matte, put, at, block, solid, cylinder, small, row, contact, word, paint } = kit
  const factory = put(new THREE.Group(), -19.5, 0, -5.4)
  factory.add(block(8, 2.8, 4.6, matte.wall, 0.14))
  for (let i = 0; i < 3; i++) {
    const width = 8 / 3
    const tooth = new THREE.Shape()
    tooth.moveTo(-width / 2, 0)
    tooth.lineTo(width / 2, 0)
    tooth.lineTo(-width / 2, 1.1)
    tooth.closePath()
    const geometry = new THREE.ExtrudeGeometry(tooth, { depth: 4.4, bevelEnabled: false })
    geometry.translate(0, 0, -2.2)
    factory.add(at(solid(geometry, matte.roof), -4 + (i + 0.5) * width, 2.8, 0))
  }
  // The roof's ribs and skylights.
  for (let i = 0; i < 3; i++) {
    const x = -4 + (i * 8) / 3
    for (let j = 0; j < 11; j++) {
      const down = (j + 0.05) / 11
      small(factory, x + down * 2.665, 3.927 - down * 1.1, 0, 0.028, 0.035, 4.406, matte.metal)
    }
    for (const z of [-1.56, 0, 1.56]) {
      small(factory, x + 1.25, 3.43, z, 1.91, 0.066, 1.21, matte.glass).rotation.z = -0.3912
      for (const dx of [-0.48, 0, 0.48]) {
        small(factory, x + 1.25 + dx, 3.475 - dx * 0.4125, z, 0.034, 0.039, 1.22, matte.zinc)
      }
    }
  }

  // The chimney, with its bands and ladder.
  factory.add(at(cylinder(0.32, 2.4, matte.orange), 3.05, 2.8, -1.3))
  factory.add(at(cylinder(0.36, 0.22, matte.ink), 3.05, 5.2, -1.3))
  row(factory, [3.375, 3, -1.3], [0.1, 0.023, 0.25], matte.steel, 10, [0, 0.2, 0])
  for (const y of [3.24, 3.52, 4.52, 4.9]) {
    factory.add(at(cylinder(0.327, 0.052, matte.zinc, 28), 3.05, y, -1.3))
  }
  factory.add(at(cylinder(0.241, 0.021, matte.obsidian, 28), 3.05, 5.42, -1.3))

  // The front: its siding, windows, canopy and name.
  contact(factory, [0, 0.018, 0], 13, 7.6)
  row(factory, [-3.9, 2.57, 2.31], [0.016, 0.36, 0.018], matte.steel, 32, [0.25, 0, 0])
  for (const x of [-3.91, -2.29, -0.27, 1.78, 3.91]) {
    small(factory, x, 1.39, 2.31, 0.06, 2.78, 0.06, matte.steel)
  }
  for (const x of [-2.15, 1.65, 3.68]) {
    small(factory, x, 2.55, 2.375, 0.22, 0.065, 0.17, matte.lamp)
  }
  const windows = paint(palette.glass, { roughness: 0.35, emissive: "#ff9a45", emissiveIntensity: 0 })
  for (const x of [-0.8, 0.8, 2.4]) {
    factory.add(at(block(0.85, 0.7, 0.08, windows, 0.02), x, 1.5, 2.3))
    small(factory, x, 1.85, 2.355, 1.46, 0.755, 0.07, matte.obsidian)
    small(factory, x, 1.87, 2.396, 1.37, 0.592, 0.025, matte.glass)
    small(factory, x, 1.683, 2.417, 1.334, 0.12, 0.023, matte.lamp)
    row(factory, [x - 0.535, 1.86, 2.434], [0.031, 0.68, 0.029], matte.metal, 5, [0.266, 0, 0])
  }
  small(factory, 0.56, 2.34, 2.39, 5.62, 0.072, 0.37, matte.graphite)
  small(factory, 0.56, 2.304, 2.534, 5.23, 0.036, 0.04, matte.lamp)
  small(factory, 0, 2.778, 2.344, 8.1, 0.098, 0.084, matte.signal)
  const name = word("LOTUS    /    FACTORY", { color: "#ffffff", ground: palette.ink, width: 2.38 })
  factory.add(at(name, 0.48, 2.558, 2.434))

  // The door rolls up, showing the dark inside, to take the purchase order in and to let the units out.
  factory.add(at(block(1.48, 1.26, 0.035, matte.obsidian, 0.01), -3.1, 0.674, 2.335))
  const door = at(block(1.45, 1.238, 0.058, matte.orange, 0.012), -3.1, 0.689, 2.393)
  row(door, [0, 0.062, 0.033], [1.425, 0.012, 0.009], matte.metal, 12, [0, 0.101, 0])
  factory.add(door)

  return {
    light(share: number) {
      windows.emissiveIntensity = 1.1 * share
    },
    open(share: number) {
      door.scale.y = 1 - 0.88 * share
      door.position.y = 0.689 + 1.238 * 0.88 * share
    }
  }
}

// The packing line along the factory's front: a belt from the door, the labeler over it, the frame where each box is
// sized to what it holds, and the carton labeler at the end.
export const line = { from: -23.1, to: -14.5, z: -2.3, top: 0.62 }
export const stations = { stickers: -20.8, fit: -18.4, labels: -16.3, end: -14.95 }

export function buildLine(kit: Kit) {
  const { scene, matte, put, at, block, cylinder, small, row, beam, contact, word, decal, stripes, paint } = kit
  const length = line.to - line.from
  const middle = (line.from + line.to) / 2
  const belt = drawn(256, 32, (context) => {
    context.fillStyle = palette.belt
    context.fillRect(0, 0, 256, 32)
    context.fillStyle = "rgba(255,255,255,0.12)"
    for (let x = 0; x < 256; x += 16) {
      context.fillRect(x, 0, 3, 32)
    }
  })
  belt.wrapS = THREE.RepeatWrapping
  belt.repeat.set(10, 1)
  put(block(length + 0.3, 0.5, 1.05, matte.ink, 0.06), middle, 0.08, line.z)
  put(
    new THREE.Mesh(
      new THREE.PlaneGeometry(length, 0.9).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: belt, roughness: 0.7 })
    ),
    middle,
    line.top - 0.035,
    line.z
  ).receiveShadow = true
  for (const x of [line.from + 0.4, middle, line.to - 0.4]) {
    for (const dz of [-0.4, 0.4]) {
      put(block(0.12, 0.1, 0.12, matte.ink, 0.02), x, 0, line.z + dz)
    }
  }
  for (const side of [-1, 1]) {
    small(scene, -18.77, 0.65, line.z + side * 0.53, 8.83, 0.075, 0.055, matte.steel)
    row(scene, [-22.97, 0.535, line.z + side * 0.538], [0.035, 0.035, 0.025], matte.brass, 31, [0.28, 0, 0])
  }
  scene.add(at(decal(stripes, 2.5, 0.124), -18.25, 0.32, -1.735))
  for (const x of [-22.88, -21.58, -19.6, -17.38, -15.43, -14.76]) {
    small(scene, x, 0.33, -1.74, 0.11, 0.644, 0.09, matte.metal)
    small(scene, x, 0.115, -1.739, 0.115, 0.178, 0.094, matte.signal)
  }

  // A gantry over the belt: two posts and a head, with a lamp that lights while it works and a reader that dips to it.
  const gantry = (x: number, sign: string, head: THREE.Material) => {
    const group = put(new THREE.Group(), x, 0, line.z)
    for (const dz of [-0.62, 0.62]) {
      group.add(at(block(0.12, 1.55, 0.12, matte.ink, 0.03), 0, 0, dz))
    }
    group.add(at(block(0.5, 0.16, 1.36, matte.white, 0.04), 0, 1.5, 0))
    group.add(at(block(0.56, 0.38, 0.62, head, 0.08), 0, 1.12, 0))
    const lamp = paint(palette.orange, { emissive: palette.orange, emissiveIntensity: 0, roughness: 0.4 })
    group.add(at(block(0.2, 0.06, 0.2, lamp, 0.02), 0, 1.1, 0.26))
    row(group, [-0.22, 1.69, 0], [0.032, 0.074, 1.22], matte.zinc, 6, [0.088, 0, 0])
    small(group, 0, 1.74, -0.32, 0.28, 0.236, 0.47, matte.obsidian)
    small(group, 0, 1.68, 0.67, 0.59, 0.24, 0.11, matte.graphite)
    group.add(at(word(sign, { width: 0.57 }), 0, 1.688, 0.734))
    small(group, 0.17, 1.87, -0.32, 0.049, 0.18, 0.05, matte.signal)
    small(group, 0.17, 1.981, -0.32, 0.051, 0.05, 0.051, matte.lamp)
    small(group, 0, 0.97, 0.67, 0.21, 0.34, 0.09, matte.metal)
    small(group, 0, 0.97, 0.721, 0.17, 0.266, 0.019, matte.glass)
    row(group, [-0.025, 1.01, 0.737], [0.085, 0.013, 0.012], matte.lamp, 3, [0, -0.037, 0])
    const reader = new THREE.Group()
    small(reader, 0, 1.15, 0, 0.51, 0.05, 0.68, matte.obsidian)
    small(reader, 0, 1.113, 0.274, 0.41, 0.02, 0.06, matte.lamp)
    group.add(reader)
    return {
      light(share: number) {
        lamp.emissiveIntensity = 2 * share
      },
      dip(share: number) {
        reader.position.y = -0.116 * share
      }
    }
  }
  const gantries = {
    stickers: gantry(stations.stickers, "01   UNIT", matte.white),
    fit: gantry(stations.fit, "02  PACK", matte.orangeSoft),
    labels: gantry(stations.labels, "03   FBA", matte.white)
  }

  // The arm that lifts cartons off the end of the line, and the cart waiting to move the pallets.
  const base = put(new THREE.Group(), -14.11, 0, -1.22)
  base.add(cylinder(0.315, 0.21, matte.metal, 32))
  base.add(at(cylinder(0.234, 0.23, matte.orange, 32), 0, 0.21, 0))
  const swivel = at(new THREE.Group(), 0, 0.45, 0)
  const elbow = at(new THREE.Group(), -0.23, 1.03, 0)
  base.add(swivel)
  swivel.add(elbow)
  beam(swivel, [0, 0, 0], [-0.23, 1.03, 0], 0.224, matte.orange)
  beam(swivel, [0.135, 0.04, 0.14], [-0.1, 1, 0.14], 0.053, matte.metal)
  beam(elbow, [0, 0, 0], [-0.93, -0.05, 0], 0.176, matte.orange)
  beam(elbow, [0, 0.15, 0], [-0.83, 0.1, 0], 0.05, matte.zinc)
  const joints: [THREE.Object3D, number, number][] = [
    [swivel, 0, 0],
    [elbow, 0, 0],
    [elbow, -0.93, -0.05]
  ]
  for (const [parent, x, y] of joints) {
    const pin = cylinder(0.15, 0.29, matte.graphite, 24)
    pin.rotation.x = Math.PI / 2
    const cap = cylinder(0.087, 0.302, matte.zinc, 24)
    cap.rotation.x = Math.PI / 2
    parent.add(at(pin, x, y, -0.145), at(cap, x, y, -0.151))
  }
  small(elbow, -0.93, -0.206, 0, 0.1, 0.215, 0.11, matte.metal)
  small(elbow, -0.93, -0.344, 0, 0.31, 0.07, 0.21, matte.obsidian)

  const cart = put(new THREE.Group())
  contact(cart, [0, 0.02, 0], 2.22, 1.19)
  small(cart, 0, 0.247, 0, 1.158, 0.27, 0.702, matte.signal)
  small(cart, -0.365, 0.425, 0, 0.477, 0.326, 0.74, matte.orange)
  small(cart, -0.4, 0.625, 0, 0.336, 0.07, 0.56, matte.obsidian)
  for (const side of [-1, 1]) {
    for (const x of [-0.37, 0.366]) {
      const tire = cylinder(0.174, 0.121, matte.obsidian)
      tire.rotation.x = Math.PI / 2
      const hub = cylinder(0.099, 0.134, matte.zinc)
      hub.rotation.x = Math.PI / 2
      cart.add(at(tire, x, 0.18, side * 0.33 - 0.06), at(hub, x, 0.18, side * 0.33 - 0.067))
    }
    for (const x of [-0.24, 0.354]) {
      small(cart, x, 0.77, 0.305 * side, 0.049, 0.952, 0.049, matte.obsidian)
    }
    small(cart, 0.55, 0.84, 0.287 * side, 0.08, 1.57, 0.07, matte.graphite)
    small(cart, 1, 0.095, 0.242 * side, 0.85, 0.05, 0.096, matte.metal)
  }
  small(cart, 0.06, 1.263, 0, 0.723, 0.07, 0.744, matte.signal)
  small(cart, -0.16, 0.65, 0, 0.126, 0.36, 0.414, matte.obsidian)
  small(cart, 0.107, 1.37, 0.219, 0.065, 0.125, 0.065, matte.lamp)

  return {
    gantries,
    run(time: number) {
      belt.offset.x = -time * 0.35
    },
    // Swings the arm: 0 at rest, 1 over the pallets.
    swing(share: number, reach: number) {
      swivel.rotation.y = -0.82 + 1.45 * share
      elbow.rotation.z = 0.19 - 0.45 * reach
    },
    driveCart(back: number, across: number, turned: number) {
      cart.position.set(-11.51 - 1.66 * back, 0, -1.3 + 1.92 * across)
      cart.rotation.y = 2.95 + 1.26 * turned
    }
  }
}

// Amazon's warehouse for the split shipment, its fulfillment center, and the seller's own. Each lights up as stock
// arrives.
export const yourDoor = { x: 59.1, z: 0.8 }

export function buildWarehouses(kit: Kit) {
  const { matte, put, at, block, solid, small, row, word, decal, rooftop, font } = kit
  const loadingBay = (parent: THREE.Object3D, x: number, z: number, number: number) => {
    for (const dx of [-0.587, 0.587]) {
      small(parent, x + dx, 0.775, z, 0.087, 1.55, 0.14, matte.metal)
      small(parent, x + dx, 0.31, z + 0.17, 0.09, 0.62, 0.09, matte.signal)
      small(parent, x + dx, 0.48, z + 0.17, 0.095, 0.12, 0.095, matte.obsidian)
    }
    row(parent, [x, 0.28, z], [0.99, 0.024, 0.05], matte.metal, 7, [0, 0.16, 0])
    small(parent, x, 1.53, z, 1.26, 0.09, 0.16, matte.obsidian)
    small(parent, x, 1.52, z + 0.092, 0.66, 0.024, 0.03, matte.lamp)
    parent.add(at(word(`BAY  /  0${number}`, { width: 0.96 }), x, 1.869, z))
  }
  const warehouse = (x: number, z: number, width: number, name: THREE.Object3D) => {
    const group = put(new THREE.Group(), x, 0, z)
    group.add(block(width, 3, 4.4, matte.wall, 0.12))
    group.add(at(block(width + 0.24, 0.24, 4.64, matte.roofLight, 0.06), 0, 3, 0))
    group.add(at(block(width - 0.6, 0.34, 0.08, matte.orange, 0.02), 0, 2.35, 2.2))
    const door = doorway(kit)
    for (const [i, offset] of [-1.4, 0, 1.4].entries()) {
      group.add(at(block(1.05, 1.45, 0.08, door, 0.02), offset, 0, 2.2))
      loadingBay(group, offset, 2.26, i + 1)
    }
    rooftop(group, width + 0.24, 3.24, 4.64)
    group.add(at(name, 0, 2.524, 2.287))
    return door
  }
  const color = "#fffef6"
  const china = warehouse(-8, -6.2, 6.4, word("Amazon / Global Logistics", { color, ground: palette.ink, width: 5.6 }))
  const fba = warehouse(50.5, -1.2, 6, word("AMAZON     /     FBA", { color, ground: palette.orange, width: 2.36 }))

  // The seller's own: smaller, with a pitched roof, a roll-up door and its name over it.
  const own = put(new THREE.Group(), 60, 0, -1.2)
  own.add(block(5.6, 2.3, 4, matte.cream, 0.12))
  const gable = new THREE.Shape()
  gable.moveTo(-3, 0)
  gable.lineTo(3, 0)
  gable.lineTo(0, 1)
  gable.closePath()
  const roof = new THREE.ExtrudeGeometry(gable, { depth: 4.3, bevelEnabled: false })
  roof.translate(0, 0, -2.15)
  own.add(at(solid(roof, matte.roof), 0, 2.3, 0))
  const yours = doorway(kit, "#80868c", 0.6)
  own.add(at(block(2, 1.55, 0.08, yours, 0.02), -0.9, 0, 2))
  const sign = drawn(512, 96, (context) => {
    context.fillStyle = palette.ink
    context.beginPath()
    context.roundRect(0, 0, 512, 96, 18)
    context.fill()
    context.fillStyle = "#ffffff"
    context.font = `700 44px ${font}`
    context.textAlign = "center"
    context.fillText("HARBOR GOODS", 256, 64)
  })
  own.add(at(decal(sign, 2.4, 0.45), 1.3, 1.75, 2.02))

  const lights = { china, fba, yours }
  return {
    light(place: keyof typeof lights, share: number) {
      lights[place].emissiveIntensity = 1.3 * share
    }
  }
}

// The port's customs house: a door the seller's container goes in by, and a dock where FedEx backs up to collect its
// cartons. Across the road, a booth whose barrier lifts and whose lamp turns green when customs releases the order.
export const customsFront = -2.2

export function buildCustoms(kit: Kit, name: string) {
  const { scene, matte, put, at, block, decal, rooftop, contact, word, paint, font } = kit
  const customs = put(new THREE.Group(), 41.8, 0, -4)
  customs.add(block(7, 2.7, 3.6, matte.cream, 0.12))
  customs.add(at(block(7.24, 0.24, 3.84, matte.roofLight, 0.06), 0, 2.7, 0))
  customs.add(at(block(6.4, 0.46, 0.08, matte.navy, 0.02), 0, 2.12, 1.8))
  const door = doorway(kit)
  customs.add(at(block(2.6, 1.6, 0.08, door, 0.02), -1.3, 0, 1.8))
  customs.add(at(block(1.7, 1.98, 0.08, matte.glass, 0.02), 1.6, 0, 1.8))
  const sign = drawn(512, 64, (context) => {
    context.fillStyle = "#ffffff"
    context.textAlign = "center"
    context.letterSpacing = "6px"
    // The sign is in the reader's language, and a long word shrinks to fit it.
    const text = name.toLocaleUpperCase()
    context.font = `700 40px ${font}`
    context.font = `700 ${Math.min(40, (40 * 470) / Math.max(1, context.measureText(text).width))}px ${font}`
    context.fillText(text, 256, 46)
  })
  customs.add(at(decal(sign, 3.2, 0.4), 0, 2.35, 1.85))
  rooftop(customs, 7.24, 2.94, 3.84)
  contact(scene, [41.8, 0.055, -3], 11, 7)

  const booth = put(new THREE.Group(), 46.6, 0, 4.95)
  booth.add(block(0.9, 1.15, 0.9, matte.white, 0.08))
  booth.add(at(block(1.1, 0.12, 1.1, matte.navy, 0.04), 0, 1.15, 0))
  booth.add(at(block(0.6, 0.4, 0.04, matte.glass, 0.01), 0, 0.55, 0.45))
  const stop = new THREE.Color("#ef4444")
  const go = new THREE.Color("#22c55e")
  const signal = paint("#ef4444", { emissive: "#ef4444", emissiveIntensity: 0.9, roughness: 0.4 })
  booth.add(at(block(0.24, 0.2, 0.24, signal, 0.06), 0, 1.27, 0))
  // The barrier's arm, striped and hinged at the booth, reaching across the road.
  const arm = put(new THREE.Group(), 46.6, 0.8, 4.45)
  for (let i = 0; i < 5; i++) {
    arm.add(at(block(0.1, 0.1, 0.5, i % 2 ? matte.white : matte.orange, 0.03), 0, -0.05, -0.25 - i * 0.5))
  }

  // What's painted on the ground in the yards.
  const markings: [string, number, Point3][] = [
    ["INSPECTION", 3.531, [41.55, 0.056, -0.655]],
    ["LOADING", 3.06, [-18.78, 0.017, 5.32]],
    ["RECEIVING", 2.856, [50.85, 0.017, 5.32]]
  ]
  for (const [text, width, [x, y, z]] of markings) {
    const marking = word(text, { color: "#8d949a", width })
    marking.rotation.x = -Math.PI / 2
    scene.add(at(marking, x, y, z))
  }

  return {
    light(share: number) {
      door.emissiveIntensity = 1.3 * share
    },
    // Lets the order go: the lamp turns green and the barrier lifts.
    release(share: number) {
      signal.color.lerpColors(stop, go, share)
      signal.emissive.copy(signal.color)
      arm.rotation.x = 1.35 * share
    }
  }
}
