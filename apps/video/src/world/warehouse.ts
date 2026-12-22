import * as THREE from "three"
import { chance, clamp, easeOut, mixed } from "../motion"
import { at, crowd, hidden, joined, type Materials, mesh, paint, posed, sent, setAll, slab } from "./kit"
import { pallet, palletShape, ribs } from "./props"

// The warehouse the film happens in, standing behind each set: racks of cartons, lamps overhead, belts and robots at
// work, and dust in the light. It's built at the sets' own scale, a bottle to a unit, and the haze takes it back as far
// as the set in front needs.

const bay = { wide: 5.2, deep: 1.9, tall: 2.2 }

// A run of racks facing the camera, from one side to the other, or down an aisle, facing across it.
export type Run = { x: number; z: number; bays: number; levels?: number; aisle?: boolean }
type Belt = { z: number; from: number; to: number; speed: number; tall?: number }
type Lane = { z: number; from: number; to: number; speed: number; count: number }

type Plan = {
  runs: readonly Run[]
  // The lamps' height, and the rows of them: how far back each is.
  lamps?: { y: number; rows: readonly number[]; wide: number; power?: number }
  belts?: readonly Belt[]
  robots?: readonly Lane[]
  // The box the dust hangs in, and how much of it there is.
  dust?: {
    count: number
    wide: number
    tall: number
    near: number
    far: number
    color?: string
    size?: number
    falls?: number
  }
  // How full the racks are, 0 to 1, and how far out from the middle they've filled.
  full?: (t: number) => number
}

const wrapped = (x: number, from: number, to: number) =>
  from + ((((x - from) % (to - from)) + (to - from)) % (to - from))

