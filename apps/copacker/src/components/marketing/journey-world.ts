import * as THREE from "three"
import { clamp, curve, ease, easeOut, hop, lerp, pop, smooth, span } from "./easing"
import { buildCargo, buildOrder } from "./journey-cargo"
import { buildGround, buildSea } from "./journey-ground"
import { createKit } from "./journey-kit"
import {
  buildCustoms,
  buildFactory,
  buildLine,
  buildWarehouses,
  customsFront,
  line,
  stations,
  yourDoor
} from "./journey-places"
import { type Bay, buildCranes, buildShip, buildTrucks, orderBay, otherBay, route } from "./journey-vehicles"
import { breathe, createRenderer, dispose, isHandheld, surroundings, warmUp } from "./scene-kit"

// The journey's world: a diorama of one purchase order's trip, from the supplier's factory through customs to Amazon
// and the seller's own warehouse, built from rounded blocks and played by the page's scroll. `frame` poses the whole
// scene for a point on the trip, 0 to 1, and a time for the idle motion (the water, the belt, the ship's bob). Nothing
// carries over from one frame to the next, so the trip scrubs both ways. The beats line up with the steps in ./journey.
//
// The ground runs along x: the supplier's side (x -25 to 0), the sea (0 to 34), then the destination (34 to 65). z runs
// toward the viewer, and y is up, with the ground at 0.

export type Place = "factory" | "fit" | "labels" | "packing" | "quay" | "ship" | "customs" | "fba"

export type World = {
  // Sizes the view, with the scene's subject placed at `focus`, a share of the width and height from the top left.
  resize: (width: number, height: number, focus: { x: number; y: number }) => void
  // Throws when the browser can't draw it after all.
  frame: (progress: number, time: number) => void
  // Where a place is on screen, in pixels from the top left.
  locate: (place: Place) => { x: number; y: number }
  dispose: () => void
}

// The beats of the trip, as points on it. ./journey's steps follow the same ones.
const beat = {
  order: [0.02, 0.08],
  lit: [0.07, 0.1],
  // The packing line: units out of the door with their FNSKU, suffocation and choking hazard labels on, a box formed and
  // right-sized round them, then sealed, given its carton and shipping labels, and stacked, and the rest of the order
  // after it.
  units: [0.105, 0.17],
  box: [0.17, 0.185],
  fit: [0.19, 0.21],
  seal: [0.21, 0.22],
  toLabeler: [0.22, 0.23],
  labels: [0.23, 0.24],
  toEnd: [0.24, 0.25],
  stack: [0.25, 0.265],
  rest: [0.265, 0.335],
  // The split: Amazon picks up its share, the forwarder the rest.
  forwarderLoad: [0.35, 0.39],
  amazonIn: [0.34, 0.38],
  amazonLoad: [0.38, 0.42],
  forwarderDrive: [0.4, 0.47],
  amazonDrive: [0.43, 0.47],
  chinaDrop: [0.47, 0.5],
  lift: [0.5, 0.56],
  sail: [0.57, 0.69],
  // At the other end the crane unloads both containers onto the forwarder's truck, which leaves the seller's at
  // customs and waits at the barrier. Once customs releases the order, FedEx loads the seller's cartons at the customs
  // dock, and the forwarder takes Amazon's container to FBA and drives off. FedEx follows, to the seller's warehouse.
  unloadFirst: [0.7, 0.73],
  unloadSecond: [0.73, 0.76],
  toCustoms: [0.765, 0.78],
  customsDrop: [0.782, 0.8],
  release: [0.805, 0.815],
  pickup: [0.818, 0.842],
  toFba: [0.82, 0.845],
  fbaDrop: [0.845, 0.865],
  away: [0.865, 0.89],
  fedexOut: [0.845, 0.865],
  toYours: [0.87, 0.915],
  yoursDrop: [0.92, 0.945]
} satisfies Record<string, [number, number]>

const during = (p: number, [from, to]: readonly [number, number]) => span(p, from, to)

