import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { clamp, easeOut, lerp } from "./easing"
import {
  barcode,
  breathe,
  cardboard,
  createLoop,
  createRandom,
  createRenderer,
  dispose,
  drawn,
  isHandheld,
  surroundings,
  warmUp
} from "./scene-kit"

// The waitlist's pallet (./waitlist-scene): eleven cartons land on it and the twelfth waits above its place, addressed
// to whoever is typing. Joining puts it in.

// Where the pallet stands, in pixels: its middle, the floor under it, and how tall it may be.
export type Spot = { x: number; floor: number; tall: number }
export type Address = { name: string; role: string }

const ink = "#17181a"
const carton = { w: 1.2, h: 0.86, d: 1 }
const deck = 0.3
// How far above its place the last carton waits.
const lift = 0.74
const fall = 0.5
// When the last of the eleven has landed.
const landed = 11 * 0.1 + 2 * 0.16 + fall

const bounce = (t: number) => (t < 0 ? 0 : Math.abs(Math.sin(t * 13)) * Math.exp(-t * 9) * 0.05)

// Darker toward its edges, as a carton's sides are.
const board =
  (random: () => number, print?: (context: CanvasRenderingContext2D, width: number, height: number) => void) =>
  (context: CanvasRenderingContext2D, width: number, height: number) => {
    cardboard(context, width, height, "#d3ad80", random)
    const edges: [number, number, number, number][] = [
      [0, 0, 0, height * 0.16],
      [0, height, 0, height * 0.8],
      [0, 0, width * 0.12, 0],
      [width, 0, width * 0.88, 0]
    ]
    for (const edge of edges) {
      const shade = context.createLinearGradient(...edge)
      shade.addColorStop(0, "rgba(96,52,14,0.2)")
      shade.addColorStop(1, "rgba(96,52,14,0)")
      context.fillStyle = shade
      context.fillRect(0, 0, width, height)
    }
    print?.(context, width, height)
  }

const tape = (context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) => {
  context.fillStyle = "#cca273"
  context.fillRect(x, y, width, height)
}

// "This way up": two arrows over a line.
const thisWayUp = (context: CanvasRenderingContext2D, x: number, y: number, size: number) => {
  context.fillStyle = ink
  for (const middle of [x, x + size * 0.62]) {
    context.beginPath()
    context.moveTo(middle, y)
    context.lineTo(middle + size * 0.25, y + size * 0.34)
    context.lineTo(middle + size * 0.1, y + size * 0.34)
    context.lineTo(middle + size * 0.1, y + size * 0.78)
    context.lineTo(middle - size * 0.1, y + size * 0.78)
    context.lineTo(middle - size * 0.1, y + size * 0.34)
    context.lineTo(middle - size * 0.25, y + size * 0.34)
    context.fill()
  }
  context.fillRect(x - size * 0.28, y + size * 0.88, size * 1.18, size * 0.08)
}

function buildLights(scene: THREE.Scene) {
  scene.environment = surroundings(["#ffffff", "#fff8f3", "#f6cdbc", "#dc8a6c"], [[60, 24, 150, 60]])
  scene.environmentIntensity = 0.62
  const sun = new THREE.DirectionalLight("#fff6ec", 2.7)
  sun.position.set(-4.6, 8.5, 6.4)
  sun.target.position.set(0, 0.8, 0)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(isHandheld() ? 1024 : 2048)
  sun.shadow.radius = 6
  sun.shadow.bias = -0.0003
  sun.shadow.normalBias = 0.02
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 6, bottom: -4, near: 0.5, far: 24 })
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 40).rotateX(-Math.PI / 2),
    new THREE.ShadowMaterial({ color: "#6d1a03", opacity: 0.42 })
  )
  floor.receiveShadow = true
  scene.add(new THREE.HemisphereLight("#ffffff", "#e9a78f", 1.05), sun, sun.target, floor)
}

