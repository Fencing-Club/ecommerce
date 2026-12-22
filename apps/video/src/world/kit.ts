import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { networks } from "../data"
import { inked, packed, taped } from "../logo"

// The props every scene is built from: materials, printed textures, the bottle, the carton and the logo's own carton. One
// unit is one bottle's height.

type Draw = (context: CanvasRenderingContext2D, width: number, height: number) => void

// A picture drawn on a canvas, for printing on a surface.
export const printed = (width: number, height: number, draw: Draw) => {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext("2d")
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 16
  // Draws it again, for a picture that changes.
  const redraw = (next: Draw) => {
    if (context) {
      context.clearRect(0, 0, width, height)
      next(context, width, height)
      texture.needsUpdate = true
    }
  }
  redraw(draw)
  return { texture, redraw }
}

type Finish = THREE.MeshPhysicalMaterialParameters
export const paint = (color: THREE.ColorRepresentation, finish: Finish = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.8, metalness: 0, envMapIntensity: 0.35, ...finish })

// Fine noise, so card and paper don't look like plastic.
const fibre = (() => {
  let made: THREE.Texture | undefined
  return () => {
    if (!made) {
      made = printed(512, 512, (context, width, height) => {
        const image = context.createImageData(width, height)
        let seed = 1
        for (let i = 0; i < image.data.length; i += 4) {
          seed = (seed * 16807) % 2147483647
          const value = 178 + (seed / 2147483647) * 77
          image.data[i] = image.data[i + 1] = image.data[i + 2] = value
          image.data[i + 3] = 255
        }
        context.putImageData(image, 0, 0)
        context.globalAlpha = 0.5
        context.filter = "blur(1.2px)"
        context.drawImage(context.canvas, 0, 0)
      }).texture
      made.wrapS = made.wrapT = THREE.RepeatWrapping
      made.colorSpace = THREE.NoColorSpace
    }
    return made
  }
})()

const stock = () => ({
  floor: paint("#f5efe6", { roughness: 0.96, envMapIntensity: 0 }),
  card: paint("#c39c72", { roughness: 0.9, bumpMap: fibre(), bumpScale: 0.35 }),
  cardDark: paint("#a4804f", { roughness: 0.9 }),
  tape: paint("#e3bd86", { roughness: 0.32, envMapIntensity: 0.9 }),
  steel: paint("#dcdad6", { roughness: 0.27, metalness: 1, envMapIntensity: 1 }),
  // The brand orange, a touch deeper, which the lights bring back up to it.
  orange: paint("#e34603", { roughness: 0.45, envMapIntensity: 0.4, clearcoat: 0.2, clearcoatRoughness: 0.4 }),
  orangeSoft: paint("#ff8f45", { roughness: 0.5 }),
  white: paint("#fbfaf7", { roughness: 0.5 }),
  cream: paint("#efe7da", { roughness: 0.75 }),
  ink: paint("#1f1b18", { roughness: 0.5 }),
  navy: paint("#232f3e", { roughness: 0.5 }),
  glass: paint("#2b3036", { roughness: 0.12, envMapIntensity: 1 }),
  wood: paint("#b98b5c", { roughness: 0.9 })
})
export type Materials = ReturnType<typeof stock>
// Each is known by its name, which says what it's made of.
export const materials = () => {
  const made = stock()
  for (const [name, material] of Object.entries(made)) {
    material.name = name
  }
  return made
}

export const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[]) => {
  const made = new THREE.Mesh(geometry, material)
  made.castShadow = true
  made.receiveShadow = true
  return made
}
// Several shapes made into one.
export const joined = (shapes: THREE.BufferGeometry[]) =>
  mergeGeometries(shapes.map((shape) => (shape.index ? shape.toNonIndexed() : shape)))