// The camera's shots along the trip: what it looks at, and how much of the board's height it takes in.
const shots = [
  { at: 0, x: -18.5, z: -3.4, height: 18 },
  { at: 0.09, x: -19.5, z: -3, height: 15 },
  { at: 0.125, x: -19.8, z: -2.3, height: 10.7 },
  { at: 0.165, x: -18.95, z: -2.3, height: 10.1 },
  { at: 0.21, x: -18.45, z: -2.3, height: 10.1 },
  { at: 0.245, x: -17.7, z: -2.1, height: 10.4 },
  { at: 0.28, x: -17.8, z: -0.8, height: 12 },
  { at: 0.335, x: -18, z: 0, height: 17 },
  { at: 0.39, x: -16.5, z: 1, height: 19 },
  { at: 0.47, x: -9.5, z: 0, height: 20 },
  { at: 0.52, x: -2.5, z: 2.5, height: 17 },
  { at: 0.58, x: 4, z: 2.5, height: 16 },
  { at: 0.69, x: 30, z: 2.5, height: 18 },
  { at: 0.75, x: 37, z: 2, height: 16 },
  { at: 0.81, x: 42, z: 0, height: 15 },
  { at: 0.87, x: 48, z: 1.2, height: 17 },
  { at: 0.935, x: 57, z: 1.2, height: 17 },
  { at: 1, x: 20, z: 0.5, height: 36 }
]
const track = (key: "x" | "z" | "height") => curve(shots.map((shot) => [shot.at, shot[key]]))
const lookX = track("x")
const lookZ = track("z")
const lookHeight = track("height")
// The last shot takes in the whole board, which is about 92 wide as the camera sees it, with a margin.
const pullBack = [0.935, 1] as const
const board = 100

const amazonIn = route([
  [-28, 3],
  [-20.2, 3]
])
const amazonOut = route([
  [-20.2, 3],
  [-8, 3],
  [-8, -2.3]
])
const pickupRoute = route([
  [-14, 3],
  [-1.9, 3]
])
// The forwarder's truck at the other end: from under the crane to customs, on to FBA, then off the board.
const deliveryRoute = route([
  [40.3, 3],
  [69.5, 3]
])
const stops = { customs: 43.7 - 40.3, fba: 51.25 - 40.3 }
// FedEx's truck: out of the customs dock, onto the road, and along it to the seller's warehouse.
const fedexRoute = route([
  [43.4, 0.43],
  [43.4, 3],
  [60.3, 3]
])
// Where it waits for the road to clear: a little way along it, behind the forwarder's truck.
const onRoad = 3 - 0.43 + 1

// Where the purchase order goes in: just in front of the factory's door, at its middle.
const factoryDoor = new THREE.Vector3(-22.6, 1.217, -2.956)

// How far a door is up at p, which opens and closes over each pair of beats.
const opened = (p: number, up: [number, number], down: [number, number]) =>
  smooth(span(p, ...up)) * (1 - smooth(span(p, ...down)))

// A thing scaled to nothing is hidden, since three can't invert a matrix with no size.
const grow = (object: THREE.Object3D, size: number) => {
  object.scale.setScalar(Math.max(0.0001, size))
  object.visible = size > 0.001
}

function buildLights(scene: THREE.Scene) {
  scene.fog = new THREE.FogExp2(0xe9ecee, 0.0012)
  scene.environment = surroundings(["#ffffff", "#eef1f3", "#ffffff", "#c9ced2", "#aeb4b9"], [[253, 66, 73, 21]])
  scene.environmentIntensity = 0.39
  const rim = new THREE.DirectionalLight("#ffffff", 0.55)
  rim.position.set(-8, 7, -12)
  const sun = new THREE.DirectionalLight("#fff6ee", 2.35)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(isHandheld() ? 512 : 1024)
  sun.shadow.radius = 2
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  scene.add(rim, new THREE.HemisphereLight("#ffffff", "#d9dde0", 1.75), sun, sun.target)
  return sun
}

type View = { width: number; height: number; focus: { x: number; y: number } }

