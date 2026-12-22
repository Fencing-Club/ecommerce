import { useLayoutEffect, useState } from "react"
import { continueRender, delayRender } from "remotion"
import * as THREE from "three"
import { fontsReady } from "./theme"
import { fps, scene } from "./timeline"
import { studio } from "./world/product"
import { screensReady } from "./world/screens"
import { build } from "./world/world"

// Hands the film's 3D picture over to Blender, a frame at a time: every shape, print and material once, then where each
// thing is in each frame. scripts/shoot.ts listens at `to`, and scripts/blender/shoot.py builds the same picture and
// shoots it. With `products`, it's the products' photographs instead, each frame one of them.
export type TakeProps = { to: string; frames: number[]; products?: boolean }

const hex = (color: THREE.Color) => [color.r, color.g, color.b]

const send = async (to: string, path: string, body: BodyInit) => {
  const answer = await fetch(`${to}/${path}`, { method: "POST", body })
  if (!answer.ok) {
    throw new Error(`Couldn't hand over ${path}`)
  }
}

const handOver = async ({ to, frames, products }: TakeProps) => {
  const sets = products ? undefined : build()
  const photos = products ? studio() : undefined
  const sent = new Set<string>()
  const waiting: Promise<void>[] = []
  const once = (path: string, make: () => Promise<BodyInit> | BodyInit) => {
    if (!sent.has(path)) {
      sent.add(path)
      waiting.push(Promise.resolve(make()).then((body) => send(to, path, body)))
    }
  }

  const shape = (geometry: THREE.BufferGeometry) => {
    const { position, normal, uv } = geometry.attributes
    const version = position && "version" in position ? position.version : 0
    const id = `${geometry.id}-${version}`
    once(`shape/${id}`, () => {
      if (!position || !normal) {
        throw new Error("A shape needs its points and normals")
      }
      const count = position.count
      const index = geometry.index
        ? Uint32Array.from(geometry.index.array)
        : Uint32Array.from({ length: count }, (_, i) => i)
      const head = Uint32Array.of(count, index.length, uv ? 1 : 0, 0)
      const read = (from: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number) => {
        const all = new Float32Array(count * size)
        for (let i = 0; i < count; i++) {
          for (let k = 0; k < size; k++) {
            all[i * size + k] = from.getComponent(i, k)
          }
        }
        return all
      }
      return new Blob([head, read(position, 3), read(normal, 3), uv ? read(uv, 2) : new Float32Array(), index])
    })
    return id
  }

  const print = (texture: THREE.Texture | null | undefined) => {
    if (!texture) {
      return null
    }
    const id = `${texture.id}-${texture.version}`
    once(`print/${id}`, () => {
      const canvas = texture.image
      if (!(canvas instanceof HTMLCanvasElement)) {
        throw new Error("A print has to be a canvas")
      }
      return new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't save a print"))), "image/png")
      )
    })
    return { id, repeat: [texture.repeat.x, texture.repeat.y] }
  }

  const finish = (material: THREE.Material) => {
    const shared = { name: material.name, opacity: material.transparent ? material.opacity : 1, side: material.side }
    if (material instanceof THREE.MeshPhysicalMaterial) {
      return {
        ...shared,
        color: hex(material.color),
        roughness: material.roughness,
        metalness: material.metalness,
        clearcoat: material.clearcoat,
        map: print(material.map),
        glow: hex(material.emissive).map((each) => each * material.emissiveIntensity),
        glowMap: print(material.emissiveMap),
        see: material.transparent
      }
    }
    if (material instanceof THREE.MeshBasicMaterial) {
      return { ...shared, flat: true, color: hex(material.color), map: print(material.map), see: material.transparent }
    }
    return { ...shared, custom: true }
  }

  for (const frame of frames) {
    const { section, at } = photos ? ({ section: "photo", at: frame } as const) : scene(frame / fps)
    const set = section === "photo" ? photos : sets?.[section]
    if (!set) {
      throw new Error("There's nothing to hand over")
    }
    set.pose(at)
    set.group.updateMatrixWorld(true)
    const shot = set.shot(at)
    const light = set.light(at)
    const things: unknown[] = []
    const finishes: Record<string, unknown> = {}
    const lamps: unknown[] = []
    const matrices: Float32Array<ArrayBuffer>[] = []
    let offset = 0
    const place = (array: Float32Array<ArrayBuffer>) => {
      const from = offset
      matrices.push(array)
      offset += array.length
      return from
    }
    set.group.traverseVisible((object) => {
      if (object instanceof THREE.PointLight || object instanceof THREE.SpotLight) {
        const where = object.getWorldPosition(new THREE.Vector3())
        lamps.push({
          id: object.id,
          spot: object instanceof THREE.SpotLight ? { angle: object.angle, soft: object.penumbra } : null,
          at: where.toArray(),
          to: object instanceof THREE.SpotLight ? object.target.getWorldPosition(new THREE.Vector3()).toArray() : null,
          color: hex(object.color),
          power: object.intensity
        })
      }
      if (!(object instanceof THREE.Mesh)) {
        return
      }
      const material: unknown = Array.isArray(object.material) ? object.material[0] : object.material
      if (!(material instanceof THREE.Material) || !(object.geometry instanceof THREE.BufferGeometry)) {
        return
      }
      const { count: reach } = object.geometry.drawRange
      if (reach === 0) {
        return
      }
      finishes[material.uuid] ??= finish(material)
      const crowd = object instanceof THREE.InstancedMesh ? object : undefined
      things.push({
        id: object.id,
        name: object.name,
        shape: shape(object.geometry),
        finish: material.uuid,
        reach: Number.isFinite(reach) ? reach : null,
        shadow: object.castShadow,
        hidden: !material.colorWrite,
        count: crowd ? crowd.count : null,
        matrices: place(
          crowd ? Float32Array.from(crowd.instanceMatrix.array) : Float32Array.from(object.matrixWorld.elements)
        ),
        world: crowd ? place(Float32Array.from(object.matrixWorld.elements)) : null,
        tints: crowd?.instanceColor ? place(Float32Array.from(crowd.instanceColor.array)) : null
      })
    })
    const head = JSON.stringify({
      frame,
      section,
      at,
      shot: { ...shot, eye: shot.eye.toArray(), target: shot.target.toArray() },
      light: Object.fromEntries(
        Object.entries(light).map(([key, value]) => {
          if (value instanceof THREE.Color) {
            return [key, hex(value)]
          }
          return [key, value instanceof THREE.Vector3 ? value.toArray() : value]
        })
      ),
      things,
      finishes,
      lamps
    })
    await Promise.all(waiting.splice(0))
    const words = new TextEncoder().encode(head)
    await send(to, `frame/${frame}`, new Blob([Uint32Array.of(words.length), words, ...matrices]))
  }
}

export const Take = (props: TakeProps) => {
  const [waiting] = useState(() => delayRender("Handing the picture over", { timeoutInMilliseconds: 600_000 }))
  useLayoutEffect(() => {
    Promise.all([fontsReady(), screensReady()])
      .then(() => handOver(props))
      .then(() => continueRender(waiting))
  }, [waiting, props])
  return null
}