// A rounded block standing on the ground.
export const slab = (w: number, h: number, d: number, radius = 0.04, segments = 4) => {
  const geometry = new RoundedBoxGeometry(
    w,
    h,
    d,
    segments,
    Math.max(0.001, Math.min(radius, w / 2, h / 2, d / 2) - 1e-4)
  )
  geometry.translate(0, h / 2, 0)
  return geometry
}
export const at = <T extends THREE.Object3D>(object: T, x: number, y: number, z: number) => {
  object.position.set(x, y, z)
  return object
}
// Finish for a print that stays bright standing up, where little light falls on it.
export const lit = (texture: THREE.Texture, power = 0.28): Finish => ({
  emissive: "#ffffff",
  emissiveMap: texture,
  emissiveIntensity: power
})
// A flat print. Lying down it reads from the front, standing up it faces the front.
export const sheet = (texture: THREE.Texture, w: number, h: number, finish: Finish = {}, flat = false) => {
  const geometry = new THREE.PlaneGeometry(w, h)
  if (flat) {
    geometry.rotateX(-Math.PI / 2)
  }
  const made = new THREE.Mesh(
    geometry,
    new THREE.MeshPhysicalMaterial({
      map: texture,
      transparent: true,
      roughness: 0.6,
      envMapIntensity: 0.3,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      ...finish
    })
  )
  made.receiveShadow = true
  return made
}

export const crowd = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], count: number) => {
  const made = new THREE.InstancedMesh(geometry, material, count)
  made.castShadow = true
  made.receiveShadow = true
  made.frustumCulled = false
  return made
}

const matrix = new THREE.Matrix4()
const turn = new THREE.Quaternion()
const euler = new THREE.Euler()
const spot = new THREE.Vector3()
const size = new THREE.Vector3()
export const hidden = new THREE.Matrix4().makeScale(0, 0, 0)
export type Pose = { x: number; y: number; z: number; rx?: number; ry?: number; rz?: number; s?: number; sy?: number }
// A pose as a matrix, in a shared one that the next call overwrites.
export const posed = ({ x, y, z, rx = 0, ry = 0, rz = 0, s = 1, sy = s }: Pose) =>
  matrix.compose(
    spot.set(x, y, z),
    turn.setFromEuler(euler.set(rx, ry, rz)),
    size.set(s || 1e-5, sy || 1e-5, s || 1e-5)
  )
export const setAll = (crowds: THREE.InstancedMesh[], i: number, pose: THREE.Matrix4) => {
  for (const each of crowds) {
    each.setMatrixAt(i, pose)
  }
}
export const sent = (crowds: THREE.InstancedMesh[]) => {
  for (const each of crowds) {
    each.instanceMatrix.needsUpdate = true
  }
}

// ---------------------------------------------------------------------------------------------------------- The bottle

export const bottleRadius = 0.165

// The steel body and the orange cap with its carrying loop, `round` segments around.
export const bottleShapes = (round: number) => {
  const corner = (x: number, y: number, r: number, from: number, to: number, steps: number) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const a = from + ((to - from) * i) / steps
      return new THREE.Vector2(x + Math.cos(a) * r, y + Math.sin(a) * r)
    })
  const fine = round > 40
  const profile = [
    new THREE.Vector2(0, 0),
    ...corner(bottleRadius - 0.014, 0.014, 0.014, -Math.PI / 2, 0, fine ? 6 : 2),
    ...corner(bottleRadius - 0.07, 0.68, 0.07, 0, Math.PI * 0.36, fine ? 12 : 4),
    new THREE.Vector2(0.105, 0.79),
    new THREE.Vector2(0.1, 0.8),
    new THREE.Vector2(0.1, 0.83)
  ]
  const body = new THREE.LatheGeometry(profile, round)
  // Print it by height, not by how many points the outline has.
  const { position, uv } = body.attributes
  if (position && uv) {
    for (let i = 0; i < position.count; i++) {
      uv.setY(i, position.getY(i) / 0.83)
    }
  }
  const cap = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.112, 0.825),
      ...corner(0.112 - 0.018, 0.93, 0.018, 0, Math.PI / 2, fine ? 6 : 2),
      new THREE.Vector2(0, 0.95)
    ],
    round
  )
  const loop = new THREE.TorusGeometry(0.066, 0.0165, fine ? 16 : 6, fine ? 40 : 10, Math.PI)
  loop.scale(1, 0.95, 1)
  loop.translate(0, 0.943, 0)
  return { body, cap, loop }
}