// Follows the trip from the front right and above, so the route reads left to right, swinging round to the side at sea.
// The sun follows the view, so its shadows stay sharp wherever the camera is.
function createCamera(sun: THREE.DirectionalLight) {
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 400)
  const from = new THREE.Vector3()
  const target = new THREE.Vector3()
  const follow = (p: number, view: View) => {
    const aspect = view.width / view.height
    const shot = lookHeight(p)
    const out = smooth(span(p, ...pullBack))
    // On a narrow screen, pull back far enough to keep the subject's width in view: a quarter more than the shot's
    // height, or the whole board at the end.
    const wide = p > pullBack[0] ? lerp(17 * 1.26, board, out) : shot * 1.26
    const height = Math.max(shot, wide / aspect)
    const width = height * aspect
    // The last shot takes in the whole board, centered.
    const centered = smooth(span(p, 0.945, 1))
    const focusX = lerp(view.focus.x, 0.5, centered)
    const focusY = lerp(view.focus.y, 0.5, centered)
    camera.left = -width * focusX
    camera.right = width * (1 - focusX)
    camera.top = height * focusY
    camera.bottom = -height * (1 - focusY)
    const ocean = opened(p, [0.54, 0.61], [0.67, 0.74])
    const pack = opened(p, [0.1, 0.14], [0.215, 0.28])
    from
      .set(
        0.49 + 0.18 * Math.sin(p * 10) - 1.26 * ocean - 0.28 * pack,
        0.965 + 0.146 * Math.cos(p * 13) + 0.37 * pack + 0.99 * ocean,
        1.32
      )
      .normalize()
    const voyage = opened(p, [0.525, 0.581], [0.681, 0.73])
    target.set(lerp(lookX(p), lerp(5.8, 28.3, smooth(during(p, beat.sail))), voyage), 0.6, lerp(lookZ(p), 3, voyage))
    camera.position.copy(target).addScaledVector(from, 80)
    camera.zoom = 1.19 - 0.185 * pack + 0.05 * ocean - 0.02 * smooth(span(p, 0.84, 0.88))
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()

    const reach = Math.max(width, height) * 0.75
    sun.position.set(target.x + 23, 24, target.z + 8)
    sun.target.position.copy(target)
    const shadow = sun.shadow.camera
    shadow.left = -reach
    shadow.right = reach
    shadow.top = reach
    shadow.bottom = -reach
    shadow.near = 1
    shadow.far = 80
    shadow.updateProjectionMatrix()
  }
  return { camera, from, target, follow }
}

