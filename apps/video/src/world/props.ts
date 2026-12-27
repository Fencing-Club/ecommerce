import * as THREE from "three"
import { chance } from "../motion"
import { at, crowd, joined, type Materials, mesh, paint, posed, sent, slab } from "./kit"

// What warehouses, docks and ports are full of: pallets with their stacks, a forklift, and containers of ribbed steel.

const block = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  slab(w, h, d, Math.min(w, h, d) * 0.08, 1).translate(x, y, z)

// ------------------------------------------------------------------------------------------------------- Pallets

export const pallet = { w: 4.3, h: 0.52, d: 3.6 }

// A block pallet: seven boards on top, three across, nine blocks and three boards under them.
export const palletShape = () => {
  const { w, h, d } = pallet
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 7; i++) {
    parts.push(block(w, 0.08, i % 3 === 0 ? 0.5 : 0.34, 0, h - 0.08, ((i - 3) / 3) * (d / 2 - 0.25)))
  }
  for (const x of [-1, 0, 1]) {
    parts.push(block(0.5, 0.08, d, x * (w / 2 - 0.25), h - 0.162, 0))
    for (const z of [-1, 0, 1]) {
      parts.push(block(0.5, h - 0.25, 0.44, x * (w / 2 - 0.25), 0.084, z * (d / 2 - 0.22)))
    }
  }
  for (const z of [-1, 0, 1]) {
    parts.push(block(w, 0.08, 0.44, 0, 0, z * (d / 2 - 0.22)))
  }
  return joined(parts)
}

export type Load = { x: number; z: number; ry?: number; layers?: number; y?: number }
// Pallets loaded with cartons, taped and labeled, a few of them stacked a little out of line.
export const loads = (made: Materials, spots: readonly Load[]) => {
  const group = new THREE.Group()
  const box = { w: 2.1, h: 1.3, d: 1.74 }
  const each = 4
  const total = spots.reduce((sum, { layers = 3 }) => sum + layers * each, 0)
  const wood = crowd(palletShape(), paint("#b98b5c", { name: "timber", roughness: 0.9 }), spots.length)
  const boxes = crowd(slab(box.w, box.h, box.d, 0.022, 2), made.card, total)
  const tapes = crowd(slab(box.w + 0.004, 0.006, 0.22, 0.002, 1).translate(0, box.h - 0.003, 0), made.tape, total)
  const ends = crowd(
    joined([1, -1].map((side) => slab(0.006, 0.3, 0.22, 0.002, 1).translate((side * box.w) / 2, box.h - 0.3, 0))),
    made.tape,
    total
  )
  const label = new THREE.PlaneGeometry(0.6, 0.42)
  const labels = crowd(
    joined([
      label.clone().translate(0.55, 0.62, box.d / 2 + 0.004),
      label
        .clone()
        .rotateY(1.571)
        .translate(box.w / 2 + 0.004, 0.55, -0.3),
      label
        .clone()
        .rotateY(-1.571)
        .translate(-box.w / 2 - 0.004, 0.55, -0.3)
    ]),
    made.white,
    total
  )
  labels.castShadow = false
  let n = 0
  spots.forEach(({ x, z, ry = 0, layers = 3, y = 0 }, i) => {
    const place = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)
    wood.setMatrixAt(i, place)
    for (let k = 0; k < layers * each; k++) {
      const id = i * 97 + k
      const spot = posed({
        x: ((k % 2) - 0.5) * (box.w + 0.03) + (chance(id, 91) - 0.5) * 0.05,
        y: pallet.h + Math.floor(k / each) * (box.h + 0.004),
        z: ((Math.floor(k / 2) % 2) - 0.5) * (box.d + 0.03) + (chance(id, 92) - 0.5) * 0.05,
        ry: (chance(id, 93) - 0.5) * 0.035
      })
      const pose = place.clone().multiply(spot)
      for (const part of [boxes, tapes, ends, labels]) {
        part.setMatrixAt(n, pose)
      }
      n++
    }
  })
  sent([wood, boxes, tapes, ends, labels])
  group.add(wood, boxes, tapes, ends, labels)
  return group
}