// What's engraved round the body: the brand's name, facing the front.
export const engraving = () =>
  printed(2048, 1024, (context, width, height) => {
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, width, height)
    context.fillStyle = "#4c4843"
    context.textAlign = "center"
    context.textBaseline = "middle"
    // The seam of the print is at the back, so the middle faces the front once the body is turned.
    context.save()
    context.translate(width / 2, height * 0.5)
    context.font = "700 74px Geist"
    context.letterSpacing = "5px"
    context.fillText("RIDGELINE", 0, 0)
    context.lineWidth = 9
    context.strokeStyle = "#4c4843"
    context.lineJoin = "round"
    context.beginPath()
    context.moveTo(-70, -72)
    context.lineTo(-22, -140)
    context.lineTo(6, -104)
    context.lineTo(30, -132)
    context.lineTo(72, -72)
    context.stroke()
    context.font = "500 30px Geist"
    context.letterSpacing = "7px"
    context.fillText("32 OZ", 0, 60)
    context.restore()
  }).texture

// ---------------------------------------------------------------------------------------------------------- The carton

// A case of 24 bottles, six by four.
export const carton = { w: 2.22, h: 1.12, d: 1.5 }

const bars = (context: CanvasRenderingContext2D, x0: number, y: number, width: number, height: number, from = 7) => {
  let x = x0
  let seed = from
  while (x < x0 + width) {
    seed = (seed * 9301 + 49297) % 233280
    const bar = 3 + (seed % 7)
    context.fillRect(x, y, Math.min(bar, x0 + width - x), height)
    x += bar + 3 + (seed % 5)
  }
}

// Amazon's box label: the shipment's number and barcode, and which box of how many.
export const boxLabel = (network: string, box: number, of: number) =>
  printed(1200, 800, (context) => {
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, 1200, 800)
    context.fillStyle = "#17130f"
    context.font = "700 74px Geist"
    context.fillText(network, 64, 122)
    context.textAlign = "right"
    context.font = "600 54px Geist"
    context.fillText(`Box ${box} of ${of}`, 1136, 118)
    context.textAlign = "left"
    context.fillRect(64, 164, 1072, 6)
    bars(context, 64, 216, 1072, 320)
    context.font = "600 62px 'Geist Mono'"
    context.fillText("FBA17K3Q2XD5U000001", 218, 624)
    context.font = "500 44px Geist"
    context.fillText("SM-3201, Steel Bottle 32 oz", 64, 724)
    context.textAlign = "right"
    context.fillText("Qty 24", 1136, 724)
    context.textAlign = "left"
  }).texture

export const shippingLabel = () =>
  printed(800, 1200, (context) => {
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, 800, 1200)
    context.strokeStyle = "#17130f"
    context.lineWidth = 10
    context.strokeRect(28, 28, 744, 1144)
    context.fillStyle = "#17130f"
    context.font = "600 38px Geist"
    context.fillText("From", 68, 104)
    context.font = "500 42px Geist"
    context.fillText("Shenzhen Metalworks", 68, 158)
    context.fillRect(28, 206, 744, 8)
    context.font = "600 38px Geist"
    context.fillText("Ship to", 68, 278)
    context.font = "700 68px Geist"
    context.fillText("Amazon ONT8", 68, 360)
    context.font = "500 42px Geist"
    context.fillText("Moreno Valley, CA", 68, 422)
    context.fillRect(28, 470, 744, 8)
    bars(context, 68, 520, 664, 380, 31)
    context.font = "600 46px 'Geist Mono'"
    context.fillText("PLL 2408 1174 03", 160, 972)
    context.fillRect(28, 1016, 744, 8)
    context.font = "700 74px Geist"
    context.fillText(`1 / ${networks[0].cartons}`, 68, 1116)
    context.font = "600 46px Geist"
    context.fillText("11.6 kg", 566, 1110)
  }).texture

export const unitLabel = () =>
  printed(600, 380, (context) => {
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, 600, 380)
    context.fillStyle = "#17130f"
    bars(context, 36, 36, 528, 180, 19)
    context.font = "600 50px 'Geist Mono'"
    context.fillText("X003K7Q2XD", 150, 278)
    context.font = "500 34px Geist"
    context.fillText("Steel Bottle 32 oz, New", 36, 340)
  }).texture

// ---------------------------------------------------------------------------------------------------------- The logo

const roundedSquare = (size: number, radius: number) => {
  const shape = new THREE.Shape()
  const h = size / 2
  shape.moveTo(-h + radius, -h)
  shape.lineTo(h - radius, -h)
  shape.absarc(h - radius, -h + radius, radius, -Math.PI / 2, 0, false)
  shape.lineTo(h, h - radius)
  shape.absarc(h - radius, h - radius, radius, 0, Math.PI / 2, false)
  shape.lineTo(-h + radius, h)
  shape.absarc(-h + radius, h - radius, radius, Math.PI / 2, Math.PI, false)
  shape.lineTo(-h, -h + radius)
  shape.absarc(-h + radius, -h + radius, radius, Math.PI, Math.PI * 1.5, false)
  return shape
}