// `words` are the ones painted into the world in the reader's language: what a purchase order is called, on its page,
// and customs' sign. Building pauses between its pieces, so the page stays quick to answer; it stops when `signal`
// aborts, and throws when the browser can't draw the world.
export async function createWorld(
  canvas: HTMLCanvasElement,
  words: { purchaseOrder: string; customs: string },
  signal: AbortSignal
): Promise<World> {
  // Phones and tablets get fewer pixels, so the world fits in their GPU's memory. It shows at a fixed size behind the
  // words, so it needs fewer than the screen has everywhere.
  const { renderer, draw, size } = createRenderer(
    canvas,
    isHandheld() ? { exposure: 1.05, pixels: 0.9e6, ratio: 1.6 } : { exposure: 1.05, pixels: 2.2e6, ratio: 1.5 }
  )
  const scene = new THREE.Scene()
  try {
    return await build()
  } catch (error) {
    dispose(renderer, scene)
    throw error
  }

  async function build() {
    const sun = buildLights(scene)
    const { camera, from, target, follow } = createCamera(sun)
    const view: View = { width: 1, height: 1, focus: { x: 0.5, y: 0.5 } }
    const kit = createKit(scene)
    await breathe(signal)
    buildGround(kit)
    const sea = buildSea(kit)
    await breathe(signal)
    const factory = buildFactory(kit)
    const packing = buildLine(kit)
    await breathe(signal)
    const warehouses = buildWarehouses(kit)
    const customs = buildCustoms(kit, words.customs)
    await breathe(signal)
    const cargo = buildCargo(kit)
    const purchaseOrder = buildOrder(kit, words.purchaseOrder)
    await breathe(signal)
    const trucks = buildTrucks(kit)
    const cranes = buildCranes(kit)
    const harbor = buildShip(kit)
    await breathe(signal)
    kit.batch()

    const { compose, order, pallets, parcels } = cargo
    const matrix = new THREE.Matrix4()
    const carrier = new THREE.Matrix4()
    const local = new THREE.Matrix4()
    const home = new THREE.Vector3()
    const slip = new THREE.Vector3()
    const square = new THREE.Quaternion()

    // The purchase order drifts down in front of the factory like a dropped sheet, turned to the viewer, then squares
    // up to the door, which rolls up to take it in and closes behind it; then the windows light up. It stays in front
    // of the building the whole way, clear of the roof and the belt.
    const sendOrder = (p: number) => {
      const taken = smooth(span(p, 0.076, 0.081))
      purchaseOrder.visible = taken < 1
      if (purchaseOrder.visible) {
        const away = smooth(span(p, 0.048, 0.077))
        const enter = 1 - smooth(span(p, 0.02, 0.029))
        const width = (camera.right - camera.left) / camera.zoom
        const height = (camera.top - camera.bottom) / camera.zoom
        const small = view.width < 550
        const side = Math.min(
          width * (small ? 0.42 : 0.322),
          height * (small ? 0.44 : 0.296),
          (width * 256) / view.width
        )
        slip.copy(target).addScaledVector(from, 21)
        slip.y += 1.23 + enter * 0.69
        purchaseOrder.position.lerpVectors(slip, factoryDoor, away)
        purchaseOrder.position.y += 0.4 * Math.sin(away * Math.PI)
        purchaseOrder.quaternion.copy(camera.quaternion).slerp(square, away)
        purchaseOrder.rotateZ((0.063 + 0.04 * enter - 0.34 * Math.sin(away * Math.PI)) * (1 - away))
        purchaseOrder.scale.setScalar(Math.max(0.0001, lerp(side * (1 - enter * 0.126), 0.61, away) * (1 - taken)))
      }
      factory.light(smooth(during(p, beat.lit)))
      factory.open(Math.max(opened(p, [0.058, 0.066], [0.081, 0.09]), opened(p, [0.1, 0.108], [0.128, 0.138])))
    }

    // Six units run down the line and are labeled, boxed and sealed, while the arm and the cart get to work.
    const pack = (p: number, time: number) => {
      packing.run(time)
      const groupX = lerp(line.from + 0.3, stations.fit, easeOut(during(p, beat.units)))
      const running = p >= beat.units[0] && p < beat.seal[1]
      cargo.showUnits(groupX, running)
      cargo.showSheets(p, time, groupX, camera)
      const forming = during(p, beat.box)
      cargo.showBox(
        forming > 0 && p < beat.seal[1],
        easeOut(forming),
        pop(during(p, beat.fit)),
        smooth(during(p, beat.seal))
      )

      const { stickers, fit, labels } = packing.gantries
      stickers.light(hop(span(groupX, stations.stickers - 0.5, stations.stickers + 0.5)))
      stickers.dip(hop(span(p, 0.107, 0.15)))
      fit.light(hop(during(p, beat.fit)))
      fit.dip(hop(span(p, 0.188, 0.219)))
      labels.light(hop(during(p, beat.labels)))
      labels.dip(hop(span(p, 0.227, 0.244)))

      const working = during(p, beat.rest)
      const swing =
        opened(p, [0.235, 0.252], [0.263, 0.277]) + Math.sin(working * 8 * Math.PI) * 0.35 * Math.sin(working * Math.PI)
      packing.swing(swing, Math.cos(swing * 2 * Math.PI) * Math.sin(Math.PI * clamp(swing)))
      packing.driveCart(smooth(span(p, 0.21, 0.37)), smooth(span(p, 0.24, 0.38)), smooth(span(p, 0.23, 0.345)))
    }

    // Where each pallet is, and how big: the first two go in Amazon's trailer, the other two in the forwarder's
    // container.
    const palletAt = (i: number, p: number, amazonX: number) => {
      const pallet = pallets[i]
      const [start, end] = i < 2 ? beat.amazonLoad : beat.forwarderLoad
      const half = (end - start) / 2
      const begins = i % 2 === 0 ? start : start + half
      const load = ease(span(p, begins, begins + half))
      const into = i < 2 ? amazonX - 2.3 + (i === 0 ? -1 : 1) : -14.6
      return {
        x: lerp(pallet?.x ?? 0, into, load),
        y: 0.9 * hop(load) + 0.5 * load,
        z: lerp(pallet?.z ?? 0, 3, load),
        size: 1 - load
      }
    }

    // The sealed box, now the order's first carton, gets its carton label and shipping label at the end of the line,
    // and goes onto the nearest pallet.
    const stackFirst = (p: number, slot: THREE.Vector3) => {
      const stack = during(p, beat.stack)
      if (stack <= 0) {
        const along = lerp(stations.fit, stations.labels, ease(during(p, beat.toLabeler)))
        compose(matrix, lerp(along, stations.end, ease(during(p, beat.toEnd))), line.top, line.z)
      } else if (stack < 1) {
        home.copy(slot).applyMatrix4(carrier)
        const k = easeOut(stack)
        compose(
          matrix,
          lerp(stations.end, home.x, k),
          lerp(line.top, home.y, k) + 1.2 * hop(k),
          lerp(line.z, home.z, k)
        )
      } else {
        matrix.multiplyMatrices(carrier, compose(local, slot.x, slot.y, slot.z))
      }
    }
    // The rest of the order follows it off the line.
    const stackNext = (fly: number, settle: number, slot: THREE.Vector3) => {
      if (fly < 1) {
        home.copy(slot).applyMatrix4(carrier)
        const k = easeOut(fly)
        const x = lerp(stations.end, home.x, k)
        const y = lerp(line.top, home.y, k) + 1.4 * hop(k)
        compose(matrix, x, y, lerp(line.z, home.z, k), (1 - k) * 0.8, 0.8 + 0.2 * k)
      } else {
        compose(local, slot.x, slot.y, slot.z, 0, 1, 1 - 0.1 * Math.sin(Math.PI * settle))
        matrix.multiplyMatrices(carrier, local)
      }
    }
    const stackOrder = (p: number, amazonX: number) => {
      for (const [i, { pallet, slot }] of order.entries()) {
        const spot = palletAt(pallet, p, amazonX)
        compose(carrier, spot.x, spot.y, spot.z, 0, spot.size)
        const flies = beat.rest[0] + ((i - 1) / (order.length - 1)) * (beat.rest[1] - beat.rest[0] - 0.012)
        const fly = span(p, flies, flies + 0.012)
        if (spot.size <= 0.001 || (i === 0 ? p < beat.seal[1] : fly <= 0)) {
          cargo.setCarton(i)
        } else if (i === 0) {
          stackFirst(p, slot)
          const [printed, shipped] = beat.labels
          cargo.setCarton(i, matrix, pop(span(p, printed, printed + 0.006)), pop(span(p, printed + 0.004, shipped)))
        } else {
          stackNext(fly, span(p, flies + 0.012, flies + 0.02), slot)
          cargo.setCarton(i, matrix)
        }
      }
      for (const [i, { mesh }] of pallets.entries()) {
        const spot = palletAt(i, p, amazonX)
        mesh.position.set(spot.x, spot.y, spot.z)
        grow(mesh, spot.size)
      }
    }

    const drive = (truck: THREE.Object3D, { x, z, heading }: { x: number; z: number; heading: number }) => {
      truck.position.set(x, 0.05, z)
      truck.rotation.y = heading
      truck.updateMatrixWorld()
    }
    const driveTrucks = (p: number) => {
      // Amazon's truck drives in from the edge of the board, takes the first two pallets, and turns up to Amazon's
      // warehouse in China.
      const arrive = amazonIn.at(amazonIn.length * ease(during(p, beat.amazonIn)))
      const leave = amazonOut.at(amazonOut.length * ease(during(p, beat.amazonDrive)))
      const amazonAt = p < beat.amazonDrive[0] ? arrive : leave
      drive(trucks.amazon, amazonAt)
      grow(trucks.amazon, span(amazonAt.x, -26.4, -24.6))
      warehouses.light("china", smooth(during(p, beat.chinaDrop)))
      stackOrder(p, arrive.x)

      // The forwarder takes the other two to the port in its container.
      drive(trucks.pickup, pickupRoute.at(pickupRoute.length * ease(during(p, beat.forwarderDrive))))

      // The forwarder's truck takes both containers from the crane, leaves the seller's at customs and waits at the
      // barrier. Once customs releases the order, it takes Amazon's container to FBA and drives off the board.
      const delivery = deliveryRoute.at(
        stops.customs * ease(during(p, beat.toCustoms)) +
          (stops.fba - stops.customs) * ease(during(p, beat.toFba)) +
          (deliveryRoute.length - stops.fba) * ease(during(p, beat.away))
      )
      grow(trucks.delivery, 1 - span(delivery.x, 62.5, 64.5))
      drive(trucks.delivery, delivery)

      // FedEx's truck waits at the customs dock while the seller's cartons go in, noses out behind the forwarder's
      // truck, and follows it along the road to the seller's warehouse.
      drive(
        trucks.fedex,
        fedexRoute.at(
          onRoad * ease(during(p, beat.fedexOut)) + (fedexRoute.length - onRoad) * ease(during(p, beat.toYours))
        )
      )
    }

    const onTruck = (truck: THREE.Object3D, x: number) => new THREE.Vector3(x, 0.56, 0).applyMatrix4(truck.matrixWorld)
    // A crane's lift: up, across and down.
    const swing = (start: THREE.Vector3, end: THREE.Vector3, t: number) => {
      const across = ease(span(t, 0.25, 0.75))
      const top = 4.7
      const y = t < 0.75 ? lerp(start.y, top, ease(span(t, 0, 0.25))) : lerp(top, end.y, ease(span(t, 0.75, 1)))
      return new THREE.Vector3(lerp(start.x, end.x, across), y, lerp(start.z, end.z, across))
    }
    // Off its truck, across the yard and in through a door at z, where it's gone from sight.
    const deliver = (load: THREE.Vector3, t: number, z: number) => {
      const lifted = lerp(load.y, 1.13, smooth(span(t, 0, 0.23)))
      load.y = lerp(lifted, 0.083, smooth(span(t, 0.72, 0.93)))
      load.z = lerp(load.z, z, smooth(span(t, 0.23, 0.72)))
      return 1 - smooth(span(t, 0.89, 1))
    }
    // One of the forwarder's containers from the ship's bay to the truck, then through a door.
    const land = (container: THREE.Object3D, bay: Bay, x: number, unload: number, drop: number, door: number) => {
      if (unload <= 0) {
        container.position.copy(harbor.aboard(bay))
        container.quaternion.copy(harbor.ship.quaternion)
        grow(container, 1)
        return
      }
      container.quaternion.identity()
      const bed = onTruck(trucks.delivery, x)
      if (unload < 1) {
        container.position.copy(swing(harbor.aboard(bay), bed, unload))
        grow(container, 1)
      } else {
        grow(container, deliver(bed, drop, door))
        container.position.copy(bed)
      }
    }
    const moveContainers = (p: number) => {
      const { ordered, other } = harbor
      const lift = during(p, beat.lift)
      const unloadOther = during(p, beat.unloadFirst)
      const unloadOrdered = during(p, beat.unloadSecond)
      if (lift < 1) {
        const bed = onTruck(trucks.pickup, -0.67)
        ordered.position.copy(lift > 0 ? swing(bed, harbor.aboard(orderBay), lift) : bed)
        ordered.quaternion.identity()
        grow(ordered, 1)
      } else {
        land(ordered, orderBay, -3.2, unloadOrdered, during(p, beat.customsDrop), customsFront + 0.644)
      }
      land(other, otherBay, -0.75, unloadOther, during(p, beat.fbaDrop), 1.84)

      if (lift > 0 && lift < 1) {
        cranes.out(ordered.position.x, ordered.position.y + 0.96)
      } else {
        cranes.out(lift <= 0 ? -2.4 : 4, 4.6)
      }
      const lowered = [
        { load: other, share: unloadOther },
        { load: ordered, share: unloadOrdered }
      ].find(({ share }) => share > 0 && share < 1)
      if (lowered) {
        cranes.home(lowered.load.position.x, lowered.load.position.y + 0.96)
      } else {
        cranes.home(unloadOther >= 1 ? 37.5 : 31, 4.6)
      }
      warehouses.light("fba", smooth(span(p, beat.fbaDrop[0] + 0.005, beat.fbaDrop[1] + 0.02)))
    }

    // Customs lets the order go. The seller's cartons hop out of customs into FedEx's truck, and out of it again into
    // the seller's warehouse.
    const clearCustoms = (p: number) => {
      customs.release(ease(during(p, beat.release)))
      customs.light(
        opened(p, [beat.customsDrop[0] + 0.01, beat.customsDrop[1]], [beat.pickup[1], beat.pickup[1] + 0.012])
      )
      warehouses.light("yours", smooth(span(p, beat.yoursDrop[0] + 0.005, beat.yoursDrop[1] + 0.01)))
      const bed = new THREE.Vector3(-0.98, 1.3, 0).applyMatrix4(trucks.fedex.matrixWorld)
      for (const [i, offset] of parcels.entries()) {
        const loads = beat.pickup[0] + i * 0.005
        const unloads = beat.yoursDrop[0] + i * 0.005
        const load = span(p, loads, loads + 0.009)
        const unload = span(p, unloads, unloads + 0.009)
        const k = unload > 0 ? unload : load
        if (k <= 0 || k >= 1) {
          cargo.setCarton(order.length + i)
          continue
        }
        const start = unload > 0 ? bed : { x: 40.5 + offset * 2, y: 0.06, z: customsFront + 0.2 }
        const end = unload > 0 ? { x: yourDoor.x + offset, y: 0.06, z: yourDoor.z - 0.1 } : bed
        compose(
          matrix,
          lerp(start.x, end.x, k),
          lerp(start.y, end.y, k) + 1.2 * hop(k),
          lerp(start.z, end.z, k),
          (1 - k) * 0.6,
          Math.max(0.0001, pop(span(k, 0, 0.2)) * (1 - smooth(span(k, 0.65, 1))))
        )
        cargo.setCarton(order.length + i, matrix)
      }
      cargo.cartonsMoved()
    }

    const pose = (progress: number, time: number) => {
      const p = clamp(progress)
      follow(p, view)
      sendOrder(p)
      pack(p, time)
      driveTrucks(p)
      const sail = smooth(during(p, beat.sail))
      harbor.sail(lerp(5.8, 28.3, sail), Math.sin(Math.PI * sail), time)
      moveContainers(p)
      clearCustoms(p)
      sea.move(time, harbor.ship.position.x + 0.2, harbor.ship.position.z, p > 0.28 && p < 0.86)
    }

    const places: Record<Place, readonly [number, number, number]> = {
      factory: [-19.5, 4.8, -5.4],
      fit: [stations.fit, 1.9, line.z],
      labels: [stations.labels, 1.9, line.z],
      packing: [-12.6, 3.4, 0.5],
      quay: [-1.8, 6.9, 3],
      ship: [0, 3.4, 3],
      customs: [41.8, 3.4, -4],
      fba: [50.5, 3.8, -1.2]
    }
    const point = new THREE.Vector3()

    pose(0, 0)
    await breathe(signal)
    await warmUp(renderer, scene, camera, signal)

    return {
      resize: (width: number, height: number, focus: View["focus"]) => {
        view.width = Math.max(1, width)
        view.height = Math.max(1, height)
        view.focus = focus
        size(view.width, view.height)
      },
      frame: (progress: number, time: number) => {
        pose(progress, time)
        draw(scene, camera)
      },
      locate: (place: Place) => {
        point.set(...places[place])
        if (place === "ship") {
          point.x = harbor.ship.position.x - 1
        }
        point.project(camera)
        return { x: ((point.x + 1) / 2) * view.width, y: ((1 - point.y) / 2) * view.height }
      },
      dispose: () => {
        dispose(renderer, scene)
      }
    }
  }
}