// ------------------------------------------------------------------------------------------------------ A forklift

export const forklift = (made: Materials) => {
  const group = new THREE.Group()
  const yellow = paint("#f0a21c", { name: "painted", roughness: 0.42 })
  const tire = paint("#1c1b1a", { name: "rubber", roughness: 0.9 })
  const seat = paint("#26282b", { name: "canvas", roughness: 0.8 })
  // The body: a counterweight behind, a step, and a cowl in front of the driver. It faces +z.
  const side = new THREE.Shape()
  side.moveTo(-3.3, 1)
  side.lineTo(-3.3, 2.7)
  side.quadraticCurveTo(-3.25, 3.5, -2.3, 3.5)
  side.lineTo(-0.9, 3.4)
  side.lineTo(-0.5, 1.5)
  side.lineTo(1.3, 1.5)
  side.lineTo(1.6, 3.1)
  side.lineTo(2.35, 3)
  side.lineTo(2.6, 0.8)
  side.lineTo(-2.9, 0.8)
  side.closePath()
  const body = new THREE.ExtrudeGeometry(side, {
    depth: 2.9,
    bevelEnabled: true,
    bevelSize: 0.12,
    bevelThickness: 0.12,
    bevelSegments: 4
  })
  body.translate(0, 0, -1.45).rotateY(-Math.PI / 2)
  group.add(mesh(body, yellow))
  const wheel = (r: number, thick: number) =>
    joined([
      new THREE.TorusGeometry(r - 0.22, 0.22, 16, 40).scale(1, 1, thick / 0.44).rotateY(1.571),
      new THREE.CylinderGeometry(r - 0.2, r - 0.2, thick * 0.8, 32).rotateZ(1.571)
    ])
  for (const x of [-1, 1]) {
    group.add(
      at(mesh(wheel(0.92, 0.6), tire), x * 1.5, 0.92, 1.9),
      at(mesh(wheel(0.76, 0.5), tire), x * 1.4, 0.76, -2.1)
    )
    for (const [z, r] of [
      [1.9, 0.5],
      [-2.1, 0.4]
    ] as const) {
      const hub = mesh(new THREE.CylinderGeometry(r, r, 0.08, 28).rotateZ(1.571), yellow)
      group.add(at(hub, x * (z > 0 ? 1.78 : 1.63), z > 0 ? 0.92 : 0.76, z))
    }
    // The guard over the driver.
    const rail = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x * 1.3, 3, 2),
      new THREE.Vector3(x * 1.28, 6.4, 1.3),
      new THREE.Vector3(x * 1.26, 6.95, 0.9),
      new THREE.Vector3(x * 1.26, 7, -1.6),
      new THREE.Vector3(x * 1.3, 6.6, -2.1),
      new THREE.Vector3(x * 1.35, 3.4, -2.6)
    ])
    group.add(mesh(new THREE.TubeGeometry(rail, 80, 0.095, 12), made.ink))
    // The mast the forks run on.
    group.add(at(mesh(slab(0.24, 8, 0.36, 0.04, 2), made.ink), x * 0.85, 0.5, 3.1))
    group.add(at(mesh(slab(0.16, 7.4, 0.26, 0.03, 2), made.steel), x * 0.58, 0.6, 3.16))
  }
  for (let i = 0; i < 7; i++) {
    group.add(at(mesh(slab(2.5, 0.07, 0.09, 0.02, 1), made.ink), 0, 6.97, 0.8 - i * 0.4))
  }
  for (const y of [1.2, 5.2, 8.3]) {
    group.add(at(mesh(slab(1.9, 0.22, 0.2, 0.03, 2), made.ink), 0, y, 3.1))
  }
  group.add(
    at(mesh(slab(1.5, 0.35, 1.4, 0.14, 4), seat), 0, 3.45, -1.5),
    at(mesh(slab(1.45, 1.5, 0.34, 0.14, 4), seat), 0, 3.7, -2.15),
    at(mesh(new THREE.TorusGeometry(0.42, 0.05, 12, 40).rotateX(1.1), made.ink), 0, 3.65, 0.9),
    at(mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 12).rotateX(-0.5), made.ink), 0, 3.2, 1.15)
  )
  // The carriage and its two forks, which go up and down.
  const carriage = new THREE.Group()
  for (const y of [0.1, 1.1]) {
    carriage.add(at(mesh(slab(2.9, 0.22, 0.16, 0.03, 2), made.ink), 0, y, 3.42))
  }
  for (const x of [-0.85, 0.85]) {
    carriage.add(at(mesh(slab(0.36, 1.5, 0.14, 0.03, 2), made.ink), x, 0, 3.56))
    carriage.add(at(mesh(slab(0.36, 0.11, 3.9, 0.03, 2), made.steel), x, 0, 5.5))
  }
  group.add(carriage)
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffe6b8").multiplyScalar(5) })
  for (const x of [-1.05, 1.05]) {
    group.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), lamp), x, 6.3, 1.55))
  }
  return { group, carriage }
}

