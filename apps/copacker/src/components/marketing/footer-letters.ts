import * as THREE from "three"
import { clamp, ease, easeOut, lerp, span } from "./easing"
import { Body, gravity, step } from "./letter-physics"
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

// The name at the foot of the site (./footer-name): eight solid letters that fall into place beside an open carton.
// They can be picked up, thrown and packed; the carton closes itself once it holds them all.

// How many letters are in the carton, and, once it's closed, how long packing it took.
export type Tally = { packed: number; seconds?: number }

type Spot = { x: number; y: number; z: number }
type Letter = {
  index: number
  width: number
  body: Body
  mesh: THREE.Mesh
  // Its place in the word.
  home: { x: number; y: number }
  // Its place in the carton, once it has one.
  slot: number | null
  packed: boolean
  // How far it's lifted toward the viewer, 0 to 1, while it's held.
  lift: number
  flight: Flight | null
}
// On its way into the carton or out of it. `time` is below zero until it sets off.
type Flight = { into: boolean; time: number; from: Spot & { angle: number }; to: Spot }

const ink = "#17181a"
const kraft = "#d3a067"
const carton = { w: 2.05, h: 1.42, d: 1.5, thick: 0.035 }
const depth = 0.46
// A packed letter's size.
const small = 0.62

// Reads the outlines in an SVG path made of lines and arcs (./packed), a letter at a time from left to right, with
// their holes.
export function readLetters(path: string) {
  const outlines = path
    .split("Z")
    .filter(Boolean)
    .map((part) => {
      const outline = new THREE.Path()
      let x = 0
      let y = 0
      for (const [, command, list = ""] of part.matchAll(/([MLA])([^MLA]+)/g)) {
        const numbers = list
          .trim()
          .split(/[\s,]+/)
          .map(Number)
        const each = command === "A" ? 7 : 2
        for (let i = 0; i < numbers.length; i += each) {
          const [toX = 0, toY = 0] = numbers.slice(i + each - 2, i + each)
          if (command === "A") {
            const radius = numbers[i] ?? 0
            const clockwise = numbers[i + 4] === 1
            const across = Math.hypot(toX - x, toY - y)
            const rise = Math.sqrt(Math.max(0, radius ** 2 - across ** 2 / 4)) * (clockwise ? 1 : -1)
            const middleX = (x + toX) / 2 - (rise * (toY - y)) / across
            const middleY = (y + toY) / 2 + (rise * (toX - x)) / across
            outline.absarc(
              middleX,
              middleY,
              radius,
              Math.atan2(y - middleY, x - middleX),
              Math.atan2(toY - middleY, toX - middleX),
              !clockwise
            )
          } else if (command === "M" && i === 0) {
            outline.moveTo(toX, toY)
          } else {
            outline.lineTo(toX, toY)
          }
          x = toX
          y = toY
        }
      }
      const points = outline.getPoints(7)
      const box = new THREE.Box2().setFromPoints(points)
      return { points, box }
    })
  const whole = outlines.filter(({ box }) => !outlines.some((other) => other.box !== box && other.box.containsBox(box)))
  return whole
    .map((letter) => ({
      ...letter,
      holes: outlines.filter(({ box }) => box !== letter.box && letter.box.containsBox(box)).map(({ points }) => points)
    }))
    .sort((a, b) => a.box.min.x - b.box.min.x)
}

function solid<M extends THREE.Material | THREE.Material[]>(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: M
) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function buildLetters(scene: THREE.Scene, wordmark: string): Letter[] {
  const face = new THREE.MeshStandardMaterial({ color: "#e85a30", roughness: 0.46 })
  return readLetters(wordmark).map(({ points, holes, box }, index) => {
    const width = (box.max.x - box.min.x) / 100
    const middle = (box.min.x + box.max.x) / 2
    const place = (outline: THREE.Vector2[]) =>
      outline.map(({ x, y }) => new THREE.Vector2((x - middle) / 100, (50 - y) / 100))
    const shape = new THREE.Shape(place(points))
    shape.holes = holes.map((hole) => new THREE.Path(place(hole)))
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: depth - 0.06,
      bevelThickness: 0.03,
      bevelSize: 0.022,
      bevelOffset: -0.022,
      bevelSegments: 3,
      curveSegments: 6
    })
    geometry.translate(0, 0, -(depth - 0.06) / 2)
    return {
      index,
      width,
      body: new Body(width / 2, 0.5),
      mesh: solid(scene, geometry, face),
      home: { x: 0, y: 0.5 },
      slot: null,
      packed: false,
      lift: 0,
      flight: null
    }
  })
}