// A rounded square standing on its edge with something printed on its face.
export const tile = (
  size: number,
  deep: number,
  material: THREE.Material,
  face?: THREE.Texture,
  share = 0.62,
  power = 0
) => {
  const group = new THREE.Group()
  const bevel = size * 0.022
  const geometry = new THREE.ExtrudeGeometry(roundedSquare(size - bevel * 2, size * 0.29), {
    depth: deep - bevel * 2,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 5,
    curveSegments: 20
  })
  geometry.translate(0, size / 2, -deep / 2 + bevel)
  group.add(mesh(geometry, material))
  if (face) {
    group.add(
      at(
        sheet(face, size * share, size * share, { roughness: 0.4, ...(power ? lit(face, power) : {}) }),
        0,
        size / 2,
        deep / 2 + 0.002
      )
    )
  }
  return group
}

// The logo as it's printed: `size` across, from its top left corner.
export const drawLogo = (page: CanvasRenderingContext2D, x: number, y: number, size: number) => {
  page.save()
  page.translate(x, y)
  page.scale(size / packed.size, size / packed.size)
  page.fillStyle = inked
  page.fill(new Path2D(packed.path), "evenodd")
  page.restore()
}

// The logo's carton: a taped case with the logo printed on its front.
export const logoCarton = (made: Materials, size: { w: number; h: number; d: number; print: number }) => {
  const { w, h, d, print } = size
  const lid = h * 0.03
  const group = new THREE.Group()
  const card = paint("#cf9f68", { name: "card", roughness: 0.9 })
  const tape = paint(taped, { name: "tape", roughness: 0.35, envMapIntensity: 0.7 })
  const flap = (side: number) => at(mesh(slab(w / 2 - 0.012, lid, d + 0.02, 0.02, 2), card), (side * w) / 4, h - lid, 0)
  const face = printed(2048, 2048, (page) => drawLogo(page, 0, 0, 2048)).texture
  group.add(
    mesh(slab(w - 0.03, h - lid - 0.012, d - 0.03, 0.05, 4), card),
    flap(-1),
    flap(1),
    at(mesh(slab(w * 0.13, 0.012, d + 0.03, 0.005, 1), tape), 0, h - 0.004, 0),
    at(mesh(slab(w * 0.13, lid + 0.1, 0.012, 0.005, 1), tape), 0, h - lid - 0.1, d / 2 + 0.012),
    at(mesh(slab(w * 0.13, lid + 0.1, 0.012, 0.005, 1), tape), 0, h - lid - 0.1, -d / 2 - 0.012),
    at(sheet(face, print, print, { name: "print", roughness: 0.7 }), 0, (h - lid) / 2 - 0.03, d / 2 - 0.008)
  )
  return group
}