// ----------------------------------------------------------------------------------------------------- Containers

export const box = { long: 2.42, tall: 1.02, wide: 0.98 }

// A sheet of ribbed steel facing +z, its ribs running up it. Each face has its own way, so its edges stay sharp.
export const ribs = (wide: number, tall: number, pitch: number, deep: number) => {
  const count = Math.max(1, Math.round(wide / pitch))
  const each = wide / count
  const line: [number, number][] = [[-wide / 2, 0]]
  for (let i = 0; i < count; i++) {
    const x = -wide / 2 + i * each
    line.push([x + each * 0.3, 0], [x + each * 0.45, -deep], [x + each * 0.8, -deep], [x + each * 0.95, 0])
  }
  line.push([wide / 2, 0])
  const points: number[] = []
  const ways: number[] = []
  const prints: number[] = []
  const corners: number[] = []
  line.slice(1).forEach(([x1, z1], i) => {
    const [x0, z0] = line[i] ?? [x1, z1]
    const long = Math.hypot(x1 - x0, z1 - z0) || 1
    const from = points.length / 3
    points.push(x0, 0, z0, x1, 0, z1, x1, tall, z1, x0, tall, z0)
    for (let k = 0; k < 4; k++) {
      ways.push(-(z1 - z0) / long, 0, (x1 - x0) / long)
    }
    prints.push(x0, 0, x1, 0, x1, tall, x0, tall)
    corners.push(from, from + 1, from + 2, from, from + 2, from + 3)
  })
  const shape = new THREE.BufferGeometry()
  shape.setAttribute("position", new THREE.Float32BufferAttribute(points, 3))
  shape.setAttribute("normal", new THREE.Float32BufferAttribute(ways, 3))
  shape.setAttribute("uv", new THREE.Float32BufferAttribute(prints, 2))
  shape.setIndex(corners)
  return shape
}

const { long, tall, wide } = box
const post = 0.05
const pitch = 0.105
const rib = 0.017

// The frame every container has: posts, rails and corner castings. It lies along x, standing on the ground.
const frame = () => {
  const parts: THREE.BufferGeometry[] = []
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      parts.push(block(post, tall, post, (x * (long - post)) / 2, 0, (z * (wide - post)) / 2))
      for (const y of [0, tall - 0.07]) {
        parts.push(block(0.1, 0.07, 0.09, x * (long / 2 - 0.048), y, z * (wide / 2 - 0.043)))
      }
    }
    for (const y of [0, tall - 0.05]) {
      parts.push(block(post, 0.05, wide, (x * (long - post)) / 2, y, 0))
    }
  }
  for (const z of [-1, 1]) {
    parts.push(block(long, 0.055, 0.045, 0, 0, z * (wide / 2 - 0.022)))
    parts.push(block(long, 0.04, 0.045, 0, tall - 0.04, z * (wide / 2 - 0.022)))
  }
  return parts
}
const walls = () => [
  ribs(long - post * 2, tall - 0.09, pitch, rib).translate(0, 0.05, wide / 2 - 0.006),
  ribs(long - post * 2, tall - 0.09, pitch, rib)
    .rotateY(Math.PI)
    .translate(0, 0.05, -wide / 2 + 0.006),
  ribs(long - post * 2, wide - 0.08, pitch * 1.4, rib * 0.6)
    .rotateX(-Math.PI / 2)
    .translate(0, tall - 0.008, wide / 2 - 0.04)
]
const endWall = () =>
  ribs(wide - post * 2, tall - 0.09, pitch, rib)
    .rotateY(-Math.PI / 2)
    .translate(-long / 2 + 0.006, 0.05, 0)