// The open carton, with the mark on its front and a label on its side. `pose` closes it: 0 is open, 1 is taped shut and
// turned to the viewer.
function buildCarton(scene: THREE.Scene, mark: string, font: string) {
  const random = createRandom(29)
  const { w, h, d, thick } = carton
  const group = new THREE.Group()
  scene.add(group)
  const plain = new THREE.MeshStandardMaterial({
    map: drawn(512, 512, (context, width, height) => cardboard(context, width, height, kraft, random), 8),
    roughness: 0.88
  })
  const inner = new THREE.MeshStandardMaterial({ color: "#b98850", roughness: 0.95 })
  const printed = new THREE.MeshStandardMaterial({
    roughness: 0.88,
    map: drawn(
      1024,
      710,
      (context, width, height) => {
        cardboard(context, width, height, kraft, random)
        const scale = (height * 0.7) / 300
        context.translate((width - 300 * scale) / 2, height * 0.15)
        context.scale(scale, scale)
        context.fillStyle = "#1d1a17"
        context.fill(new Path2D(mark), "evenodd")
      },
      8
    )
  })
  const wall = (width: number, x: number, z: number, turn: number, outer: THREE.Material) => {
    const side = new THREE.Group()
    side.position.set(x, h / 2, z)
    side.rotation.y = turn
    solid(side, new THREE.BoxGeometry(width, h, thick), [plain, plain, plain, plain, outer, inner])
    group.add(side)
    return side
  }
  wall(w, 0, d / 2, 0, printed)
  wall(w, 0, -d / 2, Math.PI, plain)
  const right = wall(d, w / 2, 0, Math.PI / 2, plain)
  wall(d, -w / 2, 0, -Math.PI / 2, plain)
  solid(group, new THREE.BoxGeometry(w, thick, d), inner).position.y = 0.02
  const label = drawn(
    600,
    420,
    (context) => {
      context.fillStyle = "#fffdf9"
      context.fillRect(0, 0, 600, 420)
      context.fillStyle = ink
      context.font = `600 74px ${font}`
      context.fillText("Copacker", 36, 96)
      context.font = `500 34px ${font}`
      context.fillText("Carton 1 of 1", 36, 152)
      context.fillText("8 letters", 36, 196)
      barcode(context, [36, 238, 520, 146], { unit: 3 })
    },
    8
  )
  const tag = solid(
    right,
    new THREE.PlaneGeometry(0.93, 0.65),
    new THREE.MeshStandardMaterial({ map: label, roughness: 0.6 })
  )
  tag.position.set(0, 0.06, thick / 2 + 0.004)
  tag.castShadow = false

  // A flap hinged on the rim: at 0 it's closed flat, and it opens outward from there.
  const flap = (width: number, length: number, x: number, z: number, turn: number, y = 0) => {
    const hinge = new THREE.Group()
    const arm = new THREE.Group()
    hinge.position.set(x, h + y, z)
    hinge.rotation.y = turn
    solid(arm, new THREE.BoxGeometry(width, thick * 0.8, length), plain).position.z = -length / 2
    hinge.add(arm)
    group.add(hinge)
    return arm
  }
  const sides = [flap(d - 0.05, w * 0.36, -w / 2, 0, -Math.PI / 2), flap(d - 0.05, w * 0.36, w / 2, 0, Math.PI / 2)]
  const lids = [flap(w, d / 2, 0, d / 2, 0, 0.03), flap(w, d / 2, 0, -d / 2, Math.PI, 0.03)]
  const tape = new THREE.MeshStandardMaterial({ color: "#ff6f4a", roughness: 0.4 })
  const over = solid(group, new THREE.BoxGeometry(w + 0.02, 0.012, 0.24), tape)
  over.position.y = h + 0.053
  const near = solid(group, new THREE.BoxGeometry(0.012, 0.42, 0.24), tape)
  near.position.set(w / 2 + 0.024, h - 0.16, 0)
  const far = solid(group, new THREE.BoxGeometry(0.012, 0.42, 0.24), tape)
  far.position.set(-w / 2 - 0.024, h - 0.16, 0)

  return {
    group,
    pose(closed: number, wobble: number, jump: number) {
      const during = (from: number, to: number) => ease(span(closed, from, to))
      for (const arm of sides) {
        arm.rotation.x = 1.84 * (1 - during(0, 0.2)) + 0.001
      }
      for (const arm of lids) {
        arm.rotation.x = 2.25 * (1 - during(0.13, 0.36))
      }
      const taped = during(0.38, 0.58)
      far.visible = taped > 0
      over.visible = taped > 0.12
      near.visible = taped > 0.86
      const run = span(taped, 0.12, 0.86)
      over.scale.x = Math.max(0.001, run)
      over.position.x = -(w / 2) * (1 - run)
      group.rotation.y = -0.52 * during(0.6, 1)
      group.scale.set(1 + wobble, 1 - wobble, 1 + wobble)
      group.position.y = jump
    }
  }
}

