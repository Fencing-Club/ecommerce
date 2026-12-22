import * as THREE from "three"
import { mixed } from "../motion"
import type { Light } from "./cinema"

const color = (value: string) => new THREE.Color(value)

// The film's chapters, each in its own light: the best-seller at night, the stores by the sea, the alarm when it sells
// out, and Copacker coming up like the sun.

// A big, bright warehouse: cool gray, with warm sun across it, which steel, card and orange stand out in.
export const tide: Light = {
  backdrop: color("#8b9aa0"),
  above: color("#3b474d"),
  halo: color("#f3ead9"),
  haloPower: 0.35,
  haloAt: new THREE.Vector3(0, 2, -30),
  haloSize: 0.5,
  floor: color("#747b7d"),
  gloss: 0.6,
  rim: color("#ffe2c4"),
  rimPower: 1.6,
  rimFrom: new THREE.Vector3(0.9, 0.8, -1),
  sun: color("#fff2e2"),
  sunPower: 2.7,
  sunFrom: new THREE.Vector3(-0.75, 1.15, 0.62),
  sunSize: 0.075,
  sky: color("#e6edee"),
  skyPower: 0.8,
  reflections: 1,
  haze: [22, 90],
  exposure: 1.04,
  vignette: 0.32,
  bloom: 0.24
}

// Morning: a warm sky with the sun coming up behind the subject.
export const sunrise: Light = {
  ...tide,
  backdrop: color("#ff9a55"),
  above: color("#d2430f"),
  halo: color("#ffe3b0"),
  haloPower: 0.85,
  haloSize: 0.42,
  floor: color("#f07a36"),
  gloss: 0.36,
  rim: color("#fff0d2"),
  rimPower: 2.2,
  sun: color("#fff4e4"),
  sunPower: 2.5,
  sky: color("#ffe2c8"),
  skyPower: 1.15,
  bloom: 0.3
}

// Copacker's own orange, floor to ceiling.
export const vivid: Light = {
  ...sunrise,
  backdrop: color("#f4560e"),
  above: color("#b92f00"),
  halo: color("#ffb070"),
  haloPower: 0.7,
  haloSize: 0.6,
  floor: color("#e64a08"),
  gloss: 0.4
}

// After dark: charcoal, for things that glow.
export const ink: Light = {
  ...tide,
  backdrop: color("#1d2327"),
  above: color("#0a0d0f"),
  halo: color("#7a6a58"),
  haloPower: 0.35,
  haloSize: 0.45,
  floor: color("#2c3135"),
  gloss: 0.6,
  rim: color("#ffb27a"),
  rimPower: 2.4,
  sun: color("#ffe6cd"),
  sunPower: 1.9,
  sky: color("#b9c4ca"),
  skyPower: 0.5,
  reflections: 0.8,
  vignette: 0.42,
  bloom: 0.5
}

// A dark room with one low lamp behind the subject, which draws its outline.
export const night: Light = {
  ...tide,
  backdrop: color("#1c0f08"),
  above: color("#050302"),
  halo: color("#ff7a2c"),
  haloPower: 0.5,
  haloSize: 0.3,
  floor: color("#2a1a10"),
  gloss: 0.7,
  rim: color("#ff9a55"),
  rimPower: 3,
  sun: color("#ffb070"),
  sunPower: 0.95,
  sunFrom: new THREE.Vector3(1.1, 0.75, -0.9),
  sunSize: 0.05,
  sky: color("#5b4a40"),
  skyPower: 0.12,
  reflections: 0.5,
  haze: [4, 14],
  exposure: 1,
  vignette: 0.5,
  bloom: 0.5
}

// The warehouse gone wrong: the lamps down, and a red glow at the back of it.
export const alarm: Light = {
  ...night,
  backdrop: color("#241816"),
  above: color("#0b0808"),
  halo: color("#e0341a"),
  haloPower: 0.5,
  haloSize: 0.7,
  floor: color("#4b403c"),
  gloss: 0.8,
  rim: color("#ff4a30"),
  rimPower: 2,
  sun: color("#ff4a30"),
  sunPower: 0.62,
  sunFrom: new THREE.Vector3(0.1, 1.2, -0.5),
  sky: color("#6b1b12"),
  skyPower: 0.16,
  reflections: 0.2,
  haze: [4, 17],
  vignette: 0.75
}

// The app after dark, with something wrong.
export const warning: Light = {
  ...ink,
  backdrop: color("#5a160c"),
  above: color("#1a0503"),
  halo: color("#d8401f"),
  haloPower: 0.6,
  floor: color("#3d0f08"),
  rim: color("#ff8a5c"),
  vignette: 0.26
}

// The same light with the glow behind somewhere else.
export const behind = (light: Light, x: number, y: number, z: number, size = light.haloSize): Light => ({
  ...light,
  haloAt: new THREE.Vector3(x, y, z),
  haloSize: size
})

// Between two lights.
export const blend = (a: Light, b: Light, x: number): Light => {
  if (x <= 0) {
    return a
  }
  if (x >= 1) {
    return b
  }
  const mix = (from: number, to: number) => mixed(from, to, x)
  const tint = (from: THREE.Color, to: THREE.Color) => from.clone().lerp(to, x)
  const move = (from: THREE.Vector3, to: THREE.Vector3) => from.clone().lerp(to, x)
  return {
    backdrop: tint(a.backdrop, b.backdrop),
    above: tint(a.above, b.above),
    halo: tint(a.halo, b.halo),
    haloPower: mix(a.haloPower, b.haloPower),
    haloAt: move(a.haloAt, b.haloAt),
    haloSize: mix(a.haloSize, b.haloSize),
    floor: tint(a.floor, b.floor),
    gloss: mix(a.gloss, b.gloss),
    rim: tint(a.rim, b.rim),
    rimPower: mix(a.rimPower, b.rimPower),
    rimFrom: move(a.rimFrom, b.rimFrom),
    sun: tint(a.sun, b.sun),
    sunPower: mix(a.sunPower, b.sunPower),
    sunFrom: move(a.sunFrom, b.sunFrom),
    sunSize: mix(a.sunSize, b.sunSize),
    sky: tint(a.sky, b.sky),
    skyPower: mix(a.skyPower, b.skyPower),
    reflections: mix(a.reflections, b.reflections),
    haze: [mix(a.haze[0], b.haze[0]), mix(a.haze[1], b.haze[1])],
    exposure: mix(a.exposure, b.exposure),
    vignette: mix(a.vignette, b.vignette),
    bloom: mix(a.bloom, b.bloom)
  }
}