// One door, hinged at its own side at x = 0 and reaching along +x, with its bars and handles, facing +z.
export const doorShape = () => {
  const w = wide / 2 - 0.012
  const parts = [
    block(w, tall - 0.1, 0.022, w / 2, 0.05, 0),
    block(w, 0.03, 0.03, w / 2, 0.05, 0.002),
    block(w, 0.03, 0.03, w / 2, tall - 0.08, 0.002),
    ribs(w - 0.05, tall - 0.18, 0.15, 0.01).translate(w / 2, 0.09, 0.022)
  ]
  for (const x of [w * 0.32, w * 0.74]) {
    parts.push(new THREE.CylinderGeometry(0.0095, 0.0095, tall - 0.06, 12).translate(x, tall / 2, 0.034))
    for (const y of [0.1, 0.32, 0.66, 0.9]) {
      parts.push(block(0.036, 0.03, 0.028, x, y * tall, 0.03))
    }
    parts.push(block(0.13, 0.014, 0.012, x - 0.05, 0.42 * tall, 0.046))
  }
  for (const y of [0.12, 0.36, 0.62, 0.86]) {
    parts.push(block(0.04, 0.05, 0.034, 0.012, y * tall, 0.012))
  }
  return joined(parts)
}

// A closed container, its doors at +x.
export const containerShape = () => {
  const door = doorShape()
  const doors = [
    door.clone().translate(-wide / 2 + 0.006, 0, 0),
    door
      .clone()
      .scale(-1, 1, 1)
      .translate(wide / 2, 0, 0)
  ]
  const [left, right] = doors
  if (right) {
    // Mirrored, so its corners go round the other way.
    const { position, normal, uv } = right.attributes
    for (const each of [position, normal, uv]) {
      for (let i = 0; each && i < each.count; i += 3) {
        for (let k = 0; k < each.itemSize; k++) {
          const held = each.getComponent(i, k)
          each.setComponent(i, k, each.getComponent(i + 1, k))
          each.setComponent(i + 1, k, held)
        }
      }
    }
  }
  return joined(
    [
      ...frame(),
      ...walls(),
      endWall(),
      new THREE.BoxGeometry(long - 0.04, tall - 0.05, wide - 0.07).translate(0, tall / 2 - 0.004, 0)
    ]

      .concat(
        [left, right].flatMap((part) => (part ? [part.rotateY(Math.PI / 2).translate(long / 2 - 0.028, 0, 0)] : []))
      )
  )
}

// The same one with its doors off, to see into.
export const openShape = () => joined([...frame(), ...walls(), endWall()])

export const steelBox = (color: THREE.ColorRepresentation) =>
  paint(color, { name: "container", roughness: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.35 })

// ----------------------------------------------------------------------------------------------------- On the road

