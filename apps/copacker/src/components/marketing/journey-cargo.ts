import * as THREE from "three"
import { hop, lerp, pop, smooth, span } from "./easing"
import { type Kit, palette } from "./journey-kit"
import { line, stations } from "./journey-places"
import { barcode, drawn } from "./scene-kit"

// What the journey's world moves (./journey-world): the purchase order, the bottles it's for, their labels, the box
// that forms round them, and the cartons on their pallets.

type Draw = CanvasRenderingContext2D
type Span = [number, number]

// The labels are drawn with their real words, so the close-up can be read. They're in English, as they're printed.
function createLabels(font: string) {
  const sheet = (width: number, height: number, draw: (context: Draw) => void) =>
    drawn(width, height, (context) => {
      context.fillStyle = "#ffffff"
      context.fillRect(0, 0, width, height)
      draw(context)
    })
  const warning = (paper: string, rim: string, title: string[], lines: string[]) =>
    drawn(576, 384, (context) => {
      context.fillStyle = rim
      context.fillRect(0, 0, 576, 384)
      context.fillStyle = paper
      context.fillRect(16, 16, 544, 352)
      context.fillStyle = palette.ink
      context.beginPath()
      context.moveTo(108, 40)
      context.lineTo(180, 166)
      context.lineTo(36, 166)
      context.closePath()
      context.fill()
      context.fillStyle = paper
      context.fillRect(101, 80, 14, 46)
      context.fillRect(101, 136, 14, 14)
      context.fillStyle = palette.ink
      context.font = `800 62px ${font}`
      for (const [i, text] of title.entries()) {
        context.fillText(text, 204, 94 + i * 64, 336)
      }
      context.font = `600 42px ${font}`
      for (const [i, text] of lines.entries()) {
        context.fillText(text, 38, 236 + i * 52, 500)
      }
    })
  return {
    fnsku: sheet(384, 296, (context) => {
      barcode(context, [30, 28, 324, 130])
      context.font = "500 38px monospace"
      context.fillText("X0045TQ7LP", 78, 204, 230)
      context.font = `500 34px ${font}`
      context.fillText("Ridge bottle, orange", 30, 262, 324)
    }),
    suffocation: warning(
      "#fcd34d",
      "#fcd34d",
      ["SUFFOCATION", "WARNING"],
      ["Keep this plastic bag away", "from babies and children to", "avoid danger of suffocation."]
    ),
    choking: warning(
      "#ffffff",
      palette.ink,
      ["CHOKING", "HAZARD"],
      ["WARNING: Small parts.", "Not for children", "under 3 years."]
    ),
    carton: sheet(256, 176, (context) => {
      barcode(context, [22, 22, 210, 84])
      context.fillRect(22, 124, 150, 12)
      context.fillRect(22, 146, 96, 10)
    }),
    // The carton's label again, large enough to read.
    cartonLarge: sheet(576, 384, (context) => {
      context.fillStyle = palette.ink
      context.font = `800 108px ${font}`
      context.fillText("FBA", 34, 118)
      context.font = `500 38px ${font}`
      context.textAlign = "right"
      context.fillText("PO-1048", 542, 72)
      context.fillText("Carton 1 of 75", 542, 118)
      context.textAlign = "left"
      barcode(context, [34, 158, 508, 134])
      context.font = "500 36px monospace"
      context.fillText("FBA18ABCD123U000001", 82, 346, 412)
    }),
    // Sender and address lines, a big barcode, and the shipment's number in bold.
    shipping: sheet(192, 288, (context) => {
      context.strokeStyle = palette.ink
      context.lineWidth = 4
      context.strokeRect(6, 6, 180, 276)
      context.fillStyle = palette.ink
      context.fillRect(18, 20, 90, 9)
      context.fillRect(18, 36, 70, 9)
      context.fillRect(126, 18, 50, 34)
      context.fillRect(18, 66, 150, 12)
      context.fillRect(18, 86, 120, 12)
      barcode(context, [18, 116, 156, 96])
      context.fillRect(18, 226, 156, 18)
      context.fillRect(18, 254, 96, 10)
    })
  }
}

const printed = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, roughness: 0.6 })

