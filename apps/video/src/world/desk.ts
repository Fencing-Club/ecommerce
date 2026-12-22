import * as THREE from "three"
import { chance, mixed } from "../motion"
import type { Light } from "./cinema"
import { at, bottleShapes, crowd, type Materials, mesh, paint, posed, printed, sent, slab } from "./kit"
import { tide } from "./light"
import { bottle, mug } from "./product"
import { type Page, window3D } from "./screens"

// The seller's desk, where they run the business: a big screen, a window, a lamp, a few orders waiting to go, and the
// best-seller itself. The desk's top is the ground.

// The screen's own size, which everything on it is placed in, and how wide it stands on the desk.
export const page = { width: 1120, height: 700 }
const wide = 2.7
const each = wide / page.width
export const screenAt = new THREE.Vector3(0, 1.3, -1.05)
// Where a point of the screen is in the room, `out` in front of the glass.
export const onScreen = (x: number, y: number, out = 0) =>
  new THREE.Vector3((x - page.width / 2) * each, (page.height / 2 - y) * each, out).add(screenAt)

const lens = 32
// A shot straight on to the screen, with `across` of its pixels filling the picture round a point of it.
export const facing = (x: number, y: number, across: number) => {
  const look = onScreen(x, y)
  const away = (across * each) / (2 * Math.tan((lens * Math.PI) / 360) * (16 / 9))
  return {
    eye: [look.x, look.y, look.z + away] as const,
    look: [look.x, look.y, look.z] as const,
    fov: lens,
    focus: away,
    aperture: 0.004
  }
}

// Where the bottle stands.
export const bottleAt = new THREE.Vector3(1.12, 0, 0.42)

// The light through the window: morning.
export const morning: Light = {
  ...tide,
  backdrop: new THREE.Color("#2c5f60"),
  above: new THREE.Color("#173c40"),
  haloPower: 0,
  gloss: 0,
  rim: new THREE.Color("#fff0d8"),
  rimPower: 1.1,
  rimFrom: new THREE.Vector3(-1, 0.7, -0.7),
  sun: new THREE.Color("#ffe0b4"),
  sunPower: 4.2,
  sunFrom: new THREE.Vector3(-0.95, 0.92, 0.9),
  sunSize: 0.035,
  sky: new THREE.Color("#e6efe9"),
  skyPower: 1.15,
  reflections: 0.95,
  haze: [60, 200],
  exposure: 1.02,
  vignette: 0.16,
  bloom: 0.26
}
// The same room late in the day, with the sun low and warm.
export const golden: Light = {
  ...morning,
  sun: new THREE.Color("#ffd3a0"),
  sunPower: 4.2,
  sky: new THREE.Color("#fff0e2"),
  skyPower: 1,
  rim: new THREE.Color("#ffc890"),
  rimPower: 1.6
}
// And after everyone's gone: the lamp, the screen and the moon.
export const late: Light = {
  ...morning,
  backdrop: new THREE.Color("#0b1720"),
  above: new THREE.Color("#050a0e"),
  sun: new THREE.Color("#7fa6d8"),
  sunPower: 0.5,
  sky: new THREE.Color("#33485c"),
  skyPower: 0.34,
  rim: new THREE.Color("#8fb4e0"),
  rimPower: 0.8,
  reflections: 0.35,
  vignette: 0.46,
  bloom: 0.5
}

const grain = () =>
  printed(2048, 1024, (context, width, height) => {
    context.fillStyle = "#b9814d"
    context.fillRect(0, 0, width, height)
    for (let plank = 0; plank < 5; plank++) {
      const top = (plank * height) / 5
      context.save()
      context.beginPath()
      context.rect(0, top, width, height / 5)
      context.clip()
      context.fillStyle = ["#b9814d", "#c08a56", "#b27a47", "#bd8651", "#b58049"][plank] ?? "#b9814d"
      context.fillRect(0, top, width, height / 5)
      for (let i = 0; i < 90; i++) {
        const y = top + chance(i, plank + 1) * (height / 5)
        context.strokeStyle = chance(i, plank + 9) < 0.55 ? "#8f5f34" : "#d6a673"
        context.globalAlpha = 0.08 + chance(i, plank + 17) * 0.2
        context.lineWidth = 0.6 + chance(i, plank + 25) * 2.6
        context.beginPath()
        for (let x = 0; x <= width; x += 32) {
          const sway = Math.sin(x * 0.0031 + plank * 2 + i * 0.05) * 9 + Math.sin(x * 0.011 + i) * 1.6
          context.lineTo(x, y + sway)
        }
        context.stroke()
      }
      context.restore()
      context.fillStyle = "#6e4522"
      context.globalAlpha = 0.5
      context.fillRect(0, top, width, 2)
      context.globalAlpha = 1
    }
  }).texture