// A truck and its trailer facing +x, at the containers' scale, with a container on it.
export const lorry = (made: Materials, cab: string, load: string) => {
  const group = new THREE.Group()
  const body = paint(cab, { name: "painted", roughness: 0.35 })
  const tire = paint("#1a1918", { name: "rubber", roughness: 0.9 })
  const side = new THREE.Shape()
  side.moveTo(0, 0)
  side.lineTo(0, 0.86)
  side.quadraticCurveTo(0.02, 0.92, 0.1, 0.92)
  side.lineTo(0.44, 0.9)
  side.quadraticCurveTo(0.5, 0.88, 0.53, 0.8)
  side.lineTo(0.62, 0.42)
  side.lineTo(0.63, 0)
  side.closePath()
  const shell = new THREE.ExtrudeGeometry(side, {
    depth: 0.78,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 4
  }).translate(0, 0.2, -0.39)
  const windshield = mesh(slab(0.02, 0.36, 0.7, 0.008, 2), made.glass)
  windshield.rotation.z = 0.23
  group.add(
    at(mesh(shell, body), 1.42, 0, 0),
    at(windshield, 2.045, 0.66, 0),
    at(mesh(slab(0.34, 0.24, 0.86, 0.03, 2), made.glass), 1.72, 0.74, 0),
    at(mesh(slab(0.05, 0.14, 0.84, 0.03, 2), made.ink), 2.07, 0.16, 0),
    at(mesh(slab(3.6, 0.1, 0.34, 0.02, 1), made.ink), 0.06, 0.24, 0),
    at(mesh(slab(box.long, 0.06, 0.9, 0.02, 1), made.ink), 0, 0.33, 0),
    at(mesh(containerShape(), steelBox(load)), 0, 0.39, 0)
  )
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff2d0").multiplyScalar(4) })
  for (const z of [-0.3, 0.3]) {
    group.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, 0.12), lamp), 2.1, 0.34, z))
  }
  const wheel = joined([
    new THREE.TorusGeometry(0.125, 0.055, 12, 32).scale(1, 1, 1.5),
    new THREE.CylinderGeometry(0.1, 0.1, 0.1, 24).rotateX(1.571)
  ])
  const spots = [1.82, 1.2, -0.72, -1.06].flatMap((x) => [-0.4, 0.4].map((z) => ({ x, y: 0.18, z })))
  const wheels = crowd(wheel, tire, spots.length)
  spots.forEach((spot, i) => wheels.setMatrixAt(i, posed(spot)))
  group.add(wheels)
  return group
}

