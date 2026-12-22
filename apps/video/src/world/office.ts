import * as THREE from "three"
import { moments, sections } from "../timeline"
import { agents } from "./agents"
import type { Light, Shot } from "./cinema"
import { bottleAt, desk } from "./desk"
import type { Materials } from "./kit"
import { listings } from "./listings"
import { reorder } from "./reorder"
import type { Page } from "./screens"
import type { Set3D } from "./set"
import { storefronts } from "./stores"

// Everything that happens at the seller's desk. Each scene brings its own things, and says what's on the screen.
export type Scene = {
  group: THREE.Group
  draw: (screen: Page, t: number) => void
  pose: (t: number) => void
  shot: (t: number) => Shot
  light: (t: number) => Light
  // How far into the night it is, from day (0) to night (1).
  dark?: (t: number) => number
  // How the best-seller stands, when it isn't still.
  hero?: (t: number) => { turn: number; at: THREE.Vector3 }
}

export const office = (made: Materials): Set3D => {
  const day = listings(made)
  const stores = storefronts(made)
  const order = reorder(made)
  const night = agents(made)
  const now = (t: number) => {
    if (t < sections.listings.to + 0.5) {
      return day
    }
    if (t < moments.warned[0] - 0.5) {
      return stores
    }
    return t < sections.reorder.to + 0.5 ? order : night
  }
  const room = desk(made, (screen, t) => now(t).draw(screen, t))
  const scenes = [day, stores, order, night]
  room.group.add(...scenes.map(({ group }) => group))
  return {
    group: room.group,
    pose: (t) => {
      const scene = now(t)
      for (const each of scenes) {
        each.group.visible = each === scene
      }
      room.pose(t, scene.dark?.(t) ?? 0)
      const stands = scene.hero?.(t) ?? { turn: -0.35, at: bottleAt }
      room.hero.position.copy(stands.at)
      room.hero.rotation.y = stands.turn
      scene.pose(t)
    },
    shot: (t) => now(t).shot(t),
    light: (t) => now(t).light(t),
    reach: () => ({ center: new THREE.Vector3(0, 0.9, -0.5), radius: 3.9 })
  }
}
