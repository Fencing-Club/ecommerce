import * as THREE from "three"
import { Water } from "three/addons/objects/Water.js"
import { chance, ramp } from "../motion"
import { sections } from "../timeline"
import { camera } from "./camera"
import type { Light } from "./cinema"
import { type Materials, mesh, paint, printed } from "./kit"
import { sunrise } from "./light"
import { port, portShot } from "./port"
import type { Set3D } from "./set"
import { freighter } from "./ship"

// The order at the port, then at sea: a loaded ship at the end of the day, with the order's orange container on the near
// side.

const speed = 4.2
const from = sections.voyage.from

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
  dome.material.name = "sky"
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
  water.material.name = "sea"
  if (water.material.uniforms.size) {
    water.material.uniforms.size.value = 8
  }
  group.add(water)
  const spray = foam()
  spray.position.y = 0.03
  spray.material.name = "foam"
  group.add(spray)

  const { ship, our } = freighter(made)
  group.add(ship)
  const quay = port(made)
  group.add(quay.group)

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
  const feathers = paint("#f6f1e8", { roughness: 0.5 })
  const gulls = Array.from({ length: 6 }, (_, i) => {
    const gull = new THREE.Group()
    const wings = [wing(1), wing(-1)]
    gull.add(...wings, mesh(new THREE.SphereGeometry(0.1, 10, 8).scale(2.4, 0.8, 0.8), feathers))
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
    { at: from, eye: [2, 4.5, 8.6], look: [2.5, 4.35, 2], fov: 30, focus: 6.2, aperture: 0.06 },
    { at: from + 1.4, eye: [4.2, 4.7, 9.6], look: [2.4, 4.3, 2], fov: 30, focus: 7.6, aperture: 0.06 },
    { at: from + 2.9, eye: [23, 6.4, 31], look: [-6.4, 4.4, 6], fov: 33, focus: 38, aperture: 0.06 },
    { at: from + 5.2, eye: [30, 8.4, 34], look: [-7.8, 4.4, 6.5], fov: 33, focus: 46, aperture: 0.05 },
    { at: from + 7.4, eye: [36, 13, 33], look: [-8.4, 3.2, 7], fov: 33, focus: 50, aperture: 0.05 },
    { at: sections.voyage.to, eye: [39, 17, 30], look: [-8.6, 2.4, 7], fov: 33, focus: 52, aperture: 0.05 }
  ])
  const sailed = (t: number) => Math.max(0, t - from) * speed

  const pose = (t: number) => {
    const x = sailed(t)
    const docked = t < from
    quay.group.visible = docked
    our.visible = !docked
    spray.visible = !docked
    if (docked) {
      quay.pose(t)
    }
    // It rolls once it's out at sea.
    const rolls = ramp(t, from, from + 2)
    ship.position.set(x, Math.sin(t * 1.1) * 0.07 * rolls, 0)
    ship.rotation.set(Math.sin(t * 0.8) * 0.012 * rolls, 0, Math.sin(t * 0.95 + 1) * 0.006 * rolls)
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
      if (t < from) {
        return portShot(t)
      }
      const shot = move(t)
      shot.eye.x += sailed(t)
      shot.target.x += sailed(t)
      return shot
    },
    light: () => dusk,
    reach: (t) =>
      t < from
        ? { center: new THREE.Vector3(portShot(t).target.x, 2.6, 5), radius: 7 }
        : { center: new THREE.Vector3(sailed(t) + 1, 3, 0), radius: 21 }
  }
}