// A factory at the same scale, with its front to +z: a hall with a saw-tooth roof, clad in ribbed steel and lit from
// inside, chimneys, units on its roof, and a dock.
export const plant = (made: Materials) => {
  const group = new THREE.Group()
  const cladding = paint("#e9ded0", { name: "container", roughness: 0.55, side: THREE.DoubleSide })
  const brick = paint("#b06a48", { name: "plaster", roughness: 0.85 })
  const roof = paint("#4c565b", { name: "painted", roughness: 0.5 })
  const trim = paint("#2a3338", { name: "painted", roughness: 0.5 })
  const light = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffc477").multiplyScalar(2.4) })
  const [teeth, each, low, high, half] = [4, 1.45, 1.7, 2.5, 1.2]
  const wide = teeth * each
  const outline = new THREE.Shape()
  outline.moveTo(0, 0)
  outline.lineTo(0, low)
  for (let i = 0; i < teeth; i++) {
    outline.lineTo(i * each, high)
    outline.lineTo((i + 1) * each, low)
  }
  outline.lineTo(wide, 0)
  outline.closePath()
  const hall = new THREE.ExtrudeGeometry(outline, { depth: half * 2 - 0.06, bevelEnabled: false })
  group.add(mesh(hall.translate(0, 0, -half + 0.03), paint("#e3d6c5", { name: "painted", roughness: 0.6 })))
  group.add(at(mesh(ribs(wide, low - 0.42, 0.11, 0.022), cladding), wide / 2, 0.4, half + 0.004))
  group.add(at(mesh(slab(wide + 0.08, 0.42, half * 2 + 0.08, 0.02, 1), brick), wide / 2, 0, 0))
  group.add(at(mesh(slab(wide + 0.1, 0.07, 0.09, 0.015, 1), trim), wide / 2, low - 0.04, half + 0.02))
  const panes: THREE.BufferGeometry[] = []
  const frames: THREE.BufferGeometry[] = []
  const pitch = high - low
  for (let i = 0; i < teeth; i++) {
    const slope = mesh(slab(Math.hypot(each, pitch) + 0.06, 0.07, half * 2 + 0.12, 0.02, 1), roof)
    slope.rotation.z = -Math.atan2(pitch, each)
    group.add(at(slope, (i + 0.5) * each, low + pitch / 2 - 0.03, 0))
    // The glass each tooth holds up to the light, and the windows under it.
    panes.push(
      new THREE.BoxGeometry(0.02, pitch - 0.16, half * 2 - 0.2).translate(i * each - 0.012, low + pitch / 2, 0)
    )
    for (let k = 0; k <= 5; k++) {
      frames.push(slab(0.05, pitch - 0.1, 0.035, 0.008, 1).translate(i * each - 0.02, low + 0.05, (k / 5 - 0.5) * 2.2))
    }
    for (const x of [0.4, 1.05]) {
      panes.push(new THREE.BoxGeometry(0.48, 0.56, 0.02).translate(i * each + x, 1.12, half + 0.012))
      frames.push(
        slab(0.56, 0.05, 0.06, 0.01, 1).translate(i * each + x, 1.39, half + 0.02),
        slab(0.58, 0.05, 0.1, 0.01, 1).translate(i * each + x, 0.8, half + 0.03),
        slab(0.03, 0.58, 0.05, 0.006, 1).translate(i * each + x, 0.83, half + 0.02),
        slab(0.48, 0.025, 0.05, 0.006, 1).translate(i * each + x, 1.14, half + 0.02),
        ...[-1, 1].map((s) => slab(0.05, 0.6, 0.06, 0.01, 1).translate(i * each + x + s * 0.255, 0.82, half + 0.02))
      )
    }
  }
  const glow = new THREE.Mesh(joined(panes), light)
  group.add(glow, mesh(joined(frames), trim))
  // On the roof: vents and a duct.
  const vent = joined([
    new THREE.CylinderGeometry(0.1, 0.1, 0.24, 24).translate(0, 0.12, 0),
    new THREE.CylinderGeometry(0.15, 0.13, 0.07, 24).translate(0, 0.27, 0)
  ])
  for (const [x, z] of [
    [0.8, 0.6],
    [2.2, -0.5],
    [3.7, 0.7],
    [5.2, -0.2]
  ] as const) {
    group.add(at(mesh(vent, made.steel), x, low + pitch * (1 - (x % each) / each) - 0.02, z))
  }
  // Two chimneys with bands round them, joined to the hall by a duct.
  const stacks = [
    [6.5, 3.3],
    [7.25, 2.75]
  ] as const
  for (const [x, tall] of stacks) {
    group.add(
      at(mesh(new THREE.CylinderGeometry(0.17, 0.27, tall, 40).translate(0, tall / 2, 0), brick), x, 0, -0.5),
      at(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.09, 40), made.cream), x, tall - 0.05, -0.5),
      at(mesh(new THREE.CylinderGeometry(0.187, 0.198, 0.3, 40), made.cream), x, tall - 0.55, -0.5),
      at(mesh(slab(0.62, 0.36, 0.62, 0.03, 2), made.cream), x, 0, -0.5)
    )
  }
  const duct = new THREE.CatmullRomCurve3([
    new THREE.Vector3(wide - 0.3, 1.1, -0.9),
    new THREE.Vector3(wide + 0.3, 1.1, -0.9),
    new THREE.Vector3(6.3, 1.1, -0.75),
    new THREE.Vector3(6.5, 0.9, -0.5)
  ])
  group.add(mesh(new THREE.TubeGeometry(duct, 30, 0.1, 18), made.steel))
  // The dock its cartons leave from.
  group.add(
    at(mesh(slab(0.16, 0.9, 1, 0.02, 1), trim), wide + 0.02, 0.36, 0.55),
    at(new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.72).rotateY(1.571), light), wide + 0.11, 0.78, 0.55),
    at(mesh(slab(0.6, 0.05, 1.2, 0.02, 1), roof), wide + 0.3, 1.32, 0.55)
  )
  return { group, chimneys: stacks }
}
