import * as THREE from "three"
import { easeBoth, easeIn, easeOut, easeOutHard, hop, mixed, ramp, span, spring } from "../motion"
import { moments, sections } from "../timeline"
import { camera } from "./camera"
import type { Light } from "./cinema"
import { colors, kinds, type Part } from "./goods"
import {
  at,
  bottleShapes,
  crowd,
  engraving,
  ground,
  hidden,
  joined,
  type Materials,
  mesh,
  paint,
  posed,
  printed,
  sent,
  setAll,
  slab
} from "./kit"
import { tide } from "./light"
import { forklift, loads } from "./props"
import type { Set3D } from "./set"

// The shipment's plan, checked before anything's packed: three dock doors, one for each of Amazon's networks, and the
// cartons as they'd be packed, drawn as glass because they're still a plan. Two SKUs in one carton are parted for AWD,
// something oversize is turned away from GWD and goes to FBA, and every carton's size, weight and units are measured.

const { gates, drops, mixed: mixes, sorted, brought, oversize, moved, limits } = moments
const { from: opens, to: ends } = sections.rules

const apart = 6.5
const doors = [-apart, 0, apart] as const
const [fba, awd, gwd] = doors
const opening = { w: 5, h: 5.2 }
const wall = -6
const pad = { w: 4.4, h: 0.34, d: 3.2, z: -0.6 }
const top = pad.h + 0.05

// A carton that's still a plan: its edges drawn in light, with panes between them.
type Size = { w: number; h: number; d: number }
const plan = () => {
  const group = new THREE.Group()
  const light = new THREE.MeshBasicMaterial({ color: "#ffffff" })
  const pane = paint("#d9ecf2", { name: "glass", transparent: true, opacity: 0.2, roughness: 0.04 })
  const rods = crowd(new THREE.BoxGeometry(1, 1, 1), light, 12)
  rods.castShadow = false
  const panes = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), pane)
  group.add(rods, panes)
  const thick = 0.034
  const spot = new THREE.Matrix4()
  return {
    group,
    // How big it is, and the color it's drawn in.
    draw: ({ w, h, d }: Size, color: THREE.Color) => {
      let i = 0
      for (const a of [-0.5, 0.5]) {
        for (const b of [-0.5, 0.5]) {
          spot.makeScale(w + thick, thick, thick).setPosition(0, (a + 0.5) * h, b * d)
          rods.setMatrixAt(i++, spot)
          spot.makeScale(thick, h + thick, thick).setPosition(a * w, h / 2, b * d)
          rods.setMatrixAt(i++, spot)
          spot.makeScale(thick, thick, d + thick).setPosition(a * w, (b + 0.5) * h, 0)
          rods.setMatrixAt(i++, spot)
        }
      }
      sent([rods])
      panes.scale.set(w, h, d)
      light.color.copy(color)
    }
  }
}
const drawn = {
  plain: new THREE.Color("#dff3ff").multiplyScalar(1.5),
  bad: new THREE.Color("#ff1c06").multiplyScalar(1.7),
  good: new THREE.Color("#1fdc78").multiplyScalar(1.5)
}

// A line with an arrowhead at each end, from the middle out to its full length, along x.
const measure = () => {
  const head = new THREE.ConeGeometry(0.085, 0.24, 20)
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff9a2e").multiplyScalar(1.6) })
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1, 12).rotateZ(Math.PI / 2), material)
  const [left, right] = [Math.PI / 2, -Math.PI / 2].map((turn) => new THREE.Mesh(head.clone().rotateZ(turn), material))
  const group = new THREE.Group()
  group.add(rod)
  if (left && right) {
    group.add(left, right)
  }
  return {
    group,
    draw: (long: number) => {
      group.visible = long > 0.02
      rod.scale.x = Math.max(1e-3, long - 0.3)
      left?.position.set(-long / 2 + 0.12, 0, 0)
      right?.position.set(long / 2 - 0.12, 0, 0)
    }
  }
}