// The purchase order's page, curled a little like paper. `name` is what a purchase order is called in the reader's
// language, and shrinks to fit the page.
export function buildOrder({ put }: Kit, name: string) {
  const geometry = new THREE.PlaneGeometry(1, 1.25, 18, 2)
  const { position } = geometry.attributes
  if (position) {
    for (let i = 0; i < position.count; i++) {
      position.setZ(i, -0.12 * position.getX(i) ** 2)
    }
  }
  const map = drawn(960, 1200, (context) => {
    const print = (text: string, x: number, y: number, size: number, weight = 600, color: string = palette.ink) => {
      context.fillStyle = color
      context.font = `${weight} ${size}px Arial, sans-serif`
      context.fillText(text, x, y, 824)
    }
    const rule = (y: number) => {
      context.fillStyle = "#cfd3d6"
      context.fillRect(60, y, 840, 4)
    }
    context.fillStyle = "#fffdf8"
    context.fillRect(0, 0, 960, 1200)
    context.fillStyle = palette.orange
    context.fillRect(0, 0, 960, 30)
    print(name, 60, 158, 112, 700)
    print("PO-1048", 62, 248, 67, 600, "#c43e19")
    print("SEP 2", 747, 243, 42)
    rule(302)
    print("BUYER", 62, 381, 33, 600, "#6b6f74")
    print("Harbor Goods", 62, 449, 59)
    print("SUPPLIER", 62, 536, 33, 600, "#6b6f74")
    print("Lotus Manufacturing", 62, 604, 56)
    context.fillStyle = palette.ink
    context.fillRect(60, 663, 840, 83)
    print("Item", 90, 720, 43, 600, "#f7f7ef")
    print("Qty", 690, 720, 43, 600, "#f7f7ef")
    print("Ridge bottle", 79, 842, 54)
    print("1,200", 674, 842, 54)
    rule(900)
    print("Total", 78, 990, 49)
    print("$8,640", 590, 993, 68, 700)
    barcode(context, [70, 1063, 463, 74])
    print("FBA", 738, 1128, 50)
  })
  return put(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide })))
}

// The right size for six bottles, and the stock box it starts from.
const fitted = { w: 0.78, h: 0.54, d: 0.54 }
const stock = { w: 1.3, h: 0.86, d: 1.02 }
const wall = 0.03
const carton = { w: fitted.w + wall * 2, h: fitted.h + wall, d: fitted.d + wall * 2 }

const up = new THREE.Vector3(0, 1, 0)
const hidden = new THREE.Matrix4().makeScale(0, 0, 0)

// Sets a matrix to a place, a turn and a size.
export function createComposer() {
  const place = new THREE.Vector3()
  const turn = new THREE.Quaternion()
  const size = new THREE.Vector3()
  return (target: THREE.Matrix4, x: number, y: number, z: number, heading = 0, s = 1, tall = s) =>
    target.compose(place.set(x, y, z), turn.setFromAxisAngle(up, heading), size.set(s, tall, s))
}

