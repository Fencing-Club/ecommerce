import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { createRandom, drawn } from "./scene-kit"

// What the journey's world is built from (./journey-world): its colors, its materials, and the small parts that repeat
// all over it.

export const palette = {
  orange: "#ec5430",
  orangeSoft: "#ff8a66",
  ink: "#17181a",
  navy: "#2b2d31",
  belt: "#2b2d31",
  cream: "#eceef0",
  glass: "#17181a",
  white: "#ffffff",
  // What lights up behind a door as stock comes in.
  lamplight: "#ffb070"
} as const

export type Point3 = readonly [number, number, number]
export type Kit = ReturnType<typeof createKit>

const paint = (color: string, options: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...options })

// A fine speckle, laid over a surface as both its color and its relief. With `tiles` it's scored into squares.
function createGrain() {
  const random = createRandom(29)
  return (size: number, strength: number, repeat: number, tiles = false) => {
    const texture = drawn(size, size, (context) => {
      const image = context.createImageData(size, size)
      const { data } = image
      for (let i = 0; i < size * size; i++) {
        data.set([247, 248, 248, 255], i * 4)
      }
      const blend = (at: number, value: number) => {
        const under = data[at] ?? 0
        data[at] = under + (value - under) * strength
      }
      for (let i = 0; i < size * size * 0.58; i++) {
        const [red, green, blue] = random() > 0.5 ? [255, 255, 255] : [90, 98, 104]
        const x = Math.floor(random() * size)
        const y = Math.floor(random() * size)
        const end = Math.min(size, x + 1 + Math.floor(random() * 2))
        for (let left = x; left < end; left++) {
          const at = (y * size + left) * 4
          blend(at, red ?? 0)
          blend(at + 1, green ?? 0)
          blend(at + 2, blue ?? 0)
        }
      }
      context.putImageData(image, 0, 0)
      if (tiles) {
        context.fillStyle = "#aab1b640"
        context.fillRect(0, 0, size, 1)
        context.fillRect(0, 0, 1, size)
      }
    })
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(repeat, repeat)
    return texture
  }
}

// Ribbed metal siding, for walls and roofs.
function siding(repeat: number) {
  const random = createRandom(87)
  const texture = drawn(256, 256, (context) => {
    context.fillStyle = "#fbfcfc"
    context.fillRect(0, 0, 256, 256)
    for (let x = 0; x < 256; x += 32) {
      context.fillStyle = "#c3c9ce"
      context.fillRect(x, 0, 4, 256)
      context.fillStyle = "#dfe3e6"
      context.fillRect(x + 4, 0, 4, 256)
      context.fillStyle = "#ffffff"
      context.fillRect(x + 8, 0, 3, 256)
    }
    context.fillStyle = "rgba(27,41,46,0.09)"
    for (let i = 0; i < 900; i++) {
      context.fillRect(random() * 256, random() * 256, 1, 12 * random())
    }
  })
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeat, 1)
  return texture
}

function createMaterials() {
  const grain = createGrain()
  const rough = (color: string, texture: THREE.Texture, roughness: number) =>
    paint(color, { roughness, map: texture, bumpMap: texture, bumpScale: 0.012 })
  const sided = (color: string, repeat: number) => {
    const map = siding(repeat)
    return paint(color, { map, bumpMap: map, bumpScale: 0.022, metalness: 0.32, roughness: 0.61 })
  }
  const weather = grain(256, 0.22, 1.25)
  return {
    land: rough("#dfe3e6", grain(384, 0.05, 7, true), 0.95),
    quay: rough("#c6cbcf", grain(192, 0.08, 5, true), 0.95),
    road: rough("#cdd2d6", grain(320, 0.07, 4), 0.95),
    kraft: rough("#cf9a5f", grain(256, 0.1, 1), 0.9),
    kraftDark: paint("#b8834a", { roughness: 0.9 }),
    asphalt: paint("#e4e8ea", { map: grain(256, 0.045, 7), roughness: 0.93 }),
    wall: sided("#ffffff", 5),
    roofLight: sided("#e3e7ea", 4),
    roof: paint("#b9bfc4", { metalness: 0.5, roughness: 0.5 }),
    orange: paint(palette.orange, { roughness: 0.6 }),
    orangeSoft: paint(palette.orangeSoft, { roughness: 0.6 }),
    ink: paint(palette.ink, { roughness: 0.6 }),
    navy: paint(palette.navy, { roughness: 0.55 }),
    white: paint(palette.white, { roughness: 0.55 }),
    cream: paint("#f1f3f4"),
    wood: paint("#d3a36c", { map: weather, roughness: 0.9 }),
    tape: paint("#ff6f4a", { roughness: 0.5 }),
    steel: paint("#d3d7da", { roughness: 0.3, metalness: 0.55 }),
    glass: paint("#1d1f22", { metalness: 0.52, roughness: 0.15, envMapIntensity: 0.65 }),
    // The bare metal, paint and lamps of the small parts.
    brass: paint("#ec5430", { metalness: 0.46, roughness: 0.28 }),
    lamp: paint("#ffffff", { emissive: "#ffffff", emissiveIntensity: 0.25 }),
    railing: paint("#ffffff", { roughness: 0.6, metalness: 0.21 }),
    cage: paint("#6c7177", { metalness: 0.61, roughness: 0.42 }),
    metal: paint("#80868c", { roughness: 0.45, metalness: 0.53 }),
    zinc: paint("#b9bfc4", { roughness: 0.43, metalness: 0.47 }),
    signal: paint("#ec5430", { roughness: 0.56, metalness: 0.16 }),
    paintLine: paint("#ffffff", { roughness: 0.88 }),
    obsidian: paint("#24262a", { roughness: 0.48, metalness: 0.32 }),
    graphite: paint("#45494e", { roughness: 0.56, metalness: 0.44 }),
    ceramic: paint("#ffffff", { roughness: 0.76 }),
    shipSteel: paint("#f1f3f4", { roughness: 0.57, metalness: 0.29, map: weather })
  }
}

