import * as THREE from "three"
import { Water } from "three/addons/objects/Water.js"
import { chance, ramp } from "../motion"
import { sections } from "../timeline"
import { camera } from "./camera"
import type { Light } from "./cinema"
import { at, crowd, type Materials, mesh, paint, posed, printed, sent, sheet, slab, words } from "./kit"
import { sunrise } from "./light"
import type { Set3D } from "./set"

// The order at sea: a loaded ship at the end of the day, with the forwarder's orange container on the near side.

const speed = 4.2
const from = sections.voyage.from
const box = { long: 2.42, tall: 1.02, wide: 0.98 }
const deck = 1.95
const lanes = 5
const columns = 9
const columnAt = (column: number) => -9.4 + column * 2.55
const laneAt = (lane: number) => (lane - (lanes - 1) / 2) * 1.04
const high = [4, 5, 5, 4, 5, 4, 4, 3, 2]
const ours = { column: 5, tier: 2, lane: lanes - 1 }

const sunFrom = new THREE.Vector3(-0.86, 0.2, -0.34).normalize()
const dusk: Light = {
  ...sunrise,
  haloPower: 0,
  gloss: 0,
  rimPower: 1.2,
  backdrop: new THREE.Color("#f2c79c"),
  sun: new THREE.Color("#ffc98f"),
  sunPower: 3.4,
  sunFrom: new THREE.Vector3(-0.8, 0.5, 0.42),
  sunSize: 0.03,
  sky: new THREE.Color("#ffe9d6"),
  skyPower: 1.35,
  reflections: 0.75,
  haze: [70, 230],
  exposure: 1.02,
  vignette: 0.22,
  bloom: 0.3
}

const noise = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float value(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
  float layered(vec2 p) { float sum = 0.0; float part = 0.5; for (int i = 0; i < 5; i++) { sum += part * value(p); p = p * 2.03 + 17.1; part *= 0.5; } return sum; }`

const sky = () => {
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(320, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { sun: { value: sunFrom } },
      vertexShader:
        "varying vec3 way; void main() { way = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec3 way; uniform vec3 sun; ${noise}
        void main() {
          vec3 w = normalize(way);
          float h = max(w.y, 0.0);
          vec3 low = vec3(0.89, 0.55, 0.31);
          vec3 mid = vec3(0.80, 0.55, 0.42);
          vec3 high = vec3(0.22, 0.33, 0.42);
          vec3 c = mix(low, mid, smoothstep(0.0, 0.14, h));
          c = mix(c, high, smoothstep(0.08, 0.62, h));
          float near = max(dot(w, sun), 0.0);
          c += vec3(1.0, 0.55, 0.22) * (pow(near, 6.0) * 0.35 + pow(near, 60.0) * 0.9);
          c += vec3(1.0, 0.86, 0.62) * smoothstep(0.9988, 0.9994, near) * 14.0;
          vec2 flat_ = w.xz / (h + 0.09);
          float cloud = smoothstep(0.48, 0.78, layered(flat_ * vec2(0.55, 1.5) + 3.7)) * smoothstep(0.015, 0.1, h) * (1.0 - smoothstep(0.35, 0.7, h));
          vec3 lit = mix(vec3(0.74, 0.44, 0.34), vec3(1.25, 0.82, 0.52), pow(near, 2.0));
          c = mix(c, lit, cloud * 0.62);
          gl_FragColor = vec4(c, 1.0);
        }`
    })
  )
  dome.renderOrder = -1
  return dome
}

// Ripples that tile, as the slopes the water's shader reads.
const ripples = () => {
  const size = 512
  const waves = Array.from({ length: 46 }, (_, i) => {
    const long = 2 + Math.floor(chance(i, 1) ** 1.8 * 30)
    const angle = (chance(i, 2) - 0.5) * 2.4
    const x = Math.round(Math.cos(angle) * long)
    const y = Math.round(Math.sin(angle) * long)
    return { x, y, phase: chance(i, 3) * 6.283, tall: 1 / (1 + Math.hypot(x, y)) ** 1.05 }
  })
  const { texture } = printed(size, size, (context) => {
    const image = context.createImageData(size, size)
    const turn = (Math.PI * 2) / size
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sx = 0
        let sy = 0
        for (const wave of waves) {
          const slope = Math.cos((wave.x * x + wave.y * y) * turn + wave.phase) * wave.tall
          sx += slope * wave.x
          sy += slope * wave.y
        }
        const n = new THREE.Vector3(-sx * 0.16, -sy * 0.16, 1).normalize()
        const i = (y * size + x) * 4
        image.data[i] = (n.x * 0.5 + 0.5) * 255
        image.data[i + 1] = (n.y * 0.5 + 0.5) * 255
        image.data[i + 2] = (n.z * 0.5 + 0.5) * 255
        image.data[i + 3] = 255
      }
    }
    context.putImageData(image, 0, 0)
  })
  texture.colorSpace = THREE.NoColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