export function buildCargo(kit: Kit) {
  const { scene, matte, put, small, row, rounded, paint, font } = kit
  const labels = createLabels(font)
  const compose = createComposer()
  const matrix = new THREE.Matrix4()
  const local = new THREE.Matrix4()

  const instances = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
    count: number,
    casts = false
  ) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count)
    mesh.castShadow = casts
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    scene.add(mesh)
    return mesh
  }

  // The six units the camera follows down the line: steel bottles with black caps, three by two, each with its FNSKU
  // label and the two warnings beneath.
  const units = Array.from({ length: 6 }, (_, i) => ({ dx: ((i % 3) - 1) * 0.25, dz: i < 3 ? -0.13 : 0.13 }))
  const profile: [number, number][] = [
    [0, 0],
    [0.086, 0],
    [0.097, 0.007],
    [0.1, 0.019],
    [0.1, 0.389],
    [0.098, 0.404],
    [0.088, 0.419],
    [0.074, 0.427],
    [0.07, 0.434],
    [0.07, 0.44],
    [0, 0.44]
  ]
  const bottles = instances(
    new THREE.LatheGeometry(
      profile.map(([x, y]) => new THREE.Vector2(x, y)),
      32
    ),
    paint(palette.orange, { roughness: 0.36, metalness: 0.28 }),
    units.length,
    true
  )
  const caps = instances(
    new THREE.CylinderGeometry(0.074, 0.074, 0.08, 32).translate(0, 0.48, 0),
    matte.ink,
    units.length,
    true
  )
  const stickers = [
    { map: labels.fnsku, height: 0.1, y: 0.325, after: -0.05 },
    { map: labels.suffocation, height: 0.087, y: 0.222, after: 0.08 },
    { map: labels.choking, height: 0.087, y: 0.126, after: 0.21 }
  ].map(({ map, height, y, after }) => ({
    mesh: instances(new THREE.PlaneGeometry(0.13, height), printed(map), units.length),
    y,
    after
  }))

  // The same labels at a size you can read: each prints above the line, waits, then lands on what it belongs to.
  const sheets: {
    map: THREE.Texture
    w: number
    h: number
    column: number
    y: number
    carton?: boolean
    print: Span
    land: Span
  }[] = [
    { map: labels.fnsku, w: 1.5, h: 1.156, column: -1, y: 0.325, print: [0.113, 0.122], land: [0.171, 0.181] },
    { map: labels.suffocation, w: 1.74, h: 1.16, column: 0, y: 0.222, print: [0.119, 0.128], land: [0.173, 0.183] },
    { map: labels.choking, w: 1.74, h: 1.16, column: 1, y: 0.126, print: [0.125, 0.134], land: [0.175, 0.185] },
    {
      map: labels.cartonLarge,
      w: 1.95,
      h: 1.3,
      column: 0,
      y: 0.3,
      carton: true,
      print: [0.224, 0.231],
      land: [0.242, 0.25]
    }
  ]
  const readable = sheets.map((sheet) => {
    const flat = { toneMapped: false, fog: false }
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(sheet.w, sheet.h),
      new THREE.MeshBasicMaterial({ map: sheet.map, ...flat })
    )
    const edge = new THREE.Mesh(
      new THREE.PlaneGeometry(sheet.w + 0.07, sheet.h + 0.07).translate(0, 0, -0.01),
      new THREE.MeshBasicMaterial({ color: palette.ink, ...flat })
    )
    mesh.frustumCulled = false
    edge.frustumCulled = false
    mesh.visible = false
    mesh.add(edge)
    scene.add(mesh)
    return { ...sheet, mesh }
  })

  // The box that forms round the units: a floor, four walls and a lid, drawn from unit blocks sized every frame.
  const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  const box = put(new THREE.Group())
  const part = (material: THREE.Material) => {
    const mesh = new THREE.Mesh(cube, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    box.add(mesh)
    return mesh
  }
  const floor = part(matte.kraft)
  const left = part(matte.kraft)
  const right = part(matte.kraft)
  const back = part(matte.kraft)
  const front = part(matte.kraft)
  const lid = part(matte.kraftDark)
  const tape = part(matte.tape)
  // Shapes the box to an inside of w by h by d, with its walls up to `rise` of their height and the lid `closed`.
  const shape = (w: number, h: number, d: number, rise: number, closed: number) => {
    const height = Math.max(0.001, h * rise)
    floor.scale.set(w + wall * 2, wall, d + wall * 2)
    left.scale.set(wall, height, d + wall * 2)
    left.position.set(-w / 2 - wall / 2, 0, 0)
    right.scale.set(wall, height, d + wall * 2)
    right.position.set(w / 2 + wall / 2, 0, 0)
    back.scale.set(w, height, wall)
    back.position.set(0, 0, -d / 2 - wall / 2)
    // The front wall stays low until the box closes, so the units show inside.
    front.scale.set(w, Math.max(0.001, height * lerp(0.45, 1, closed)), wall)
    front.position.set(0, 0, d / 2 + wall / 2)
    lid.visible = closed > 0
    lid.scale.set(w + wall * 2, wall, d + wall * 2)
    lid.position.set(0, h + 0.6 * (1 - closed), 0)
    tape.visible = closed >= 1
    tape.scale.set(0.18, 0.012, d + wall * 2 + 0.01)
    tape.position.set(0, h + wall, 0)
  }

  // The order's 75 cartons, stacked on four pallets, 24 to a pallet, filled from the one nearest the end of the line.
  // The first carton is the one the camera follows. After them come the seller's own, which FedEx collects from
  // customs, drawn from the same meshes.
  const pallets = [-22.4, -20, -17.6, -15.2].map((x) => {
    const mesh = put(new THREE.Group())
    for (const dx of [-0.85, 0, 0.85]) {
      small(mesh, dx, 0.018, 0, 0.21, 0.035, 1.96, matte.wood)
      row(mesh, [dx, 0.108, -0.87], [0.21, 0.15, 0.21], matte.wood, 3, [0, 0, 0.87])
    }
    row(mesh, [0, 0.2, -0.87], [2, 0.04, 0.213], matte.wood, 8, [0, 0, 0.248])
    return { x, z: 0.5, mesh }
  })
  const slots = [0, 1, 2, 3].flatMap((layer) =>
    [-0.58, 0, 0.58].flatMap((z) => [-0.42, 0.42].map((x) => new THREE.Vector3(x, 0.22 + layer * carton.h, z)))
  )
  const order = [3, 2, 1, 0].flatMap((pallet) => slots.map((slot) => ({ pallet, slot }))).slice(0, 75)
  const parcels = [-0.45, -0.15, 0.15, 0.45]
  const capacity = order.length + parcels.length
  const cartons = instances(rounded(carton.w, carton.h, carton.d, 0.04), matte.kraft, capacity, true)
  const tapes = instances(rounded(0.18, 0.012, carton.d + 0.01, 0.005), matte.tape, capacity, true)
  const cartonLabels = instances(new THREE.PlaneGeometry(0.3, 0.2), printed(labels.carton), capacity)
  const shippingLabels = instances(new THREE.PlaneGeometry(0.24, 0.36), printed(labels.shipping), capacity)

  return {
    pallets,
    order,
    parcels,
    compose,

    // Six units come out of the door, get their labels under the first gantry, and stop at the next.
    showUnits(groupX: number, shown: boolean) {
      for (const [i, unit] of units.entries()) {
        if (!shown) {
          for (const mesh of [bottles, caps, ...stickers.map((sticker) => sticker.mesh)]) {
            mesh.setMatrixAt(i, hidden)
          }
          continue
        }
        const x = groupX + unit.dx
        const appear = pop(span(x, line.from + 0.25, line.from + 0.7))
        compose(matrix, x, line.top, line.z + unit.dz, 0, Math.max(0.0001, appear))
        bottles.setMatrixAt(i, matrix)
        caps.setMatrixAt(i, matrix)
        for (const { mesh, y, after } of stickers) {
          const stuck = pop(span(x, stations.stickers + after, stations.stickers + after + 0.25)) * appear
          compose(local, x, line.top + y, line.z + unit.dz + 0.101, 0, Math.max(0.0001, stuck))
          mesh.setMatrixAt(i, local)
        }
      }
      for (const mesh of [bottles, caps, ...stickers.map((sticker) => sticker.mesh)]) {
        mesh.instanceMatrix.needsUpdate = true
      }
    },

    showSheets(p: number, time: number, groupX: number, camera: THREE.OrthographicCamera) {
      // They face the viewer, so they're moved along the camera's own axes.
      const sideways = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
      const upward = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)
      const toward = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion)
      const narrow = camera.right - camera.left < (camera.top - camera.bottom) * 0.8
      const size = narrow ? 1.5 : 1.12
      for (const { mesh, column, y, carton: onCarton = false, print, land } of readable) {
        const out = pop(span(p, ...print))
        const landed = smooth(span(p, ...land))
        mesh.visible = out > 0 && landed < 1
        if (!mesh.visible) {
          continue
        }
        const away = 1 - landed
        const lift = away * lerp(1.1, onCarton ? 2.75 : 3.05, out) + 0.5 * hop(landed)
        mesh.position
          .set(onCarton ? stations.labels : groupX, line.top + y, line.z + (onCarton ? 0.35 : 0.24))
          .addScaledVector(upward, lift)
          .addScaledVector(sideways, away * column * 1.92 * size * out)
          .addScaledVector(toward, 6 * away)
        mesh.quaternion.copy(camera.quaternion)
        mesh.rotateZ(away * (column * -0.045 + 0.012 * Math.sin(time * 1.3 + column)))
        mesh.scale.setScalar(Math.max(0.001, out * lerp(size, onCarton ? 0.2 : 0.08, landed)))
      }
    },

    // A stock box forms round the units and shrinks to fit before its lid closes.
    showBox(shown: boolean, forming: number, fitting: number, sealing: number) {
      box.visible = shown
      if (shown) {
        box.position.set(stations.fit, line.top, line.z)
        shape(
          lerp(stock.w, fitted.w, fitting),
          lerp(stock.h, fitted.h, fitting),
          lerp(stock.d, fitted.d, fitting),
          forming,
          sealing
        )
      }
    },

    // Poses carton i with its tape and labels, each label grown to its share of its full size; with no pose, hides it.
    setCarton(i: number, pose?: THREE.Matrix4, labelShown = 1, shippingShown = 1) {
      if (!pose) {
        for (const mesh of [cartons, tapes, cartonLabels, shippingLabels]) {
          mesh.setMatrixAt(i, hidden)
        }
        return
      }
      const front = carton.d / 2 + 0.004
      cartons.setMatrixAt(i, pose)
      tapes.setMatrixAt(i, local.multiplyMatrices(pose, compose(local, 0, carton.h, 0)))
      compose(local, -0.19, carton.h * 0.55, front, 0, Math.max(0.0001, labelShown))
      cartonLabels.setMatrixAt(i, local.premultiply(pose))
      compose(local, 0.2, carton.h * 0.5, front, 0, Math.max(0.0001, shippingShown))
      shippingLabels.setMatrixAt(i, local.premultiply(pose))
    },
    cartonsMoved() {
      for (const mesh of [cartons, tapes, cartonLabels, shippingLabels]) {
        mesh.instanceMatrix.needsUpdate = true
      }
    }
  }
}