// What's outside, by day and by night.
const outside = (dark: boolean) =>
  printed(700, 1000, (context, width, height) => {
    const sky = context.createLinearGradient(0, 0, 0, height)
    sky.addColorStop(0, dark ? "#0d1c33" : "#bfe3f2")
    sky.addColorStop(1, dark ? "#26364f" : "#fdf3df")
    context.fillStyle = sky
    context.fillRect(0, 0, width, height)
    context.filter = "blur(16px)"
    for (let i = 0; i < 26; i++) {
      context.fillStyle = dark ? "#101f22" : (["#7fae7a", "#93bd84", "#6f9f73"][i % 3] ?? "#7fae7a")
      context.beginPath()
      context.arc(chance(i, 71) * width, height * (0.8 + chance(i, 72) * 0.3), 70 + chance(i, 73) * 70, 0, 7)
      context.fill()
    }
    if (dark) {
      context.filter = "blur(5px)"
      for (let i = 0; i < 46; i++) {
        context.fillStyle = ["#ffc36b", "#ffe2ae", "#ff8a4a", "#a9d2ff"][i % 4] ?? "#ffc36b"
        context.globalAlpha = 0.35 + chance(i, 76) * 0.6
        context.beginPath()
        context.arc(chance(i, 74) * width, height * (0.62 + chance(i, 75) * 0.34), 5 + chance(i, 77) * 13, 0, 7)
        context.fill()
      }
      context.globalAlpha = 1
      context.fillStyle = "#f4efdf"
      context.beginPath()
      context.arc(width * 0.68, height * 0.2, 44, 0, 7)
      context.fill()
    }
  }).texture

const poster = () =>
  printed(900, 1200, (context) => {
    context.fillStyle = "#f04e06"
    context.fillRect(0, 0, 900, 1200)
    context.strokeStyle = context.fillStyle = "#fff6ec"
    context.lineWidth = 44
    context.lineJoin = "round"
    context.beginPath()
    context.moveTo(130, 760)
    context.lineTo(360, 400)
    context.lineTo(490, 590)
    context.lineTo(610, 450)
    context.lineTo(780, 760)
    context.stroke()
    context.font = "700 116px Geist"
    context.letterSpacing = "8px"
    context.textAlign = "center"
    context.fillText("RIDGELINE", 456, 990)
  }).texture

const plant = (made: Materials, leaves: number, tall: number) => {
  const group = new THREE.Group()
  const pot = new THREE.LatheGeometry(
    [new THREE.Vector2(0, 0), new THREE.Vector2(0.2, 0), new THREE.Vector2(0.27, 0.42), new THREE.Vector2(0.24, 0.42)],
    48
  )
  group.add(mesh(pot, made.cream), at(mesh(new THREE.CircleGeometry(0.24, 32).rotateX(-1.571), made.ink), 0, 0.4, 0))
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  shape.quadraticCurveTo(0.17, 0.32, 0, 1)
  shape.quadraticCurveTo(-0.17, 0.32, 0, 0)
  const leaf = new THREE.ShapeGeometry(shape, 10)
  const { position } = leaf.attributes
  if (position) {
    // Each leaf arches out and over.
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i)
      position.setZ(i, y * y * 0.55 + Math.abs(position.getX(i)) * 0.4)
      position.setY(i, y * (1 - y * 0.22))
    }
    leaf.computeVertexNormals()
  }
  const green = paint("#3c7a4d", { name: "leaf", roughness: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.5 })
  for (let i = 0; i < leaves; i++) {
    const blade = mesh(leaf, green)
    blade.scale.setScalar(tall * mixed(0.65, 1.1, chance(i, 81)))
    blade.rotation.set(mixed(0.05, 0.5, chance(i, 82)), i * 2.4, 0, "YXZ")
    group.add(at(blade, 0, 0.38, 0))
  }
  return group
}

// A parcel ready to post, with its tape and label.
const parcel = (made: Materials, w: number, h: number, d: number) => {
  const group = new THREE.Group()
  group.add(
    mesh(slab(w, h, d, 0.015, 2), made.card),
    at(mesh(slab(w + 0.004, 0.006, 0.14, 0.002, 1), made.tape), 0, h - 0.003, 0),
    at(mesh(new THREE.PlaneGeometry(0.3, 0.2), made.white), w * 0.18, h * 0.55, d / 2 + 0.003)
  )
  return group
}