// Foam: a line along the hull, the bow's wave spreading in a V, and the churned wake behind.
const foam = () =>
  new THREE.Mesh(
    new THREE.PlaneGeometry(150, 44, 1, 1).rotateX(-Math.PI / 2).translate(-38, 0, 0),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { sailed: { value: 0 }, time: { value: 0 } },
      vertexShader:
        "varying vec2 spot; void main() { spot = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec2 spot; uniform float sailed; uniform float time; ${noise}
        void main() {
          float x = spot.x; float z = abs(spot.y);
          vec2 sea = vec2(x + sailed, spot.y);
          float fine = layered(sea * vec2(1.5, 2.3) + time * 0.12);
          float rough = layered(sea * vec2(0.42, 0.9) - time * 0.05);
          float side = x > 8.0 ? 2.95 * sqrt(max(0.0, 1.0 - pow((x - 8.0) / 9.6, 2.0))) : 2.95;
          float off = z - side;
          float hull = (1.0 - smoothstep(0.0, 0.75, off)) * step(-17.4, x) * step(x, 17.8) * 0.95;
          float back = 17.6 - x;
          float ray = z - (back * 0.27 + 0.1);
          float bow = exp(-pow(ray / (0.34 + back * 0.022), 2.0)) * exp(-back / 26.0) * step(0.0, back);
          float second = exp(-pow((z - (back - 9.0) * 0.24 - 2.6) / 0.7, 2.0)) * exp(-back / 30.0) * step(9.0, back) * 0.45;
          float behind = -17.0 - x;
          float wide = 2.3 + behind * 0.075;
          float wake = step(0.0, behind) * (1.0 - smoothstep(wide * 0.75, wide * 1.15, z)) * exp(-behind / 38.0);
          wake *= 0.55 + 0.7 * smoothstep(wide * 0.35, wide * 0.95, z);
          float amount = max(max(hull, bow * 1.15 + second), wake);
          float cut = 1.0 - amount * 0.78;
          float alpha = smoothstep(cut, cut + 0.24, fine * 0.62 + rough * 0.5) * min(1.0, amount * 1.8);
          gl_FragColor = vec4(vec3(1.0, 0.86, 0.72), alpha * 0.92);
        }`
    })
  )

export const voyage = (made: Materials): Set3D => {
  const group = new THREE.Group()
  const above = sky()
  group.add(above)
  const water = new Water(new THREE.PlaneGeometry(700, 700), {
    textureWidth: 1024,
    textureHeight: 576,
    waterNormals: ripples(),
    sunDirection: sunFrom,
    sunColor: "#ffb06a",
    waterColor: "#0c3a45",
    distortionScale: 1.7,
    fog: true
  })
  water.rotation.x = -Math.PI / 2
  if (water.material.uniforms.size) {
    water.material.uniforms.size.value = 8
  }
  group.add(water)
  const spray = foam()
  spray.position.y = 0.03
  group.add(spray)

  // The ship faces +x, with its waterline at y = 0.
  const ship = new THREE.Group()
  group.add(ship)
  const outline = (scale: number) => {
    const shape = new THREE.Shape()
    const w = 2.9 * scale
    const tail = -17 * scale
    shape.moveTo(tail, -w * 0.9)
    shape.quadraticCurveTo(tail + 0.4, -w, tail + 2.4, -w)
    shape.lineTo(8, -w)
    shape.bezierCurveTo(12, -w, 15.6, -w * 0.5, 17.6 * scale, 0)
    shape.bezierCurveTo(15.6, w * 0.5, 12, w, 8, w)
    shape.lineTo(tail + 2.4, w)
    shape.quadraticCurveTo(tail + 0.4, w, tail, w * 0.9)
    shape.closePath()
    return shape
  }
  const hull = (scale: number, deep: number, bevel: number) =>
    new THREE.ExtrudeGeometry(outline(scale), {
      depth: deep,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 32
    }).rotateX(-Math.PI / 2)
  const dark = paint("#22303a", { roughness: 0.42, envMapIntensity: 0.55 })
  const white = paint("#f6f1e8", { roughness: 0.5 })
  const planks = paint("#5a4a3f", { roughness: 0.9 })
  ship.add(at(mesh(hull(0.995, 3.1, 0.06), dark), 0, -1.6, 0))
  ship.add(at(mesh(hull(1.006, 0.5, 0), paint("#a8391a", { roughness: 0.6 })), 0, -0.35, 0))
  ship.add(at(mesh(hull(1.008, 0.1, 0), white), 0, 1.12, 0))
  ship.add(at(mesh(hull(0.97, 0.05, 0), planks), 0, 1.56, 0))
  // The raised bow.
  const bow = new THREE.Shape()
  bow.moveTo(11.6, -2.42)
  bow.bezierCurveTo(13.6, -2.2, 16, -1.2, 17.5, 0)
  bow.bezierCurveTo(16, 1.2, 13.6, 2.2, 11.6, 2.42)
  bow.closePath()
  ship.add(
    at(
      mesh(
        new THREE.ExtrudeGeometry(bow, {
          depth: 0.85,
          bevelEnabled: true,
          bevelSize: 0.06,
          bevelThickness: 0.06,
          bevelSegments: 2,
          curveSegments: 24
        }).rotateX(-Math.PI / 2),
        dark
      ),
      0,
      1.5,
      0
    )
  )
  ship.add(at(mesh(slab(0.12, 2.6, 0.12, 0.04), white), 14.6, 2.3, 0))
  const mark = words("PACIFIC LINK", { color: "#f6f1e8", weight: 700, spacing: 0.06 })
  for (const side of [1, -1]) {
    const name = sheet(mark.texture, 0.95 * mark.ratio, 0.95, { roughness: 0.5 })
    name.rotation.y = side > 0 ? 0 : Math.PI
    ship.add(at(name, -3, 0.52, side * 2.98))
  }
  // The bridge and funnel, aft.
  const house = new THREE.Group()
  house.add(mesh(slab(2.5, 5.6, 4.7, 0.12), white))
  house.add(at(mesh(slab(2.9, 0.75, 6.1, 0.1), white), 0.1, 5.2, 0))
  house.add(at(mesh(slab(2.94, 0.36, 6.14, 0.05), made.glass), 0.1, 5.42, 0))
  for (let floor = 0; floor < 4; floor++) {
    house.add(at(mesh(slab(2.54, 0.22, 3.9, 0.03), made.glass), 0, 1.1 + floor * 1.02, 0))
    house.add(at(mesh(slab(1.9, 0.22, 4.74, 0.03), made.glass), 0, 1.1 + floor * 1.02, 0))
  }
  house.add(at(mesh(slab(0.14, 1.9, 0.14, 0.04), white), 0.3, 5.9, 0))
  house.add(at(mesh(slab(0.1, 0.1, 1.7, 0.04), white), 0.3, 7.2, 0))
  ship.add(at(house, -13, 1.6, 0))
  ship.add(at(mesh(slab(1.3, 4.6, 1.7, 0.25), made.orange), -15.3, 1.6, 0))
  ship.add(at(mesh(slab(1.34, 0.6, 1.74, 0.25), made.ink), -15.3, 5.7, 0))

  // The containers: ribbed steel, with doors at the ends.
  const ribs = printed(1024, 256, (context) => {
    context.fillStyle = "#808080"
    context.fillRect(0, 0, 1024, 256)
    for (let x = 24; x < 1000; x += 36) {
      const slope = context.createLinearGradient(x, 0, x + 36, 0)
      slope.addColorStop(0, "#808080")
      slope.addColorStop(0.18, "#ffffff")
      slope.addColorStop(0.5, "#ffffff")
      slope.addColorStop(0.68, "#808080")
      slope.addColorStop(1, "#808080")
      context.fillStyle = slope
      context.fillRect(x, 16, 36, 224)
    }
  }).texture
  ribs.colorSpace = THREE.NoColorSpace
  const steelBox = (color: THREE.ColorRepresentation) =>
    paint(color, { roughness: 0.55, bumpMap: ribs, bumpScale: 5, envMapIntensity: 0.35 })
  const shape = new THREE.BoxGeometry(box.long, box.tall, box.wide).translate(0, box.tall / 2, 0)
  const tones = [
    "#e6dccb",
    "#3f6b7a",
    "#a14f30",
    "#d8cdbb",
    "#56636f",
    "#c9975d",
    "#8fa7b0",
    "#efe8dc",
    "#7a5540",
    "#35596a"
  ]
  const spots = Array.from({ length: columns }, (_, column) =>
    Array.from({ length: lanes }, (_unused, lane) =>
      Array.from(
        { length: Math.max(1, (high[column] ?? 0) - (chance(column * 7 + lane, 12) > 0.72 ? 1 : 0)) },
        (_other, tier) => ({
          column,
          lane,
          tier
        })
      )
    )
  )
    .flat(2)
    .filter(({ column, lane, tier }) => column !== ours.column || lane !== ours.lane || tier !== ours.tier)
  const cargo = crowd(shape, steelBox("#ffffff"), spots.length)
  spots.forEach(({ column, lane, tier }, i) => {
    cargo.setMatrixAt(i, posed({ x: columnAt(column), y: deck + tier * (box.tall + 0.02), z: laneAt(lane) }))
    cargo.setColorAt(i, new THREE.Color(tones[Math.floor(chance(i, 21) * tones.length)]))
  })
  sent([cargo])
  ship.add(cargo)
  ship.add(at(mesh(slab(columns * 2.55 + 0.2, deck - 1.58, lanes * 1.04 + 0.1, 0.04), made.ink), 0.8, 1.58, 0))
  const our = new THREE.Group()
  our.add(mesh(shape, steelBox("#f04e06")))
  const print = words("RIDGELINE", { color: "#ffffff", weight: 700, spacing: 0.02 })
  our.add(
    at(sheet(print.texture, 0.42 * print.ratio, 0.42, { roughness: 0.5 }), 0, box.tall * 0.56, box.wide / 2 + 0.012)
  )
  const number = words("PO-1042", { color: "#ffffff", weight: 600, spacing: 0.02 })
  our.add(
    at(sheet(number.texture, 0.2 * number.ratio, 0.2, { roughness: 0.5 }), 0, box.tall * 0.24, box.wide / 2 + 0.012)
  )
  ship.add(at(our, columnAt(ours.column), deck + ours.tier * (box.tall + 0.02), laneAt(ours.lane)))

  // Gulls keeping up with it.
  const wing = (side: number) => {
    const shape = new THREE.Shape()
    shape.moveTo(-0.12, 0)
    shape.quadraticCurveTo(-0.02, side * 0.4, -0.2, side * 0.8)
    shape.quadraticCurveTo(0.14, side * 0.4, 0.14, 0)
    shape.closePath()
    return mesh(
      new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2),
      paint("#fffaf2", { side: THREE.DoubleSide, roughness: 0.8 })
    )
  }
  const gulls = Array.from({ length: 6 }, (_, i) => {
    const gull = new THREE.Group()
    const wings = [wing(1), wing(-1)]
    gull.add(...wings, mesh(new THREE.SphereGeometry(0.1, 10, 8).scale(2.4, 0.8, 0.8), white))
    group.add(gull)
    return {
      gull,
      wings,
      x: -7 + chance(i, 1) * 22,
      y: 8 + chance(i, 2) * 3.4,
      z: 3 + chance(i, 3) * 7,
      beat: 1.6 + chance(i, 4)
    }
  })

  const move = camera([
    { at: 56, eye: [2, 4.5, 8.6], look: [2.5, 4.35, 2], fov: 30, focus: 6.2, aperture: 0.06 },
    { at: 57.6, eye: [4.2, 4.7, 9.6], look: [2.4, 4.3, 2], fov: 30, focus: 7.6, aperture: 0.06 },
    { at: 59.4, eye: [23, 6.4, 31], look: [-6.4, 4.4, 6], fov: 33, focus: 38, aperture: 0.06 },
    { at: 62, eye: [30, 8.4, 34], look: [-7.8, 4.4, 6.5], fov: 33, focus: 46, aperture: 0.05 },
    { at: 64.4, eye: [36, 13, 33], look: [-8.4, 3.2, 7], fov: 33, focus: 50, aperture: 0.05 },
    { at: 66, eye: [39, 17, 30], look: [-8.6, 2.4, 7], fov: 33, focus: 52, aperture: 0.05 }
  ])
  const sailed = (t: number) => (t - from) * speed

  const pose = (t: number) => {
    const x = sailed(t)
    ship.position.set(x, Math.sin(t * 1.1) * 0.07, 0)
    ship.rotation.set(Math.sin(t * 0.8) * 0.012, 0, Math.sin(t * 0.95 + 1) * 0.006)
    above.position.x = water.position.x = spray.position.x = x
    if (water.material.uniforms.time) {
      water.material.uniforms.time.value = t * 0.55
    }
    if (spray.material.uniforms.sailed && spray.material.uniforms.time) {
      spray.material.uniforms.sailed.value = x
      spray.material.uniforms.time.value = t
    }
    gulls.forEach(({ gull, wings, ...place }, i) => {
      gull.position.set(
        x + place.x + Math.sin(t * 0.35 + i) * 1.6,
        place.y + Math.sin(t * 0.8 + i * 2) * 0.5,
        place.z + Math.cos(t * 0.3 + i) * 1.2
      )
      const flap =
        Math.sin(t * place.beat * 6.283 + i) * 0.5 * (0.35 + 0.65 * ramp(Math.sin(t * 0.9 + i * 2), -0.2, 0.5))
      wings.forEach((each, side) => {
        each.rotation.x = (side ? -1 : 1) * (flap + 0.18)
      })
    })
  }
  return {
    group,
    pose,
    shot: (t) => {
      const shot = move(t)
      shot.eye.x += sailed(t)
      shot.target.x += sailed(t)
      return shot
    },
    light: () => dusk,
    reach: (t) => ({ center: new THREE.Vector3(sailed(t) + 1, 3, 0), radius: 21 })
  }
}