export const warehouse = (made: Materials, { runs, lamps, belts = [], robots = [], dust, full }: Plan) => {
  const group = new THREE.Group()
  const still = (object: THREE.InstancedMesh) => {
    object.castShadow = false
    return object
  }

  // The racks: posts, beams across them, and what's on the shelves.
  const posts: THREE.Matrix4[] = []
  const beams: THREE.Matrix4[] = []
  const slots: { pose: { x: number; y: number; z: number; ry: number; s: number; sy: number }; turn: number }[] = []
  const tallest = Math.max(1, ...runs.map(({ levels = 5 }) => levels))
  runs.forEach(({ x, z, bays, levels = 5, aisle }, run) => {
    // A place along the run and across its depth, out in the room.
    const place = (along: number, across: number) =>
      aisle ? { x: x + across, z: z - along } : { x: x + along - (bays * bay.wide) / 2, z: z + across }
    const ry = aisle ? Math.PI / 2 : 0
    for (let i = 0; i <= bays; i++) {
      for (const across of [-bay.deep / 2, bay.deep / 2]) {
        posts.push(posed({ ...place(i * bay.wide, across), y: 0, ry, s: 1, sy: levels / tallest }).clone())
      }
    }
    for (let i = 0; i < bays; i++) {
      for (let level = 0; level < levels; level++) {
        const y = level * bay.tall + 0.5
        for (const across of [-bay.deep / 2, bay.deep / 2]) {
          beams.push(posed({ ...place((i + 0.5) * bay.wide, across), y: y - 0.16, ry }).clone())
        }
        for (const [n, along] of [-1.62, 0, 1.62].entries()) {
          const id = run * 977 + i * 61 + level * 7 + n
          if (chance(id, 31) < 0.1) {
            continue
          }
          const spot = place((i + 0.5) * bay.wide + along, (chance(id, 32) - 0.5) * 0.2)
          slots.push({
            pose: { ...spot, y, ry: ry + (chance(id, 33) - 0.5) * 0.06, s: 1, sy: mixed(0.62, 1, chance(id, 34)) },
            turn: chance(id, 35)
          })
        }
      }
    }
  })
  const steel = paint("#35505e", { name: "rack", roughness: 0.5, envMapIntensity: 0.4 })
  const post = still(crowd(slab(0.2, tallest * bay.tall + 0.6, 0.2, 0.02, 1), steel, posts.length))
  const beam = still(
    crowd(slab(bay.wide, 0.2, 0.12, 0.02, 1), paint("#cf4f0c", { name: "painted", roughness: 0.5 }), beams.length)
  )
  // What's on them: pallets, each with one of three stacks of cartons, taped and labeled.
  const kraft = ["#cda074", "#c39466", "#d8b088", "#b98a5e", "#e6d9c6"]
  const kinds = [
    [2, 2, 2],
    [3, 2, 2],
    [2, 3, 2]
  ] as const
  const stacked = kinds.map(([wide, high, deep], kind) => {
    const mine = slots.flatMap((_, i) => (Math.floor(chance(i, 37) * kinds.length) === kind ? [i] : []))
    const size = { w: 1.5 / wide, h: 1.42 / high, d: 1.5 / deep }
    const spots = Array.from({ length: wide * high * deep }, (_, i) => {
      const shift = (salt: number) => (chance(i + kind * 40, salt) - 0.5) * 0.035
      return new THREE.Vector3(
        ((i % wide) - (wide - 1) / 2) * size.w + shift(71),
        0.18 + Math.floor(i / (wide * deep)) * size.h,
        ((Math.floor(i / wide) % deep) - (deep - 1) / 2) * size.d + shift(72)
      )
    })
    const each = (make: () => THREE.BufferGeometry) =>
      joined(spots.map((spot) => make().translate(spot.x, spot.y, spot.z)))
    const boxes = each(() => slab(size.w - 0.02, size.h - 0.012, size.d - 0.02, 0.016, 1))
    const tapes = each(() => slab(size.w - 0.016, size.h - 0.006, 0.12, 0.016, 1))
    const labels = each(() => new THREE.PlaneGeometry(0.24, 0.17).translate(size.w * 0.16, size.h * 0.56, size.d / 2))
    const count = Math.max(1, mine.length)
    const card = still(crowd(boxes, paint("#ffffff", { name: "card", roughness: 0.9 }), count))
    mine.forEach((slot, i) => card.setColorAt(i, new THREE.Color(kraft[Math.floor(chance(slot, 36) * kraft.length)])))
    const crowds = [card, still(crowd(tapes, made.tape, count)), still(crowd(labels, made.white, count))]
    group.add(...crowds)
    return { mine, crowds }
  })
  const pallets = still(
    crowd(
      palletShape().scale(1.56 / pallet.w, 0.16 / pallet.h, 1.56 / pallet.d),
      paint("#b98b5c", { name: "timber", roughness: 0.9 }),
      Math.max(1, slots.length)
    )
  )
  posts.forEach((pose, i) => post.setMatrixAt(i, pose))
  beams.forEach((pose, i) => beam.setMatrixAt(i, pose))
  group.add(post, beam, pallets)

  // The hall's own back wall, clad in ribbed steel, with a column every other bay.
  const last = Math.min(...runs.filter(({ aisle }) => !aisle).map(({ z }) => z))
  if (Number.isFinite(last)) {
    const high = Math.max(20, tallest * bay.tall + 6)
    const cladding = paint("#8c8a85", { name: "painted", roughness: 0.6 })
    const columns = still(
      crowd(slab(0.5, high, 0.5, 0.03, 1), paint("#57595a", { name: "painted", roughness: 0.6 }), 13)
    )
    for (let i = 0; i < 13; i++) {
      columns.setMatrixAt(i, posed({ x: (i - 6) * bay.wide * 2, y: 0, z: last - 2.6 }))
    }
    const wall = at(mesh(ribs(136, high, 0.5, 0.09), cladding), 0, 0, last - 3)
    wall.castShadow = false
    group.add(wall, columns)
  }

  if (lamps) {
    const { y, rows, wide, power = 2.6 } = lamps
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff0da").multiplyScalar(power) })
    const each = 6.4
    const count = Math.ceil(wide / each)
    const strips = still(crowd(new THREE.BoxGeometry(4.4, 0.1, 0.42), glow, rows.length * count))
    rows.forEach((z, r) => {
      for (let i = 0; i < count; i++) {
        strips.setMatrixAt(r * count + i, posed({ x: (i - (count - 1) / 2) * each, y, z }))
      }
    })
    group.add(strips)
  }

  // Belts, each carrying a line of cartons past.
  const lines = belts.map(({ z, from, to, speed, tall = 0.9 }, n) => {
    const long = to - from
    group.add(
      at(mesh(slab(long, 0.16, 1.7, 0.04, 1), made.ink), (from + to) / 2, tall - 0.16, z),
      at(mesh(slab(long, 0.22, 0.1, 0.04, 1), made.orange), (from + to) / 2, tall - 0.12, z + 0.9),
      at(mesh(slab(long, 0.22, 0.1, 0.04, 1), made.orange), (from + to) / 2, tall - 0.12, z - 0.9)
    )
    const legs = Math.floor(long / 4)
    for (let i = 0; i <= legs; i++) {
      group.add(at(mesh(slab(0.16, tall - 0.1, 1.5, 0.03, 1), steel), from + (long * i) / legs, 0, z))
    }
    const spacing = 2.7
    const count = Math.floor(long / spacing)
    const boxes = crowd(slab(1.7, 1.06, 1.25, 0.03, 2), made.card, count)
    const tapes = crowd(slab(1.704, 0.012, 0.2, 0.004, 1).translate(0, 1.052, 0), made.tape, count)
    const labels = crowd(new THREE.PlaneGeometry(0.62, 0.42).translate(0.3, 0.62, 0.632), made.white, count)
    labels.castShadow = false
    group.add(boxes, tapes, labels)
    return { crowds: [boxes, tapes, labels], count, z, from, speed, tall, reach: count * spacing, spacing, n }
  })

  // Robots running errands with a load each.
  const fleet = robots.flatMap(({ z, from, to, speed, count }, lane) =>
    Array.from({ length: count }, (_, i) => ({
      z,
      from,
      to,
      speed: speed * mixed(0.9, 1.1, chance(i + lane * 9, 41)),
      start: from + ((to - from) * (i + chance(i + lane * 9, 42) * 0.5)) / count,
      load: chance(i + lane * 9, 43)
    }))
  )
  const bodies = crowd(slab(1.9, 0.44, 1.5, 0.16, 3).translate(0, 0.1, 0), made.orange, fleet.length)
  const decks = crowd(slab(1.7, 0.08, 1.3, 0.04, 1).translate(0, 0.54, 0), made.ink, fleet.length)
  const loads = crowd(slab(1.6, 1.5, 1.3, 0.03, 2).translate(0, 0.62, 0), made.card, fleet.length)
  const eyes = still(
    crowd(
      new THREE.BoxGeometry(1.94, 0.07, 1.1).translate(0, 0.36, 0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color("#c8f4ff").multiplyScalar(2.6) }),
      fleet.length
    )
  )
  if (fleet.length > 0) {
    group.add(bodies, decks, loads, eyes)
  }

  const motes = dust
    ? still(
        crowd(
          new THREE.IcosahedronGeometry(dust.size ?? 0.022, 1),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(dust.color ?? "#fff1dc").multiplyScalar(2.2) }),
          dust.count
        )
      )
    : null
  if (motes) {
    group.add(motes)
  }

  let filled = Number.NaN
  const pose = (t: number) => {
    const share = full ? full(t) : 1
    if (share !== filled) {
      filled = share
      const poses = slots.map(({ pose: here, turn }) => {
        const x = clamp((share * 1.12 - turn) / 0.12)
        return x <= 0 ? hidden : posed({ ...here, s: easeOut(x), sy: here.sy * easeOut(x) }).clone()
      })
      poses.forEach((pose, i) => pallets.setMatrixAt(i, pose))
      for (const { mine, crowds } of stacked) {
        mine.forEach((slot, i) => setAll(crowds, i, poses[slot] ?? hidden))
        sent(crowds)
      }
      sent([pallets])
    }
    for (const { crowds, count, z, from, speed, tall, reach, spacing, n } of lines) {
      for (let i = 0; i < count; i++) {
        const x = wrapped(from + i * spacing + n + t * speed, from, from + reach)
        const ends = Math.min(x - from, from + reach - x)
        setAll(crowds, i, posed({ x, y: tall, z, ry: (chance(i, 51 + n) - 0.5) * 0.08, s: clamp(ends * 2) }))
      }
      sent(crowds)
    }
    fleet.forEach(({ z, from, to, speed, start, load }, i) => {
      const here = posed({ x: wrapped(start + t * speed, from, to), y: 0, z, ry: speed < 0 ? Math.PI : 0 }).clone()
      setAll([bodies, decks, eyes], i, here)
      loads.setMatrixAt(i, load < 0.2 ? hidden : here)
    })
    sent([bodies, decks, loads, eyes])
    if (motes && dust) {
      for (let i = 0; i < dust.count; i++) {
        const sway = t * mixed(0.2, 0.5, chance(i, 61))
        motes.setMatrixAt(
          i,
          posed({
            x: (chance(i, 62) - 0.5) * dust.wide + Math.sin(sway + i) * 0.5,
            y: wrapped(
              chance(i, 63) * dust.tall +
                t * (dust.falls ? -dust.falls * mixed(0.7, 1.3, chance(i, 64)) : mixed(-0.12, 0.16, chance(i, 64))),
              0.05,
              dust.tall
            ),
            z: mixed(dust.near, dust.far, chance(i, 65)) + Math.cos(sway * 0.8 + i) * 0.4,
            s: mixed(0.4, 1.3, chance(i, 66)) * (0.7 + 0.3 * Math.sin(t * 2 + i))
          })
        )
      }
      sent([motes])
    }
  }
  return { group, pose }
}

// A hall of racks across the back and down both sides, for the sets that look straight down it.
export const hall = (back: number, side: number, near: number, bays = 9): Run[] => [
  { x: 0, z: back, bays },
  { x: 0, z: back - 9, bays: bays + 4, levels: 6 },
  { x: -side, z: near, bays: Math.max(1, Math.round((near - back) / bay.wide)), aisle: true },
  { x: side, z: near, bays: Math.max(1, Math.round((near - back) / bay.wide)), aisle: true }
]