function solid<M extends THREE.Material | THREE.Material[]>(geometry: THREE.BufferGeometry, material: M) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function buildPallet(load: THREE.Group, random: () => number) {
  const [light, dark] = ["#d6ab74", "#c89a63"].map(
    (color) =>
      new THREE.MeshStandardMaterial({
        roughness: 0.9,
        map: drawn(512, 64, (context, width, height) => {
          context.fillStyle = color
          context.fillRect(0, 0, width, height)
          for (let i = 0; i < 90; i++) {
            context.fillStyle = `rgba(${random() > 0.5 ? "255,236,205" : "96,56,18"},${0.05 + random() * 0.1})`
            context.fillRect(random() * width * 0.5, random() * height, width * (0.3 + random() * 0.7), 1)
          }
        })
      })
  )
  if (!light || !dark) {
    return
  }
  const width = carton.w * 2 + 0.16
  const depth = carton.d * 2 + 0.14
  const plank = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = solid(new RoundedBoxGeometry(w, h, d, 2, 0.008), material)
    mesh.position.set(x, y, z)
    load.add(mesh)
  }
  for (let i = 0; i < 6; i++) {
    plank(width, 0.045, 0.24, i % 2 ? dark : light, 0, deck - 0.0225, -depth / 2 + 0.12 + (i * (depth - 0.24)) / 5)
  }
  for (const z of [-depth / 2 + 0.06, 0, depth / 2 - 0.06]) {
    plank(width, 0.045, 0.12, dark, 0, 0.0225, z)
    for (const x of [-width / 2 + 0.15, 0, width / 2 - 0.15]) {
      plank(0.3, deck - 0.09, 0.12, light, x, deck / 2, z)
    }
  }
}

// A label on a carton's front, lit a little by itself so it reads in shadow.
function sticker(width: number, height: number, map: THREE.Texture, x: number, y: number) {
  const mesh = solid(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({
      map,
      roughness: 0.7,
      envMapIntensity: 0.3,
      emissive: "#ffffff",
      emissiveMap: map,
      emissiveIntensity: 0.3
    })
  )
  mesh.position.set(x, y, carton.d / 2 + 0.003)
  mesh.castShadow = false
  return mesh
}

// Three layers of four, back row first. The last one, on top at the near corner, is the visitor's.
function buildCartons(load: THREE.Group, random: () => number, font: string, face: THREE.Texture) {
  const paper = (map: THREE.Texture, color: string) => new THREE.MeshStandardMaterial({ map, roughness: 0.88, color })
  const plain = drawn(512, 440, board(random), 8)
  const top = drawn(
    600,
    500,
    board(random, (context, width, height) => {
      context.fillStyle = "rgba(70,38,10,0.55)"
      context.fillRect(0, height / 2 - 1.5, width, 3)
      tape(context, 0, height / 2 - 34, width, 68)
    }),
    8
  )
  const end = drawn(
    500,
    430,
    board(random, (context, width) => tape(context, width / 2 - 34, 0, 68, 96)),
    8
  )
  const front = drawn(
    720,
    516,
    board(random, (context, _, height) => thisWayUp(context, 84, height - 176, 124)),
    8
  )
  const bare = drawn(720, 516, board(random), 8)
  const sides = (color: string, printed: THREE.Texture) =>
    [end, end, top, plain, printed, plain].map((map) => paper(map, color))
  const tints = ["#ffffff", "#f5ece2", "#fff6ea", "#efe5da"].map((color) => sides(color, front))
  const fba = (number: number) =>
    drawn(
      400,
      440,
      (context, width, height) => {
        context.fillStyle = "#fffdf9"
        context.fillRect(0, 0, width, height)
        context.fillStyle = ink
        context.font = `700 96px ${font}`
        context.fillText("FBA", 26, 104)
        context.font = `500 36px ${font}`
        context.fillText("PO-1048", 28, 160)
        context.fillText(`Carton ${number} of 12`, 28, 206)
        barcode(context, [28, 238, 344, 170], { seed: 4711 * number, unit: 3 })
      },
      8
    )

  const box = new RoundedBoxGeometry(carton.w, carton.h, carton.d, 3, 0.022)
  const places = [0, 1, 2].flatMap((layer) => [-1, 1].flatMap((z) => [-1, 1].map((x) => ({ layer, x, z }))))
  return places.map(({ layer, x, z }, i) => {
    const mine = i === places.length - 1
    const group = new THREE.Group()
    group.add(
      solid(box, mine ? sides("#f5ece2", bare) : (tints[(i * 7) % 4] ?? [])),
      mine ? sticker(1.03, 0.693, face, 0, 0) : sticker(0.46, 0.506, fba(i + 1), 0.29, -0.06)
    )
    load.add(group)
    return {
      group,
      layer,
      mine,
      at: new THREE.Vector3(
        (x * (carton.w + 0.025)) / 2,
        deck + carton.h / 2 + layer * (carton.h + 0.006),
        (z * (carton.d + 0.025)) / 2
      ),
      // Set down by hand, so never quite square.
      turn: (random() - 0.5) * 0.035,
      falls: i * 0.1 + layer * 0.16
    }
  })
}

