import * as THREE from "three"
import { clamp } from "./easing"
import { releaseWhenGone } from "./webgl"

// What the marketing pages' 3D scenes share (./journey-world, ./waitlist-pallet, ./footer-letters): the renderer,
// pictures drawn in code, building in pieces, and giving back what they hold.

// Chance that comes out the same every time, so a scene always looks as it was designed.
export function createRandom(seed: number) {
  let state = seed
  return () => {
    state = (((Math.imul(state, 1_664_525) + 1_013_904_223) % 2 ** 32) + 2 ** 32) % 2 ** 32
    return state / 2 ** 32
  }
}

export const isHandheld = () => matchMedia("(pointer: coarse)").matches

// The renderer behind a scene, and `draw`, which throws when the browser can't draw it after all, so the page can show
// a still picture instead. `pixels` is the most the drawing buffer may hold: a phone showing the desktop site lays the
// page out several times taller than its screen, where its full pixel ratio would outgrow the GPU.
export function createRenderer(
  canvas: HTMLCanvasElement,
  { exposure, pixels, ratio = 2 }: { exposure: number; pixels: number; ratio?: number }
) {
  // A browser that won't make an anti-aliased context gets one more try without.
  const make = (antialias: boolean) =>
    new THREE.WebGLRenderer({
      canvas,
      antialias,
      alpha: true,
      powerPreference: isHandheld() ? "default" : "high-performance"
    })
  let renderer: THREE.WebGLRenderer
  try {
    renderer = make(true)
  } catch {
    renderer = make(false)
  }
  let broken = false
  renderer.debug.onShaderError = () => {
    broken = true
  }
  renderer.setClearColor(0x000000, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = exposure
  return {
    renderer,
    draw(scene: THREE.Scene, camera: THREE.Camera) {
      renderer.render(scene, camera)
      if (broken || renderer.getContext().isContextLost()) {
        throw new Error("The browser couldn't draw the scene")
      }
    },
    size(width: number, height: number) {
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, ratio, Math.sqrt(pixels / (width * height))))
      renderer.setSize(width, height, false)
    }
  }
}

// A picture drawn in code: a label, some lettering, or a surface's grain.
export function drawn(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D, width: number, height: number) => void,
  anisotropy = 4
) {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext("2d")
  if (context) {
    draw(context, width, height)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = anisotropy
  return texture
}

// Cardboard: its color, with fine fibers through it.
export function cardboard(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  color: string,
  random: () => number
) {
  context.fillStyle = color
  context.fillRect(0, 0, width, height)
  for (let i = 0; i < (width * height) / 28; i++) {
    context.fillStyle = random() > 0.5 ? "rgba(255,240,215,0.1)" : "rgba(110,70,25,0.07)"
    context.fillRect(random() * width, random() * height, 1 + random() * 8, 1)
  }
}

// A barcode's bars, different for every seed. The narrowest is `unit` wide.
export function barcode(
  context: CanvasRenderingContext2D,
  [left, top, width, height]: readonly [number, number, number, number],
  { seed = 7, unit = 2 }: { seed?: number; unit?: number } = {}
) {
  let value = seed
  const next = (most: number) => {
    value = (value * 16_807) % 2_147_483_647
    return unit + (value % most)
  }
  context.fillStyle = "#17181a"
  for (let x = left; x < left + width;) {
    const bar = next(unit * 4 - 3)
    if (x + bar <= left + width) {
      context.fillRect(x, top, bar, height)
    }
    x += bar + next(unit * 4 - 5)
  }
}

// The room a scene's surfaces reflect: colors from the ceiling down, with lamps at [x, y, width, height].
export function surroundings(colors: string[], lamps: [number, number, number, number][]) {
  const texture = drawn(512, 256, (context) => {
    const light = context.createLinearGradient(0, 0, 0, 256)
    for (const [i, color] of colors.entries()) {
      light.addColorStop(i / (colors.length - 1), color)
    }
    context.fillStyle = light
    context.fillRect(0, 0, 512, 256)
    context.fillStyle = "#ffffff"
    for (const lamp of lamps) {
      context.fillRect(...lamp)
    }
  })
  texture.mapping = THREE.EquirectangularReflectionMapping
  return texture
}

// Every texture a scene's materials use.
function texturesIn(scene: THREE.Scene) {
  const textures = new Set<THREE.Texture>()
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
      for (const material of [object.material].flat()) {
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) {
            textures.add(value)
          }
        }
      }
    }
  })
  return textures
}

// Lets the browser draw and answer the visitor between the pieces of a scene, so building one never holds up the page.
// Throws once the scene is no longer wanted.
export async function breathe(signal: AbortSignal) {
  await new Promise((resolve) => {
    setTimeout(resolve)
  })
  signal.throwIfAborted()
}

// Hands a finished scene to the GPU a piece at a time: its pictures one by one, then its shaders, which the browser
// builds on the side.
export async function warmUp(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  signal: AbortSignal
) {
  for (const texture of texturesIn(scene)) {
    renderer.initTexture(texture)
    await breathe(signal)
  }
  await renderer.compileAsync(scene, camera)
  signal.throwIfAborted()
}

// Draws a scene only while it's in view and something in it moves. `draw` gets the seconds since the last time; if it
// throws, the scene stops and `fail` takes over.
export function createLoop(draw: (seconds: number) => void, moving: () => boolean, fail: () => void) {
  let task = 0
  let last = 0
  let awake = 0
  let seen = false
  const tick = (now: number) => {
    task = 0
    const seconds = last ? clamp((now - last) / 1000, 0.001, 0.034) : 1 / 60
    last = now
    try {
      draw(seconds)
    } catch {
      fail()
      return
    }
    awake = moving() ? 0.4 : awake - seconds
    if (seen && awake > 0) {
      task = requestAnimationFrame(tick)
    } else {
      last = 0
    }
  }
  const wake = () => {
    awake = 0.4
    if (seen) {
      task ||= requestAnimationFrame(tick)
    }
  }
  return {
    wake,
    see(next: boolean) {
      seen = next
      wake()
    },
    stop() {
      seen = false
      cancelAnimationFrame(task)
    }
  }
}

// Gives back everything a scene holds on the GPU.
export function dispose(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  for (const texture of texturesIn(scene)) {
    texture.dispose()
  }
  scene.environment?.dispose()
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
      object.geometry.dispose()
      for (const material of [object.material].flat()) {
        material.dispose()
      }
    }
    if (object instanceof THREE.InstancedMesh || object instanceof THREE.DirectionalLight) {
      object.dispose()
    }
  })
  renderer.dispose()
  releaseWhenGone(renderer.domElement, renderer.getContext())
}