const lit = (words: string, color: string, on: boolean, wide = 1100, tall = 420, size = 330) =>
  printed(wide, tall, (page) => {
    page.fillStyle = on ? "#f8fbfc" : "#141b20"
    page.fillRect(0, 0, wide, tall)
    page.fillStyle = on ? color : "#3d4a52"
    page.font = `700 ${size}px Geist`
    page.letterSpacing = `${-size * 0.03}px`
    page.textAlign = "center"
    page.textBaseline = "alphabetic"
    page.fillText(words, wide / 2 - size * 0.015, tall * 0.5 + size * 0.36)
  }).texture

const bright: Light = {
  ...tide,
  backdrop: new THREE.Color("#8fa3ad"),
  above: new THREE.Color("#46555e"),
  haloPower: 0,
  floor: new THREE.Color("#6d777c"),
  gloss: 0.86,
  sun: new THREE.Color("#fff1dd"),
  sunPower: 0.9,
  sunFrom: new THREE.Vector3(-0.7, 1.15, 1),
  sunSize: 0.14,
  rimPower: 0,
  sky: new THREE.Color("#e8f1f5"),
  skyPower: 0.42,
  haze: [40, 120],
  exposure: 1,
  vignette: 0.2
}

const parted = 1.12
// What ends up on each network's pad, and where, for the words over it.
export const packed = [
  { name: "FBA", size: "76 × 58 × 50 cm", weight: "14.2 kg", units: "1 unit", x: fba, up: 2.42 },
  { name: "AWD", size: "42 × 32 × 24 cm", weight: "4.8 kg", units: "12 units", x: awd + parted, up: 1.5 },
  { name: "GWD", size: "56 × 38 × 28 cm", weight: "11.6 kg", units: "24 units", x: gwd, up: 1.5 }
].map(({ x, up, ...each }) => ({ ...each, point: new THREE.Vector3(x, top + up, pad.z) }))

// All three as they're named, in to AWD, across to GWD and with what it turns away over to FBA, then all three again.
export const docksShot = camera([
  { at: opens, eye: [-3.2, 3.6, 13], look: [-1.8, 4, wall], fov: 34, focus: 17, aperture: 0.03 },
  { at: gates[2] + 0.4, eye: [0.6, 3.9, 16.4], look: [0.2, 4.2, wall], fov: 34, focus: 19, aperture: 0.03 },
  { at: drops - 0.1, eye: [0.6, 3.4, 13], look: [0.1, 3.5, wall], fov: 34, focus: 14, aperture: 0.03 },
  { at: mixes - 0.7, eye: [0.7, 2.2, 7.2], look: [0, 1.85, pad.z], fov: 34, focus: 7.4, aperture: 0.03 },
  { at: sorted[1] + 0.05, eye: [0.2, 2.2, 7.6], look: [0, 1.85, pad.z], fov: 34, focus: 7.8, aperture: 0.03 },
  { at: brought + 0.8, eye: [gwd - 0.8, 2.6, 8.4], look: [gwd - 0.1, 2.5, pad.z], fov: 34, focus: 8.8, aperture: 0.03 },
  { at: moved[0] + 0.02, eye: [gwd - 0.4, 2.7, 8.6], look: [gwd, 2.6, pad.z], fov: 34, focus: 9, aperture: 0.03 },
  { at: moved[1] + 0.5, eye: [-0.6, 3.9, 16.2], look: [0, 3.5, wall], fov: 34, focus: 17, aperture: 0.02 },
  { at: limits[0] - 0.5, eye: [-0.4, 6, 15], look: [0, 2.2, pad.z], fov: 36, focus: 16, aperture: 0.02 },
  { at: ends, eye: [0.7, 5.6, 14.2], look: [0, 2.15, pad.z], fov: 36, focus: 15.2, aperture: 0.02 }
])