// `words` are the ones on the visitor's carton: its title, who it's for, and what stands in for an address nobody has
// typed yet.
export async function createPallet(
  canvas: HTMLCanvasElement,
  words: { title: string; to: string; placeholder: string },
  signal: AbortSignal,
  fail: () => void
) {
  const { renderer, draw, size } = createRenderer(canvas, { exposure: 1.02, pixels: isHandheld() ? 1.2e6 : 3.8e6 })
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 100)
  const load = new THREE.Group()
  scene.add(load)
  const card = document.createElement("canvas")
  card.width = 1040
  card.height = 700
  const face = new THREE.CanvasTexture(card)
  face.colorSpace = THREE.SRGBColorSpace
  face.anisotropy = 16
  const font = getComputedStyle(document.body).fontFamily || "sans-serif"
  try {
    return await build()
  } catch (error) {
    dispose(renderer, scene)
    throw error
  }

  async function build() {
    const random = createRandom(7)
    buildLights(scene)
    await breathe(signal)
    buildPallet(load, random)
    const cartons = buildCartons(load, random, font, face)
    await breathe(signal)
    // The outline of the place that's waiting.
    const mine = cartons.find((entry) => entry.mine)?.at ?? new THREE.Vector3()
    const outline = new THREE.MeshBasicMaterial({
      transparent: true,
      toneMapped: false,
      map: drawn(600, 500, (context, width, height) => {
        context.strokeStyle = "#ffffff"
        context.lineWidth = 13
        context.lineCap = "round"
        context.setLineDash([32, 30])
        context.beginPath()
        context.roundRect(34, 34, width - 68, height - 68, 26)
        context.stroke()
      })
    })
    const place = new THREE.Mesh(new THREE.PlaneGeometry(carton.w, carton.d).rotateX(-Math.PI / 2), outline)
    place.position.set(mine.x, mine.y - carton.h / 2 + 0.006, mine.z)
    load.add(place)

    const view = { width: 1, height: 1, spot: { x: 0.5, floor: 0, tall: 1 } }
    let mode: "idle" | "waiting" | "joined" = "idle"
    // With reduced motion, nothing moves: the pallet is as it ends up.
    let still = false
    let clock = 0
    let dropped = 0
    // How hard the last carton was nudged by typing, and the pallet by the carton landing.
    let nudge = 0
    let shake = 0
    let thumped = false
    let turn = 0
    const eye = { x: 0, y: 0 }
    const aim = { x: 0, y: 0 }
    let addressed: Address | null = null

    const poseFalling = (falls: number, layer: number, sway: number) => {
      const t = clock - falls
      const u = t / fall
      const since = mode === "joined" ? clock - dropped - 0.3 : -1
      return {
        shown: still || t > 0,
        y: still ? 0 : (u >= 1 ? bounce(t - fall) : 7 * (1 - u * u)) + bounce(since) * (layer === 2 ? 0.5 : 0.15),
        turn: still ? sway : sway + (1 - clamp(u)) * sway * 5,
        lean: 0
      }
    }
    const poseMine = (turned: number) => {
      const joined = mode === "joined"
      if (still) {
        return { shown: true, y: joined ? 0 : lift, turn: joined ? 0 : turned, lean: 0 }
      }
      const t = clock - landed + 0.1
      if (joined) {
        const u = (clock - dropped) / 0.3
        return { shown: true, y: u < 1 ? lift * (1 - u * u) : bounce(clock - dropped - 0.3), turn: 0, lean: 0 }
      }
      const sway = Math.exp(-Math.max(0, t - 0.5) * 0.7) * Math.sin(Math.max(0, t) * 2.6)
      return {
        shown: t > 0,
        y: lerp(6, lift, easeOut(clamp(t))) + sway * 0.05 + nudge * 0.045,
        turn: turned + sway * 0.05 + eye.x * 0.1,
        lean: sway * 0.03
      }
    }
    const pose = () => {
      const joined = mode === "joined"
      for (const { group, layer, mine: last, at, turn: turned, falls } of cartons) {
        const to = last ? poseMine(turned) : poseFalling(falls, layer, turned)
        group.visible = mode !== "idle" && to.shown
        group.position.set(at.x, at.y + to.y, at.z)
        group.rotation.set(last && !joined ? -eye.y * 0.05 : 0, to.turn, to.lean)
      }
      const waiting = still ? 1 : clamp((clock - landed + 0.2) * 2)
      const taken = still ? 1 : clamp((clock - dropped) * 4)
      outline.opacity = joined ? waiting * (1 - taken) : waiting
      place.visible = mode !== "idle" && outline.opacity > 0
      load.rotation.y = -0.5 + turn * 0.2
      load.position.y = -shake * 0.02
    }
    const advance = (seconds: number) => {
      clock += seconds
      nudge *= Math.exp(-seconds * 5)
      shake *= Math.exp(-seconds * 8)
      if (mode === "joined" && !thumped && clock - dropped >= 0.3) {
        thumped = true
        shake = 1
      }
      // Once the pallet is full, it turns to face the visitor.
      const facing = mode === "joined" && clock - dropped > 0.45 ? 1 : 0
      turn += (facing - turn) * (1 - Math.exp(-seconds * 2.2))
      eye.x += (aim.x - eye.x) * (1 - Math.exp(-seconds * 4))
      eye.y += (aim.y - eye.y) * (1 - Math.exp(-seconds * 4))
    }

    // Frames the pallet where the page left room for it.
    const middle = new THREE.Vector3()
    const frame = () => {
      const { width, height, spot } = view
      const distance = 13
      const pitch = 0.31
      const yaw = eye.x * 0.16
      camera.aspect = width / height
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(((4.55 / 2 / distance) * height) / spot.tall))
      camera.position.set(
        Math.sin(yaw) * distance,
        Math.sin(pitch + eye.y * 0.05) * distance,
        Math.cos(yaw) * Math.cos(pitch) * distance
      )
      camera.lookAt(0, 1.7, 0)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      middle.set(0, 0, 0).project(camera)
      const { elements } = camera.projectionMatrix
      elements[8] += middle.x - ((spot.x / width) * 2 - 1)
      elements[9] += middle.y - (1 - (spot.floor / height) * 2)
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    }
    const show = (seconds: number) => {
      advance(seconds)
      pose()
      frame()
      draw(scene, camera)
    }
    const { wake, see, stop } = createLoop(
      show,
      () =>
        (mode === "waiting" && clock < landed + 4.5) ||
        (mode === "joined" && clock - dropped < 3.2) ||
        nudge > 0.02 ||
        Math.abs(aim.x - eye.x) + Math.abs(aim.y - eye.y) > 0.004,
      fail
    )
    // With reduced motion, one picture for each change.
    const refresh = () => {
      if (!still) {
        wake()
        return
      }
      try {
        show(0)
      } catch {
        fail()
      }
    }

    pose()
    await warmUp(renderer, scene, camera, signal)

    return {
      resize(width: number, height: number, spot: Spot) {
        Object.assign(view, { width: Math.max(1, width), height: Math.max(1, height), spot })
        size(view.width, view.height)
        refresh()
      },
      // Writes on the visitor's carton.
      address({ name, role }: Address) {
        if (addressed?.name === name && addressed.role === role) {
          return
        }
        if (addressed && addressed.name !== name) {
          nudge = 1
        }
        addressed = { name, role }
        const context = card.getContext("2d")
        if (!context) {
          return
        }
        const { width, height } = card
        const room = width - 104
        // Sets the largest type a line of words fits in, down to `least`.
        const fit = (text: string, weight: number, most: number, least: number) => {
          context.font = `${weight} ${most}px ${font}`
          const wide = context.measureText(text).width
          context.font = `${weight} ${Math.max(least, Math.min(most, (most * room) / wide))}px ${font}`
        }
        context.fillStyle = "#ffffff"
        context.fillRect(0, 0, width, height)
        context.fillStyle = ink
        context.letterSpacing = "-4px"
        fit(words.title, 600, 104, 40)
        context.fillText(words.title, 52, 142)
        context.letterSpacing = "0px"
        context.font = `500 56px ${font}`
        context.fillText(words.to, 52, 238)
        context.fillText(role, width - 52 - context.measureText(role).width, 238)
        const text = name || words.placeholder
        fit(text, 500, 78, 34)
        let shown = text
        while (context.measureText(shown).width > room) {
          shown = `${shown.slice(0, -2)}…`
        }
        context.fillStyle = name ? ink : "#6b6e73"
        context.fillText(shown, 52, 322)
        let seed = 91
        for (const letter of text) {
          seed = ((seed * 31 + (letter.codePointAt(0) ?? 0)) % 2_147_483_646) + 1
        }
        barcode(context, [52, 388, room, 258], { seed, unit: 3 })
        face.needsUpdate = true
        refresh()
      },
      // Lets the cartons fall, the first time enough of the pallet is on screen.
      start() {
        if (mode === "idle") {
          mode = "waiting"
          clock = 0
          wake()
        }
      },
      join() {
        // Joined before the pallet was ever in view, or before it had landed: skip to where it's waiting.
        clock = Math.max(clock, landed + 1)
        dropped = clock
        thumped = false
        mode = "joined"
        refresh()
      },
      // Shows how it ends up, without moving, for reduced motion.
      settle() {
        still = true
        mode = mode === "joined" ? "joined" : "waiting"
        refresh()
      },
      // Leans toward the pointer: x and y from -1 to 1.
      look(x: number, y: number) {
        aim.x = clamp(x, -1, 1)
        aim.y = clamp(y, -1, 1)
        wake()
      },
      see,
      dispose() {
        stop()
        dispose(renderer, scene)
      }
    }
  }
}