const bag = [
  "M33.3 8.9s0-.2-.1-.3-.2-.1-.2-.1l-3.4-.2-2.1-2.1c-.1-.1-.2-.1-.3-.1l-1.8 36.1L38 39.5zm-7.5-3-.9.3c-.6-1.6-1.3-2.8-2.3-3.5-.7-.5-1.5-.7-2.3-.6l-.6-.6c-.9-.7-2.1-.9-3.6-.3C11.8 2.7 10 8.3 9.3 11l-3.8 1.1s-.9.2-1.1.5-.3 1-.3 1L.9 37.9l23.6 4.4L26.3 6c-.2-.2-.4-.1-.5-.1m-5.7 1.7L16 8.9c.5-2.1 1.6-4.3 3.6-5.1.4 1 .5 2.5.5 3.8m-3.5-5.2q1.35-.45 2.1 0c-2.7 1.2-3.9 4.3-4.4 6.9l-3.3 1c.7-2.5 2.3-6.7 5.6-7.9m2.3 17.9c-.2-.1-.4-.2-.7-.3s-.5-.2-.8-.3-.6-.1-1-.2h-1.1c-.3 0-.6.1-.9.2s-.5.2-.7.4-.3.4-.4.6-.2.5-.2.7 0 .4.1.6l.3.6.6.6c.2.2.5.4.8.6.5.3.9.6 1.4 1s.9.8 1.2 1.3c.4.5.7 1 .9 1.7q.3.9.3 2.1c-.1 1.2-.3 2.3-.8 3.2-.4.9-1.1 1.6-1.8 2.1s-1.6.8-2.5.9-1.9.1-2.8-.2c-.5-.1-.9-.3-1.3-.4l-1.2-.6c-.3-.2-.7-.4-.9-.6-.3-.2-.5-.4-.7-.7L7.8 30c.2.2.4.3.7.5s.6.4.9.5c.3.2.7.3 1 .5.4.1.7.2 1.1.3h.8c.2-.1.5-.2.6-.3.2-.1.3-.3.4-.5s.1-.4.2-.7c0-.2 0-.5-.1-.7s-.2-.4-.3-.7c-.1-.2-.3-.4-.6-.7-.2-.2-.5-.5-.9-.7-.4-.3-.8-.6-1.2-1-.3-.4-.7-.7-.9-1.2-.2-.4-.4-.9-.6-1.4-.1-.5-.2-1-.2-1.6 0-1 .2-1.8.6-2.6.3-.8.8-1.5 1.4-2.2.6-.6 1.3-1.2 2.2-1.6s1.8-.7 2.9-.9c.5-.1 1-.1 1.4-.1.5 0 .9 0 1.3.1s.8.1 1.1.2l.9.3zm2.6-13.1v-.5c0-1.3-.2-2.4-.5-3.2q.45 0 .9.3c.8.5 1.3 1.6 1.7 2.8z"
]

export type Store = "amazon" | "shopify" | "ebay"
export const storeFace = (store: Store) =>
  printed(1024, 1024, (context) => {
    context.lineCap = "round"
    context.lineJoin = "round"
    if (store === "shopify") {
      context.translate(512 - 19.5 * 21, 512 - 21.5 * 21)
      context.scale(21, 21)
      context.fillStyle = "#95bf47"
      for (const path of bag) {
        context.fill(new Path2D(path))
      }
      return
    }
    context.textAlign = "center"
    if (store === "amazon") {
      context.scale(1024 / 24, 1024 / 24)
      context.translate(0, -0.6)
      context.fillStyle = "#232f3e"
      context.font = "700 17px Arial, Helvetica, sans-serif"
      context.fillText("a", 12, 15)
      context.strokeStyle = "#ff9900"
      context.lineWidth = 1.7
      context.stroke(new Path2D("M4 18c5 3.3 11.2 3.4 16.2.3"))
      context.stroke(new Path2D("M17.8 17l2.8 1.2-1 2.8"))
      return
    }
    context.font = "700 430px Arial, Helvetica, sans-serif"
    context.textAlign = "left"
    context.letterSpacing = "-30px"
    let x = 82
    for (const [letter, color] of [
      ["e", "#e53238"],
      ["b", "#0064d2"],
      ["a", "#f5af02"],
      ["y", "#86b817"]
    ] as const) {
      context.fillStyle = color
      context.fillText(letter, x, 640)
      x += context.measureText(letter).width
    }
  }).texture

// Words printed on the ground or a wall. The print is as wide as it's asked to be, and see-through round the letters.
export const words = (
  text: string,
  style: { color?: string; weight?: number; size?: number; spacing?: number } = {}
) => {
  const { color = "#1f1b18", weight = 600, size: points = 200, spacing = -0.03 } = style
  const probe = document.createElement("canvas").getContext("2d")
  let wide = 1024
  if (probe) {
    probe.font = `${weight} ${points}px Geist`
    probe.letterSpacing = `${points * spacing}px`
    wide = Math.ceil(probe.measureText(text).width + points * 0.3)
  }
  const tall = Math.ceil(points * 1.3)
  const { texture } = printed(wide, tall, (context) => {
    context.fillStyle = color
    context.font = `${weight} ${points}px Geist`
    context.letterSpacing = `${points * spacing}px`
    context.textBaseline = "alphabetic"
    context.fillText(text, points * 0.12, points * 0.98)
  })
  return { texture, ratio: wide / tall }
}

// The paper floor every bright set stands on.
export const ground = (made: Materials) => {
  const floor = mesh(new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2), made.floor)
  floor.castShadow = false
  return floor
}