export function createKit(scene: THREE.Scene) {
  const matte = createMaterials()
  const font = getComputedStyle(document.body).fontFamily || "sans-serif"

  const solid = <G extends THREE.BufferGeometry, M extends THREE.Material>(geometry: G, material: M) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }
  // A rounded block standing on y = 0 of its own frame.
  const rounded = (w: number, h: number, d: number, radius = 0.08) => {
    const geometry = new RoundedBoxGeometry(
      w,
      h,
      d,
      // The thinnest ones are too small for a second step in their corners to show.
      Math.min(w, h, d) < 0.25 ? 1 : 2,
      Math.max(0.002, Math.min(radius, w / 2, h / 2, d / 2) - 0.001)
    )
    geometry.translate(0, h / 2, 0)
    return geometry
  }
  const block = (w: number, h: number, d: number, material: THREE.Material, radius = 0.08) =>
    solid(rounded(w, h, d, radius), material)
  const cylinder = (radius: number, height: number, material: THREE.Material, segments = 20) => {
    const geometry = new THREE.CylinderGeometry(radius, radius, height, segments)
    geometry.translate(0, height / 2, 0)
    return solid(geometry, material)
  }
  const at = <T extends THREE.Object3D>(object: T, x: number, y: number, z: number) => {
    object.position.set(x, y, z)
    return object
  }
  const put = <T extends THREE.Object3D>(object: T, x = 0, y = 0, z = 0) => {
    scene.add(at(object, x, y, z))
    return object
  }
  // Lettering or a label, printed on a flat sheet that sits on a face.
  const decal = (texture: THREE.Texture, width: number, height: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.6 })
    )
    mesh.receiveShadow = true
    return mesh
  }

  // The small parts are one box, sized to each place, so `batch` can draw every one of a material at once.
  const mounting = new THREE.BoxGeometry(1, 1, 1)
  const small = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material = matte.cage
  ) => {
    const part = new THREE.Mesh(mounting, material)
    part.scale.set(w, h, d)
    part.position.set(x, y, z)
    part.receiveShadow = true
    parent.add(part)
    return part
  }
  // A row of `count` small parts, each a step on from the last.
  const row = (
    parent: THREE.Object3D,
    [x, y, z]: Point3,
    [w, h, d]: Point3,
    material: THREE.Material,
    count: number,
    [dx, dy, dz]: Point3
  ) => {
    for (let i = 0; i < count; i++) {
      small(parent, x + dx * i, y + dy * i, z + dz * i, w, h, d, material)
    }
  }
  // A bar from one point to another.
  const beam = (parent: THREE.Object3D, from: Point3, to: Point3, width: number, material: THREE.Material) => {
    const start = new THREE.Vector3(...from)
    const along = new THREE.Vector3(...to).sub(start)
    const middle = start.clone().addScaledVector(along, 0.5)
    const bar = small(parent, middle.x, middle.y, middle.z, width, along.length(), width, material)
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize())
  }

  const flat =
    (material: THREE.Material) =>
    (parent: THREE.Object3D, [x, y, z]: Point3, w: number, d: number) => {
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material)
      sheet.rotation.x = -Math.PI / 2
      parent.add(at(sheet, x, y, z))
    }
  // The soft dark under something that stands on the ground.
  const contact = flat(
    new THREE.MeshBasicMaterial({
      map: drawn(128, 128, (context) => {
        const fade = context.createRadialGradient(64, 64, 0, 64, 64, 64)
        fade.addColorStop(0, "#17181a66")
        fade.addColorStop(0.66, "#17181a24")
        fade.addColorStop(1, "#17181a00")
        context.fillStyle = fade
        context.fillRect(0, 0, 128, 128)
      }),
      transparent: true,
      depthWrite: false,
      opacity: 0.84
    })
  )
  const word = (
    text: string,
    { color = "#f3eddd", ground, width }: { color?: string; ground?: string; width: number }
  ) =>
    decal(
      drawn(512, 96, (context) => {
        if (ground) {
          context.fillStyle = ground
          context.fillRect(0, 0, 512, 96)
        }
        context.font = "800 68px Arial, sans-serif"
        context.textAlign = "center"
        context.fillStyle = color
        context.fillText(text, 256, 72, 475)
      }),
      width,
      (width * 96) / 512
    )
  // Black and white warning stripes.
  const stripes = drawn(512, 128, (context) => {
    context.fillStyle = palette.ink
    context.fillRect(0, 0, 512, 128)
    context.fillStyle = "#ffffff"
    for (let x = -128; x < 512; x += 96) {
      context.beginPath()
      context.moveTo(x, 0)
      context.lineTo(x + 49, 0)
      context.lineTo(x + 145, 128)
      context.lineTo(x + 96, 128)
      context.fill()
    }
  })
  // A container's corrugated side.
  const ribs = drawn(128, 64, (context) => {
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, 128, 64)
    context.fillStyle = "rgba(0,0,0,0.31)"
    for (let x = 0; x < 128; x += 8) {
      context.fillRect(x, 0, 3, 64)
    }
  })

  // The colors stacked containers come in.
  const coats = ["#ec5430", "#ffffff", "#cf9a5f", "#17181a", "#d5dadd", "#ffffff", "#ec5430", "#8d949a"].map((color) =>
    paint(color, { map: ribs, bumpMap: ribs, bumpScale: 0.035, roughness: 0.57, metalness: 0.22 })
  )

  // The plant on a flat roof: a parapet, vents, ducts and skylights.
  const rooftop = (parent: THREE.Object3D, w: number, h: number, d: number) => {
    contact(parent, [0, 0.018, 0], w + 3.8, d + 3.8)
    for (const side of [-1, 1]) {
      small(parent, side * w * 0.5, h + 0.05, 0, 0.12, 0.13, d, matte.metal)
      small(parent, 0, h + 0.05, side * d * 0.5, w, 0.13, 0.12, matte.metal)
      const x = side * (w * 0.5 - 1.04)
      small(parent, x, h + 0.13, -0.9, 1.28, 0.28, 0.83, matte.zinc)
      small(parent, x, h + 0.28, -0.9, 1.08, 0.03, 0.65, matte.obsidian)
      row(parent, [x - 0.48, h + 0.3, -0.9], [0.04, 0.03, 0.66], matte.metal, 13, [0.08, 0, 0])
      small(parent, x, h + 0.12, 0.17, 0.3, 0.2, 1.35, matte.zinc)
      contact(parent, [x, h + 0.01, -0.84], 2.35, 1.72)
    }
    row(parent, [-1.34, h + 0.052, 0.95], [0.72, 0.095, 0.95], matte.glass, 4, [0.88, 0, 0])
    small(parent, 0, h - 0.16, d / 2 + 0.049, w, 0.11, 0.055, matte.obsidian)
  }

  // Draws the small parts of each material together, in stretches of the board, so the camera can still skip the
  // stretches it can't see.
  const batch = () => {
    type Batch = { parent: THREE.Object3D; material: THREE.Material; parts: THREE.Mesh[] }
    const batches = new Map<string, Batch>()
    scene.traverse((object) => {
      if (
        object instanceof THREE.Mesh &&
        object.geometry === mounting &&
        object.parent &&
        !Array.isArray(object.material)
      ) {
        const { parent, material, position } = object
        const key = `${parent.id}-${material.id}-${Math.floor(position.x / 14)}`
        const group: Batch = batches.get(key) ?? { parent, material, parts: [] }
        group.parts.push(object)
        batches.set(key, group)
      }
    })
    for (const { parent, material, parts } of batches.values()) {
      if (parts.length > 1) {
        const together = new THREE.InstancedMesh(mounting, material, parts.length)
        for (const [i, part] of parts.entries()) {
          part.updateMatrix()
          together.setMatrixAt(i, part.matrix)
        }
        parent.remove(...parts)
        together.castShadow = parts.some((part) => part.castShadow) || material === matte.wood
        together.receiveShadow = true
        together.computeBoundingSphere()
        parent.add(together)
      }
    }
  }

  return {
    scene,
    matte,
    font,
    stripes,
    ribs,
    coats,
    solid,
    rounded,
    block,
    cylinder,
    at,
    put,
    decal,
    small,
    row,
    beam,
    contact,
    word,
    rooftop,
    batch,
    paint
  }
}