export type Desk = ReturnType<typeof desk>
// `draw` paints the screen, in its own pixels.
export const desk = (made: Materials, draw: (page: Page, t: number) => void) => {
  const group = new THREE.Group()
  const wood = grain()
  const oak = paint("#ffffff", {
    name: "oak",
    map: wood,
    roughness: 0.42,
    envMapIntensity: 0.5,
    clearcoat: 0.35,
    clearcoatRoughness: 0.35
  })
  group.add(at(mesh(slab(8.6, 0.16, 3.7, 0.03, 3), oak), 0, -0.16, -0.2))
  const painted = paint("#2f6b69", { name: "plaster", roughness: 0.92, envMapIntensity: 0.1 })
  group.add(at(mesh(new THREE.PlaneGeometry(22, 14), painted), 0, 1, -2.15))

  // The window, with whatever's outside.
  const views = [outside(false), outside(true)].map((map) => {
    const view = new THREE.Mesh(
      new THREE.PlaneGeometry(1.86, 2.7),
      new THREE.MeshBasicMaterial({ map, transparent: true })
    )
    view.position.set(-2.95, 2.02, -2.13)
    group.add(view)
    return view
  })
  const frame = (w: number, h: number, x: number, y: number) =>
    group.add(at(mesh(slab(w, h, 0.12, 0.015, 2), made.white), -2.95 + x, 2.02 - h / 2 + y, -2.09))
  frame(0.12, 2.9, -0.96, 0)
  frame(0.12, 2.9, 0.96, 0)
  frame(2.04, 0.12, 0, 1.39)
  frame(0.06, 2.7, 0, 0)
  frame(1.86, 0.06, 0, 0.35)
  group.add(at(mesh(slab(2.3, 0.09, 0.34, 0.02, 2), made.white), -2.95, 0.58, -2))

  // Something high up out of sight that the sun comes past, so it falls across the room in panes.
  const blind = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
  const panes = new THREE.Group()
  const bar = (w: number, h: number, x: number, y: number) =>
    panes.add(at(mesh(new THREE.BoxGeometry(w, h, 0.05), blind), x, y, 0))
  bar(9, 5, 0, 4.6)
  bar(9, 5, 0, -4.35)
  bar(5, 4.2, -4.6, 0.1)
  bar(5, 4.2, 4.6, 0.1)
  bar(0.14, 4.2, 0, 0.1)
  bar(4.4, 0.14, 0, 0.35)
  panes.position
    .copy(morning.sunFrom)
    .normalize()
    .multiplyScalar(7)
    .add(new THREE.Vector3(0.35, 0.75, -0.6))
  panes.lookAt(0.35, 0.75, -0.6)
  group.add(panes)

  // The shelf, with stock on it, and the brand's poster.
  group.add(at(mesh(slab(2.1, 0.09, 0.56, 0.015, 2), oak), 2.95, 2.02, -1.86))
  const shapes = bottleShapes(40)
  shapes.body.rotateY(Math.PI)
  const spare = [
    crowd(shapes.body, made.steel, 3),
    crowd(shapes.cap, made.orange, 3),
    crowd(shapes.loop, made.orange, 3)
  ]
  for (const each of spare) {
    for (let i = 0; i < 3; i++) {
      each.setMatrixAt(i, posed({ x: 2.2 + i * 0.42, y: 2.11, z: -1.84, ry: i * 0.4 }))
    }
  }
  sent(spare)
  group.add(...spare)
  group.add(at(parcel(made, 0.62, 0.5, 0.42), 3.5, 2.11, -1.86))
  const print = poster()
  const sign = mesh(
    new THREE.PlaneGeometry(0.93, 1.24),
    paint("#ffffff", { map: print, roughness: 0.7, envMapIntensity: 0.1 })
  )
  group.add(at(mesh(slab(1.02, 1.33, 0.05, 0.01, 2), made.ink), 2.62, 0.42, -2.12), at(sign, 2.62, 1.085, -2.09))

  // The screen on its stand.
  const tall = page.height * each
  const screen = window3D(made, page, wide, draw, made.ink)
  screen.group.position.copy(screenAt)
  const back = mesh(slab(wide + 0.09, tall + 0.09, 0.07, 0.03, 3), made.ink)
  group.add(
    screen.group,
    at(back, screenAt.x, screenAt.y - tall / 2 - 0.045, screenAt.z - 0.05),
    at(mesh(slab(0.24, 0.9, 0.07, 0.03, 2), made.steel), 0, 0.03, screenAt.z - 0.13),
    at(mesh(slab(1.05, 0.045, 0.62, 0.02, 3), made.steel), 0, 0, screenAt.z - 0.02)
  )

  // The keyboard and mouse.
  const keyboard = new THREE.Group()
  keyboard.add(mesh(slab(1.62, 0.05, 0.52, 0.03, 3), made.steel))
  const keys = crowd(slab(0.098, 0.03, 0.082, 0.012, 2), made.white, 70)
  for (let i = 0; i < 70; i++) {
    keys.setMatrixAt(i, posed({ x: ((i % 14) - 6.5) * 0.111, y: 0.046, z: (Math.floor(i / 14) - 2) * 0.096 }))
  }
  keyboard.add(keys)
  const mouse = mesh(new THREE.SphereGeometry(0.13, 32, 20).scale(0.72, 0.42, 1.15), made.white)
  keyboard.add(at(mouse, 1.08, 0.03, 0.03))
  group.add(at(keyboard, -0.1, 0, 1.06))

  // The lamp, whose light is only seen at night.
  const lamp = new THREE.Group()
  const rod = (from: THREE.Vector3, to: THREE.Vector3) => {
    const along = to.clone().sub(from)
    const each = mesh(new THREE.CylinderGeometry(0.022, 0.022, along.length(), 12), made.ink)
    each.position.copy(from).addScaledVector(along, 0.5)
    each.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, along.normalize())
    return each
  }
  const elbow = new THREE.Vector3(0.34, 1.12, 0)
  const head = new THREE.Vector3(-0.22, 1.86, 0.3)
  const shade = mesh(
    new THREE.LatheGeometry(
      [new THREE.Vector2(0.06, 0.24), new THREE.Vector2(0.11, 0.22), new THREE.Vector2(0.27, -0.06)],
      40
    ),
    paint("#e34603", { name: "orange", roughness: 0.4, side: THREE.DoubleSide, envMapIntensity: 0.4 })
  )
  shade.position.copy(head)
  shade.rotation.set(0.35, 0, -0.3)
  const bulb = new THREE.MeshBasicMaterial({ color: "#ffffff" })
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), bulb)
  glow.position.copy(head).add(new THREE.Vector3(-0.01, -0.01, 0.01))
  lamp.add(
    at(mesh(new THREE.CylinderGeometry(0.27, 0.29, 0.05, 48), made.ink), 0, 0.025, 0),
    rod(new THREE.Vector3(0, 0.04, 0), elbow),
    rod(elbow, head),
    shade,
    glow
  )
  group.add(at(lamp, 1.98, 0, -1.2))
  const pool = new THREE.SpotLight("#ffb46a", 0, 9, 0.95, 0.7, 1.4)
  pool.position.set(1.72, 1.9, -0.86)
  pool.target.position.set(0.9, 0, 0.35)
  // The screen's glow on the desk, from low on either side, where neither the screen nor its stand mirrors it.
  const shine = [-1, 1].map((side) => at(new THREE.PointLight("#ffd9b8", 0, 7, 1.5), side * 1.15, 0.24, -0.75))
  group.add(pool, pool.target, ...shine)

  // The rest of the desk.
  const cup = mug(made)
  cup.rotation.y = 0.5
  group.add(
    at(cup, -1.55, 0, 0.5),
    at(plant(made, 17, 0.95), -2.1, 0, -1.15),
    at(parcel(made, 1.02, 0.46, 0.76), 2.5, 0, 0.05),
    at(parcel(made, 0.82, 0.4, 0.62), 2.56, 0.46, 0.02),
    at(parcel(made, 0.9, 0.36, 0.7), 3.35, 0, -0.75)
  )
  const pad = mesh(slab(0.62, 0.05, 0.86, 0.015, 2), made.orange)
  pad.rotation.y = 0.22
  group.add(at(pad, -2.35, 0, 0.62))
  // The best-seller.
  const hero = bottle(made)
  hero.position.copy(bottleAt)
  group.add(hero)

  return {
    group,
    screen,
    hero,
    keyboard,
    // `dark` is how far into the night it is, from day (0) to night (1).
    pose: (t: number, dark: number) => {
      screen.update(t)
      const [day, night] = views
      if (day && night) {
        day.material.color.setScalar(1.35 * (1 - dark))
        night.material.opacity = dark
        night.material.color.setScalar(1.1)
      }
      bulb.color.setRGB(1, 0.78, 0.5).multiplyScalar(mixed(0.75, 7, dark))
      pool.intensity = 26 * dark
      for (const each of shine) {
        each.intensity = 0.8 * dark
      }
      panes.visible = dark < 0.5
    }
  }
}