function buildLights(scene: THREE.Scene) {
  scene.environment = surroundings(
    ["#ffffff", "#f3f5f6", "#d5dade", "#b6bcc1"],
    [
      [60, 24, 150, 60],
      [300, 40, 90, 44]
    ]
  )
  scene.environmentIntensity = 0.55
  const sun = new THREE.DirectionalLight("#fff8f0", 2.5)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(isHandheld() ? 1024 : 2048)
  sun.shadow.radius = 7
  sun.shadow.bias = -0.0003
  sun.shadow.normalBias = 0.02
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 40).rotateX(-Math.PI / 2),
    new THREE.ShadowMaterial({ color: ink, opacity: 0.24 })
  )
  floor.receiveShadow = true
  scene.add(new THREE.HemisphereLight("#ffffff", "#e3d3c8", 1.15), sun, sun.target, floor)
  return sun
}

// `mark` is printed on the carton, from a 300 by 300 path. `onTally` hears each time a letter goes in, and again when
// the carton is unpacked.
export async function createLetters(
  canvas: HTMLCanvasElement,
  { wordmark, mark, onTally }: { wordmark: string; mark: string; onTally: (tally: Tally) => void },
  signal: AbortSignal,
  fail: () => void
) {
  const { renderer, draw, size } = createRenderer(canvas, { exposure: 1, pixels: isHandheld() ? 1.2e6 : 3.4e6 })
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200)
  const events = new AbortController()
  try {
    return await build()
  } catch (error) {
    dispose(renderer, scene)
    throw error
  }

  async function build() {
    const sun = buildLights(scene)
    await breathe(signal)
    const letters = buildLetters(scene, wordmark)
    await breathe(signal)
    const box = buildCarton(scene, mark, getComputedStyle(document.body).fontFamily || "sans-serif")

    // The floor, the edges of the view, and the carton's sides and bottom.
    const floor = new Body(60, 1, true)
    const leftEdge = new Body(1, 60, true)
    const rightEdge = new Body(1, 60, true)
    const leftWall = new Body(0.05, carton.h / 2, true)
    const rightWall = new Body(0.05, carton.h / 2, true)
    const bottom = new Body(carton.w / 2, 0.04, true)
    const bodies = [...letters.map((letter) => letter.body), floor, leftEdge, rightEdge, leftWall, rightWall, bottom]
    floor.place(0, -1)

    // `slim` stacks the word in two rows. `board` is how much of the scene the view is wide, `boxX` the carton's middle,
    // and `base` the floor's height in pixels.
    const view = { width: 1, height: 1, slim: false, board: 10.6, boxX: 3.4, base: 60 }
    let mode: "waiting" | "loose" | "sealed" = "waiting"
    let still = false
    let clock = 0
    // When someone first touched a letter. Until then, each leans toward its place in the word.
    let began: number | null = null
    let closed = 0
    // How close the view is to the packed carton, 0 to 1.
    let look = 0
    let wobble = 0
    let held: { letter: Letter; x: number; y: number } | null = null
    const eye = { x: 0, y: 0 }
    // Where the pointer is: across the view from -1 to 1, and on the letters' own plane.
    const aim = { x: 0, y: 0 }
    const hand = { x: 0, y: 0 }

    const inCarton = (slot: number): Spot => ({
      x: view.boxX + (slot % 3) * 0.62 - 0.62,
      y: 0.36,
      z: Math.floor(slot / 3) * 0.46 - 0.46
    })
    const tell = (seconds?: number) => {
      onTally({ packed: letters.filter((letter) => letter.packed).length, seconds })
    }

    // Spells the word, with the carton to the right of it.
    const lay = () => {
      const gap = 0.1
      const { slim } = view
      const rows = slim ? [letters.slice(2), letters.slice(0, 2)] : [letters]
      const wide = Math.max(...rows.map((row) => row.reduce((total, { width }) => total + width + gap, -gap)))
      const start = -(wide + carton.w + (slim ? 0.38 : 0.95)) / 2
      view.boxX = start + wide + carton.w / 2 + (slim ? 0.38 : 0.72)
      view.board = wide + carton.w + (slim ? 1.7 : 2.3)
      for (const [i, row] of rows.entries()) {
        let x = start
        for (const letter of row) {
          letter.home = { x: x + letter.width / 2, y: 0.5 + i * 1.02 }
          x += letter.width + gap
        }
      }
      box.group.position.x = view.boxX
      leftEdge.place(-view.board / 2 - 1.02, 30)
      rightEdge.place(view.board / 2 + 1.02, 30)
      leftWall.place(view.boxX - carton.w / 2, carton.h / 2)
      rightWall.place(view.boxX + carton.w / 2, carton.h / 2)
      bottom.place(view.boxX, 0.04)
    }

    const pack = (letter: Letter) => {
      const { body } = letter
      letter.slot = letters.filter((other) => other.slot !== null).length
      body.off = true
      if (held?.letter === letter) {
        held = null
      }
      const from = { x: body.x, y: body.y, z: 0, angle: body.angle }
      letter.flight = { into: true, time: 0, from, to: inCarton(letter.slot) }
    }
    const land = (letter: Letter) => {
      const { body, flight } = letter
      letter.flight = null
      body.stop()
      if (!flight?.into) {
        body.off = false
        body.place(letter.home.x, letter.home.y + 0.5)
        return
      }
      letter.packed = true
      began ??= clock
      wobble = Math.max(wobble, 0.45)
      if (letters.every((other) => other.packed)) {
        mode = "sealed"
        tell(Math.max(1, Math.round(clock - began)))
      } else {
        tell()
      }
    }

    // Keeps each letter near its place in the word until someone joins in, and pulls the one that's held to the hand.
    const steer = (seconds: number) => {
      if (began === null) {
        for (const { body, home } of letters) {
          if (!body.off) {
            body.vx += ((home.x - body.x) * 70 - body.vx * 9) * seconds
            body.spin += (-body.angle * 150 - body.spin * 14) * seconds
          }
        }
      }
      if (held) {
        const { body } = held.letter
        const cos = Math.cos(body.angle)
        const sin = Math.sin(body.angle)
        const gripX = cos * held.x - sin * held.y
        const gripY = sin * held.x + cos * held.y
        const x = body.x + gripX
        const y = body.y + gripY
        const heft = 0.32 / (body.give + body.giveTurning * (gripX ** 2 + gripY ** 2))
        body.push(
          heft * (clamp((hand.x - x) * 24, -30, 30) - (body.vx - body.spin * gripY)),
          heft * (clamp((hand.y - y) * 24, -30, 30) - (body.vy + body.spin * gripX)) +
            ((-gravity * seconds) / body.give) * 0.9,
          x,
          y
        )
        body.spin *= 1 - 7 * seconds
      }
    }

    // Where a letter is on its way in or out of the carton: how deep, and how big.
    const fly = ({ body }: Letter, { into, time, from, to }: Flight) => {
      if (into) {
        const t = clamp(time / 0.42)
        const across = easeOut(t)
        body.x = lerp(from.x, to.x, across)
        body.y = lerp(from.y, to.y, t * t)
        body.angle = lerp(from.angle, 0, across)
        return { z: lerp(0, to.z, across), size: lerp(1, small, across) }
      }
      const t = clamp(time / 0.8)
      const across = ease(span(t, 0.22, 1))
      const arc = Math.sin(across * Math.PI)
      body.x = lerp(from.x, to.x, across)
      body.y = lerp(lerp(from.y, carton.h + 1.15, easeOut(span(t, 0, 0.38))), to.y, across) + arc * 0.9
      body.angle = arc * -0.5
      return { z: lerp(from.z, 0, across), size: lerp(small, 1, across) }
    }
    const place = (letter: Letter, seconds: number) => {
      const { body, mesh, slot } = letter
      let at = letter.packed && slot !== null ? { z: inCarton(slot).z, size: small } : { z: 0, size: 1 }
      if (letter.flight) {
        letter.flight.time += seconds
        at = fly(letter, letter.flight)
        if (letter.flight.time >= (letter.flight.into ? 0.42 : 0.8)) {
          land(letter)
        }
      } else if (
        mode === "loose" &&
        !letter.packed &&
        body.y < carton.h + 0.1 &&
        Math.abs(body.x - view.boxX) < carton.w / 2 - 0.12
      ) {
        pack(letter)
      }
      letter.lift += ((held?.letter === letter ? 1 : 0) - letter.lift) * (1 - Math.exp(-seconds * 14))
      mesh.position.set(body.x, body.y, at.z + letter.lift * 0.55)
      mesh.rotation.set(
        letter.lift * clamp(body.vy * -0.02, -0.35, 0.35),
        letter.lift * clamp(body.vx * 0.03, -0.5, 0.5),
        body.angle,
        "YXZ"
      )
      mesh.scale.setScalar(at.size)
      // Out of sight before they fall, and once the carton is closed over them.
      mesh.visible = mode !== "waiting" && (!letter.packed || closed < 0.4)
    }

    const advance = (seconds: number) => {
      clock += seconds
      if (mode !== "waiting") {
        for (let i = 0; i < 10; i++) {
          step(bodies, seconds / 10, () => steer(seconds / 10))
        }
      }
      for (const letter of letters) {
        place(letter, seconds)
      }
      // The carton closes, is taped, hops, then turns to the viewer as the view moves in on it.
      const before = closed
      closed = mode === "sealed" ? Math.min(1, closed + seconds / 2.3) : Math.max(0, closed - seconds / 1.1)
      const near = mode === "sealed" ? span(closed, 0.3, 1) : 0
      look += clamp(near - look, -seconds / 0.9, seconds / 1.1)
      if (before < 0.62 && closed >= 0.62) {
        wobble = 1
      }
      wobble *= Math.exp(-seconds * 6.5)
      box.pose(
        closed,
        Math.sin(clock * 26) * wobble * 0.035,
        mode === "sealed" ? Math.sin(Math.PI * span(closed, 0.62, 0.84)) * 0.55 : 0
      )
      eye.x += (aim.x - eye.x) * (1 - Math.exp(-seconds * 4))
      eye.y += (aim.y - eye.y) * (1 - Math.exp(-seconds * 4))
    }

    const ground = new THREE.Vector3()
    const frame = () => {
      const { width, height, slim, board, boxX, base } = view
      const k = ease(look)
      const aside = slim ? 0 : 0.233
      const near = slim ? Math.max(5.2, width / 72) : Math.max(8.6, (3.5 * width) / height)
      const wide = lerp(board, near, k)
      const x = lerp(0, boxX - aside * near, k)
      const half = Math.tan(THREE.MathUtils.degToRad(19))
      const distance = wide / 2 / half
      const pitch = lerp(0.2, 0.3, k)
      camera.aspect = width / height
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(half / camera.aspect))
      camera.position.set(x + eye.x * wide * 0.1, Math.sin(pitch) * distance + eye.y * 0.5, Math.cos(pitch) * distance)
      camera.lookAt(x, 0.4, 0)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      // Holds the floor at the same height from the bottom, whatever the view's shape.
      ground.set(x, 0, 0).project(camera)
      const raised = base + (slim ? 8 : height * 0.06)
      camera.projectionMatrix.elements[9] += ground.y + 1 - (2 * lerp(base, raised, k)) / height
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()

      sun.position.set(x - 5, 9.5, 7.5)
      sun.target.position.set(x, 0.5, 0)
      const reach = wide / 2 + 2.5
      Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: 9, bottom: -7, near: 0.5, far: 40 })
      sun.shadow.camera.updateProjectionMatrix()
    }
    const show = (seconds: number) => {
      advance(seconds)
      frame()
      draw(scene, camera)
    }
    const { wake, see, stop } = createLoop(
      show,
      () =>
        held !== null ||
        closed !== (mode === "sealed" ? 1 : 0) ||
        (look > 0 && look < 1) ||
        wobble > 0.01 ||
        letters.some(
          ({ flight, packed, body }) => flight || (!packed && Math.hypot(body.vx, body.vy) + Math.abs(body.spin) > 0.06)
        ) ||
        Math.abs(aim.x - eye.x) + Math.abs(aim.y - eye.y) > 0.004,
      fail
    )

    // The word as it's meant to be read, at rest.
    const spell = () => {
      mode = "loose"
      for (const { body, home } of letters) {
        body.place(home.x, home.y)
      }
      for (const letter of letters) {
        place(letter, 0)
      }
      frame()
      try {
        draw(scene, camera)
      } catch {
        fail()
      }
    }

    const ray = new THREE.Raycaster()
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.2)
    const point = new THREE.Vector3()
    const track = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
      const { left, top, width, height } = canvas.getBoundingClientRect()
      const x = ((clientX - left) / width) * 2 - 1
      const y = 1 - ((clientY - top) / height) * 2
      if (!isHandheld()) {
        aim.x = x
        aim.y = y
      }
      ray.setFromCamera(new THREE.Vector2(x, y), camera)
      if (ray.ray.intersectPlane(plane, point)) {
        hand.x = clamp(point.x, -view.board / 2 + 0.2, view.board / 2 - 0.2)
        hand.y = Math.max(0.1, point.y)
      }
    }
    // The letter under the pointer. The holes in one count as part of it, so it can be picked up by its middle.
    const under = () => {
      const loose = letters.filter((letter) => !letter.packed && !letter.flight)
      const [hit] = ray.intersectObjects(
        loose.map((letter) => letter.mesh),
        false
      )
      return loose.find((letter) => (hit ? letter.mesh === hit.object : letter.body.covers(point.x, point.y)))
    }
    const playing = () => mode === "loose" && !still
    const release = () => {
      held = null
      canvas.style.cursor = ""
    }
    const on = <K extends keyof HTMLElementEventMap>(type: K, listener: (event: HTMLElementEventMap[K]) => void) =>
      canvas.addEventListener(type, listener, { signal: events.signal, passive: false })

    on("pointerdown", (event) => {
      if (!playing() || (event.pointerType === "mouse" && event.button !== 0)) {
        return
      }
      track(event)
      const letter = under()
      if (letter) {
        const { body } = letter
        const cos = Math.cos(body.angle)
        const sin = Math.sin(body.angle)
        const dx = hand.x - body.x
        const dy = hand.y - body.y
        held = { letter, x: cos * dx + sin * dy, y: cos * dy - sin * dx }
        began ??= clock
        canvas.style.cursor = "grabbing"
        canvas.setPointerCapture(event.pointerId)
        wake()
      }
    })
    // Dragging a letter doesn't select the page's text.
    on("mousedown", (event) => {
      if (held) {
        event.preventDefault()
      }
    })
    let moved = 0
    on("pointermove", (event) => {
      if (still) {
        return
      }
      const { x, y } = hand
      track(event)
      const seconds = Math.max(8, event.timeStamp - moved) / 1000
      moved = event.timeStamp
      if (!held && playing() && event.pointerType === "mouse") {
        const letter = under()
        canvas.style.cursor = letter ? "grab" : ""
        // A quick mouse barges through them.
        const vx = clamp((hand.x - x) / seconds, -14, 14)
        const vy = clamp((hand.y - y) / seconds, -9, 9)
        if (letter && seconds < 0.1 && Math.abs(vx) + Math.abs(vy) > 2.5) {
          const { body } = letter
          began ??= clock
          body.push(
            (vx * 0.1) / body.give,
            (Math.max(0, vy) * 0.1 + Math.abs(vx) * 0.022) / body.give,
            lerp(body.x, hand.x, 0.5),
            lerp(body.y, hand.y, 0.5)
          )
        }
      }
      wake()
    })
    on("pointerup", release)
    on("pointercancel", release)
    on("pointerleave", () => {
      if (!held) {
        aim.x = 0
        aim.y = 0
        canvas.style.cursor = ""
        wake()
      }
    })
    // A finger on a letter drags it; a finger anywhere else still scrolls the page.
    on("touchstart", (event) => {
      const [finger] = event.touches
      if (playing() && finger) {
        track(finger)
        if (under()) {
          event.preventDefault()
        }
      }
    })

    // Lowest first, so the ones above land on them.
    const fromTheFloor = () => letters.toSorted((a, b) => a.home.y - b.home.y || a.index - b.index)

    lay()
    advance(0)
    frame()
    await breathe(signal)
    await warmUp(renderer, scene, camera, signal)

    return {
      // Sizes the view, with the floor `base` pixels from its bottom.
      resize(width: number, height: number, base: number) {
        const slim = width < 700
        const turned = slim !== view.slim
        Object.assign(view, { width: Math.max(1, width), height: Math.max(1, height), slim, base })
        lay()
        size(view.width, view.height)
        for (const { body, home, slot, packed } of letters) {
          if (packed && slot !== null) {
            body.x = inCarton(slot).x
          } else if (turned && mode !== "waiting") {
            body.place(home.x, home.y)
          }
        }
        if (still) {
          spell()
        } else {
          wake()
        }
      },
      // Lets the letters fall into place, the first time enough of the name is on screen.
      start() {
        if (mode !== "waiting") {
          return
        }
        mode = "loose"
        for (const [i, { body, home }] of fromTheFloor().entries()) {
          body.place(home.x, home.y + 5 + i * 0.95, i % 2 ? 0.14 : -0.14)
        }
        wake()
      },
      // Spells the name without moving, for reduced motion.
      settle() {
        still = true
        spell()
      },
      // Opens the packed carton, and puts the letters back in the word.
      unpack() {
        if (mode !== "sealed") {
          return
        }
        mode = "loose"
        began = null
        for (const [i, letter] of fromTheFloor().entries()) {
          const { slot, home } = letter
          letter.flight = {
            into: false,
            time: -0.75 - i * 0.11,
            from: { ...inCarton(slot ?? 0), angle: 0 },
            to: { x: home.x, y: home.y + 0.5, z: 0 }
          }
          letter.slot = null
          letter.packed = false
        }
        tell()
        wake()
      },
      see,
      dispose() {
        stop()
        events.abort()
        dispose(renderer, scene)
      }
    }
  }
}
