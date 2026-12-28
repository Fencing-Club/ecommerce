import type * as THREE from "three"
import type { Light, Reach, Shot } from "./cinema"

// One of the film's sets: its things, how they stand at a moment, and how that moment is shot and lit.
export type Set3D = {
  group: THREE.Group
  pose: (t: number) => void
  shot: (t: number) => Shot
  light: (t: number) => Light
  reach: (t: number) => Reach
}