export const docks = (made: Materials): Set3D => {
  const group = new THREE.Group()
  group.add(ground(made))

  // The wall the doors are in: insulated panels over a dark base, with a beam across the top.
  const panel = paint("#d7dcdc", { name: "painted", roughness: 0.55 })
  const base = paint("#2b353b", { name: "painted", roughness: 0.6 })
  const rubber = paint("#191b1c", { name: "rubber", roughness: 0.9 })
  const hall = 64
  const seams: THREE.BufferGeometry[] = []
  const blocks: THREE.BufferGeometry[] = []
  const between = [
    [-hall / 2, fba - opening.w / 2],
    [fba + opening.w / 2, awd - opening.w / 2],
    [awd + opening.w / 2, gwd - opening.w / 2],
    [gwd + opening.w / 2, hall / 2]
  ] as const
  // Each panel is a board of its own, so the joints between them catch the light.
  const board = 1.2
  for (let row = 0; row < 13; row++) {
    const y = 1.3 + row * board
    for (const [from, to] of y < opening.h ? between : ([[-hall / 2, hall / 2]] as const)) {
      const low = Math.max(y, 1.3)
      seams.push(slab(to - from, board - 0.035, 0.3, 0.05, 2).translate((from + to) / 2, low, wall - 0.15))
    }
  }
  for (const [from, to] of between) {
    blocks.push(slab(to - from, 1.28, 0.38, 0.03, 2).translate((from + to) / 2, 0, wall - 0.13))
  }
  group.add(mesh(joined(seams), panel), mesh(joined(blocks), base))

  // Each door: its frame and seals, a shutter that rolls up when it's named, the trailer behind it and a sign over it.
  const trailer = paint("#eef1f0", { name: "painted", roughness: 0.5, side: THREE.DoubleSide })
  const planks = paint("#8f6a45", { name: "wood", roughness: 0.8 })
  const slats = joined(
    Array.from({ length: 9 }, (_, i) =>
      slab(opening.w - 0.1, opening.h / 9 - 0.02, 0.1, 0.03, 2).translate(0, (i * opening.h) / 9, 0)
    )
  )
  const shutterPaint = paint("#b7bfc2", { name: "painted", roughness: 0.4, metalness: 0.4 })
  const hazard = printed(1024, 128, (page) => {
    page.fillStyle = "#f2b21f"
    page.fillRect(0, 0, 1024, 128)
    page.fillStyle = "#1b1a18"
    for (let x = -128; x < 1100; x += 128) {
      page.beginPath()
      page.moveTo(x, 128)
      page.lineTo(x + 64, 128)
      page.lineTo(x + 192, 0)
      page.lineTo(x + 128, 0)
      page.fill()
    }
  }).texture
  const gate = (["FBA", "AWD", "GWD"] as const).map((name, i) => {
    const each = at(new THREE.Group(), doors[i] ?? 0, 0, wall)
    const { w, h } = opening
    each.add(
      mesh(
        joined([
          slab(0.42, h + 0.5, 0.7, 0.08, 3).translate(-w / 2 - 0.1, 0, 0.1),
          slab(0.42, h + 0.5, 0.7, 0.08, 3).translate(w / 2 + 0.1, 0, 0.1),
          slab(w + 0.6, 0.55, 0.7, 0.08, 3).translate(0, h - 0.02, 0.1)
        ]),
        rubber
      )
    )
    // The trailer backed up to it.
    const deep = 16
    each.add(
      at(mesh(new THREE.PlaneGeometry(w, deep).rotateX(-Math.PI / 2), planks), 0, 0.02, -deep / 2),
      at(mesh(new THREE.PlaneGeometry(w, deep).rotateX(Math.PI / 2), trailer), 0, h, -deep / 2),
      at(mesh(new THREE.PlaneGeometry(w, h), trailer), 0, h / 2, -deep)
    )
    for (const side of [-1, 1]) {
      const long = mesh(new THREE.PlaneGeometry(deep, h), trailer)
      long.rotation.y = (-side * Math.PI) / 2
      each.add(at(long, (side * w) / 2, h / 2, -deep / 2))
      each.add(
        at(
          mesh(
            new THREE.CylinderGeometry(0.17, 0.17, 1.9, 24),
            paint("#ffffff", { name: "print", map: hazard, roughness: 0.5 })
          ),
          side * (w / 2 + 0.72),
          0.95,
          0.9
        )
      )
    }
    const strip = new THREE.MeshBasicMaterial({ color: "#ffffff" })
    for (let k = 0; k < 4; k++) {
      each.add(at(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.04, 0.3), strip), 0, h - 0.05, -1.8 - k * 3.6))
    }
    const shutter = mesh(slats, shutterPaint)
    each.add(at(shutter, 0, 0, -0.12))
    // The sign, dark until it's named.
    const plate = new THREE.Group()
    const [off, on] = [false, true].map((shines) => {
      const print = lit(name, "#e34603", shines)
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.18, 1.6),
        new THREE.MeshBasicMaterial({
          map: print,
          color: new THREE.Color("#ffffff").multiplyScalar(shines ? 1.1 : 0.9)
        })
      )
      plate.add(at(sign, 0, 0, 0.19))
      return sign
    })
    plate.add(at(mesh(slab(4.4, 1.8, 0.34, 0.12, 4), made.ink), 0, -0.9, 0))
    each.add(at(plate, 0, h + 1.72, 0.45))
    const glow = new THREE.PointLight("#fff2e4", 0, 12, 1.4)
    each.add(at(glow, 0, h - 0.8, -1.6))
    group.add(each)
    return { shutter, strip, glow, plate, off, on }
  })

  // The pads the cartons stand on: scales, each with its reading on the front.
  const steel = paint("#a9b0b3", { name: "brushed", roughness: 0.34, metalness: 1 })
  const readings = packed.map(({ weight }, i) => {
    const each = at(new THREE.Group(), doors[i] ?? 0, 0, pad.z)
    const { w, h, d } = pad
    each.add(mesh(slab(w, h, d, 0.06, 3), made.ink), at(mesh(slab(w - 0.12, 0.04, d - 0.12, 0.02, 2), steel), 0, h, 0))
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.27),
      new THREE.MeshBasicMaterial({
        map: printed(1020, 162, (page) => {
          page.fillStyle = "#0d1214"
          page.fillRect(0, 0, 1020, 162)
          page.fillStyle = "#ffb04a"
          page.font = "600 138px Geist"
          page.textAlign = "center"
          page.fillText(weight, 510, 130)
        }).texture,
        color: new THREE.Color("#ffffff").multiplyScalar(2)
      })
    )
    each.add(at(screen, 0, h * 0.5, d / 2 + 0.004))
    group.add(each)
    return screen
  })

  // A lamp over each pad, for the pools of light they stand in.
  for (const x of doors) {
    const lamp = new THREE.SpotLight("#fff0da", 34, 0, 0.42, 0.7)
    lamp.position.set(x, 11, 2.6)
    lamp.target.position.set(x, 0, pad.z)
    group.add(lamp, lamp.target)
  }

  // Lines on the floor, lamps overhead, and the day's freight standing about.
  const yellow = paint("#f0ad22", { name: "painted", roughness: 0.6 })
  for (const x of [-apart * 1.5, -apart / 2, apart / 2, apart * 1.5]) {
    group.add(at(mesh(new THREE.BoxGeometry(0.16, 0.006, 11), yellow), x, 0.003, -0.4))
  }
  group.add(at(mesh(new THREE.BoxGeometry(60, 0.006, 0.16), yellow), 0, 0.003, 5.1))
  const tube = new THREE.MeshBasicMaterial({ color: new THREE.Color("#fffaf0").multiplyScalar(3.2) })
  const lamps = crowd(new THREE.BoxGeometry(5.4, 0.1, 0.34), tube, 18)
  for (let i = 0; i < 18; i++) {
    lamps.setMatrixAt(i, posed({ x: ((i % 6) - 2.5) * 8, y: 14.5, z: -2 + Math.floor(i / 6) * 6 }))
  }
  lamps.castShadow = false
  group.add(lamps)
  group.add(
    loads(made, [
      { x: -12.6, z: -3.5, ry: 0.06, layers: 4 },
      { x: -17.2, z: -3.3, ry: -0.05, layers: 5 },
      { x: -13.2, z: 1.2, ry: 0.02, layers: 2 },
      { x: 17.4, z: -3.4, ry: -0.04, layers: 5 },
      { x: 21.8, z: -3.2, ry: 0.05, layers: 4 },
      { x: fba, z: -11.5, layers: 3 },
      { x: gwd, z: -12.5, layers: 4 }
    ])
  )
  const truck = forklift(made)
  truck.group.position.set(13.6, 0, -3)
  truck.group.rotation.y = -0.62
  group.add(truck.group)

  // What's in the cartons.
  const all = kinds(made)
  const contents = (parts: readonly Part[], count: number) => {
    const crowds = parts.map(({ shape, finish, dyed }) => {
      const part = crowd(shape, finish, count)
      if (dyed) {
        for (let i = 0; i < count; i++) {
          part.setColorAt(i, new THREE.Color(colors.teal))
        }
      }
      return part
    })
    group.add(...crowds)
    return crowds
  }
  const round = bottleShapes(64)
  round.body.rotateY(Math.PI)
  const metal = paint("#dedbd6", { name: "brushed", roughness: 0.26, metalness: 1, map: engraving() })
  const bottles = contents(
    [
      { shape: round.body, finish: metal },
      { shape: round.cap, finish: made.orange },
      { shape: round.loop, finish: made.orange }
    ],
    12 + 24
  )
  const mugs = contents(all.mug.parts, 12)
  const cooler = contents(all.cooler.parts, 1)

  // Two SKUs in one carton: a bottle, then a mug, all the way along. Then each in a carton of its own.
  const cell = 0.41
  const both = { w: 2.62, h: 1.12, d: 1.42 }
  const own = { w: 1.82, h: 1.12, d: 1.42 }
  const awdPlans = [plan(), plan()] as const
  const big = { w: 3.05, h: 2.35, d: 2 }
  const bigPlan = plan()
  const right = { w: 2.3, h: 1.12, d: 1.56 }
  const rightPlan = plan()
  group.add(...awdPlans.map((each) => each.group), bigPlan.group, rightPlan.group)

  const marks = doors.map(() => [measure(), measure(), measure()] as const)
  for (const three of marks) {
    group.add(...three.map((each) => each.group))
  }

  const pose = (t: number) => {
    gate.forEach(({ shutter, strip, glow, plate, off, on }, i) => {
      const named = gates[i] ?? 0
      const up = easeBoth(span(t, named - 0.06, named + 0.62))
      const shines = t >= named
      if (off && on) {
        off.visible = !shines
        on.visible = shines
      }
      // Their names move down to the cartons for the limits.
      on?.material.color.setScalar(mixed(1.1, 0.12, ramp(t, limits[0] - 1, limits[0] - 0.6)))
      plate.scale.setScalar(1 + (shines ? 0.09 * Math.exp(-(t - named) * 8) : 0))
      shutter.scale.y = mixed(1, 0.09, up)
      shutter.position.y = opening.h * 0.91 * up
      strip.color.set("#fffaf2").multiplyScalar(9 * up)
      glow.intensity = 9 * up
    })

    // AWD's carton comes down to its pad, is turned away, and parts into two.
    const come = easeOut(span(t, drops, drops + 0.55))
    const sort = easeBoth(span(t, sorted[0], sorted[1]))
    const bad = t >= mixes && t < sorted[0] + 0.12
    const [first, second] = awdPlans
    const float = (1 - come) * 5
    const shake = bad ? Math.sin((t - mixes) * 46) * 0.07 * Math.exp(-(t - mixes) * 5) : 0
    const calm = t >= sorted[1] - 0.1 ? drawn.good : drawn.plain
    const color = bad ? drawn.bad : calm
    first.group.visible = come > 0
    first.group.position.set(awd - parted * sort + shake, top + float, pad.z)
    first.draw({ w: mixed(both.w, own.w, sort), h: both.h, d: both.d }, color)
    const opened = spring(t, sorted[0] + 0.12, 0.7, 13)
    second.group.visible = opened > 0.01
    second.group.position.set(awd + parted, top, pad.z)
    second.group.scale.setScalar(Math.max(1e-3, opened))
    second.draw(own, color)
    for (let i = 0; i < 12; i++) {
      const [column, row] = [i % 4, Math.floor(i / 4)]
      // In one carton they alternate, six along. In two, bottles fill the first and mugs the second.
      const wasX = (Math.floor((i * 18) / 12) % 6) - 2.5
      const wasZ = Math.floor((i * 18) / 12 / 6) - 1
      const away = Math.max(0, Math.sin(Math.PI * sort))
      const x = mixed(wasX * cell, -parted + (column - 1.5) * cell, sort)
      const z = mixed(wasZ * cell, (row - 1) * cell, sort)
      setAll(
        bottles,
        i,
        come > 0 ? posed({ x: awd + x + shake, y: top + 0.02 + float + away * 0.7, z: pad.z + z }) : hidden
      )
    }
    for (let i = 0; i < 12; i++) {
      const pair = Math.floor(i / 2)
      const level = i % 2
      const wasX = ((pair * 3 + 2) % 6) - 2.5
      const wasZ = Math.floor((pair * 3 + 2) / 6) - 1
      const go = easeBoth(span(t, sorted[0] + pair * 0.03, sorted[1] - 0.1 + pair * 0.03))
      const x = mixed(wasX * cell, parted + ((pair % 3) - 1) * 0.56 - 0.04, go)
      const z = mixed(wasZ * cell, (Math.floor(pair / 3) - 0.5) * 0.66, go)
      const y = level * 0.5 + Math.sin(Math.PI * go) * 1.1
      setAll(
        mugs,
        i,
        come > 0
          ? posed({ x: awd + x + shake * (1 - go), y: top + 0.02 + float + y, z: pad.z + z, s: 0.94, ry: -0.5 })
          : hidden
      )
    }

    // The oversize one comes to GWD, is turned away, and goes over to FBA.
    const arrives = easeOut(span(t, brought, brought + 0.55))
    const over = easeBoth(span(t, moved[0], moved[1]))
    const red = t >= oversize && t < moved[0] + 0.25
    const jolt = red ? Math.sin((t - oversize) * 46) * 0.08 * Math.exp(-(t - oversize) * 5) : 0
    const bigX = mixed(gwd, fba, over) + jolt
    const bigY = top + (1 - arrives) * 5.5 + hop(over) * 2.2
    const okay = t >= moved[1] - 0.05 ? drawn.good : drawn.plain
    bigPlan.group.visible = arrives > 0
    bigPlan.group.position.set(bigX, bigY, pad.z)
    bigPlan.group.rotation.z = Math.sin(over * Math.PI * 2) * 0.1
    bigPlan.draw(big, red ? drawn.bad : okay)
    setAll(
      cooler,
      0,
      arrives > 0
        ? posed({ x: bigX, y: bigY + 0.04, z: pad.z, s: 2.42, rz: Math.sin(over * Math.PI * 2) * 0.1 })
        : hidden
    )

    // What GWD does take, once the oversize one's gone: a case of bottles.
    const next = easeOut(span(t, moved[0] + 0.25, moved[0] + 0.85))
    rightPlan.group.visible = next > 0
    rightPlan.group.position.set(gwd, top + (1 - next) * 5, pad.z)
    rightPlan.draw(right, t >= moved[0] + 0.85 ? drawn.good : drawn.plain)
    for (let i = 0; i < 24; i++) {
      setAll(
        bottles,
        12 + i,
        next > 0
          ? posed({
              x: gwd + ((i % 6) - 2.5) * 0.365,
              y: top + 0.02 + (1 - next) * 5,
              z: pad.z + (Math.floor(i / 6) - 1.5) * 0.365
            })
          : hidden
      )
    }
    sent([...bottles, ...mugs, ...cooler])

    // What each may measure: across, up and back. Then what it weighs, on its scale.
    const boxes: readonly { x: number; w: number; h: number; d: number }[] = [
      { x: fba, ...big },
      { x: awd + parted, ...own },
      { x: gwd, ...right }
    ]
    marks.forEach((three, i) => {
      const { x, w, h, d } = boxes[i] ?? { x: 0, w: 1, h: 1, d: 1 }
      const grown = (k: number) =>
        easeOutHard(span(t, limits[0] - 0.06 + k * 0.1 + i * 0.05, limits[0] + 0.4 + k * 0.1))
      const [wide, high, deep] = three
      wide.group.position.set(x, top + h + 0.24, pad.z + d / 2)
      wide.draw(w * grown(0))
      high.group.position.set(x + w / 2 + 0.24, top + h / 2, pad.z + d / 2)
      high.group.rotation.z = Math.PI / 2
      high.draw(h * grown(1))
      deep.group.position.set(x + w / 2 + 0.24, top + h + 0.1, pad.z)
      deep.group.rotation.y = Math.PI / 2
      deep.draw(d * grown(2))
    })
    readings.forEach((screen, i) => {
      screen.visible = t >= limits[1] + i * 0.05
    })
    truck.carriage.position.y = 0.4 + easeIn(span(t, opens, ends)) * 1.4
  }

  return {
    group,
    pose,
    shot: docksShot,
    light: () => bright,
    reach: () => ({ center: new THREE.Vector3(0, 3, -2), radius: 12 })
  }
}
