import * as THREE from "three"
import { track } from "../motion"
import type { Shot } from "./cinema"

type Key = {
  at: number
  // Where the camera is and what it looks at, as x, y, z.
  eye: readonly [number, number, number]
  look: readonly [number, number, number]
  fov?: number
  // What's sharp: how far away, or whatever it looks at.
  focus?: number
  aperture?: number
  roll?: number
  hold?: boolean
}

// A camera move through keyed shots.
export const camera = (keys: readonly Key[]) => {
  const names = ["ex", "ey", "ez", "lx", "ly", "lz", "fov", "focus", "aperture", "roll"] as const
  const move = track(
    names,
    keys.map(({ at, eye, look, fov = 30, focus, aperture = 0, roll = 0, hold }) => ({
      at,
      hold,
      ex: eye[0],
      ey: eye[1],
      ez: eye[2],
      lx: look[0],
      ly: look[1],
      lz: look[2],
      fov,
      focus: focus ?? Math.hypot(eye[0] - look[0], eye[1] - look[1], eye[2] - look[2]),
      aperture,
      roll
    }))
  )
  return (t: number): Shot => {
    const now = move(t)
    return {
      eye: new THREE.Vector3(now.ex, now.ey, now.ez),
      target: new THREE.Vector3(now.lx, now.ly, now.lz),
      fov: now.fov,
      focus: now.focus,
      aperture: now.aperture,
      roll: now.roll
    }
  }
}

// A shake that dies away after a hit.
export const shaken = (shot: Shot, since: number, strength: number, length = 0.5): Shot => {
  if (since < 0 || since > length) {
    return shot
  }
  const left = (1 - since / length) ** 2 * strength
  shot.eye.x += Math.sin(since * 71) * left
  shot.eye.y += Math.sin(since * 93 + 1) * left
  return shot
}
