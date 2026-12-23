import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js"

// The film's camera. Every frame is the average of many quick exposures, each from a slightly different point on the
// lens, moment of the shutter, spot on the pixel and place in the lights. That gives real depth of field, motion blur,
// smooth edges, soft shadows and the soft contact shading under things, all from one simple render.

// Where the camera is and what it holds sharp.
export type Shot = {
  eye: THREE.Vector3
  target: THREE.Vector3
  fov: number
  // How far away things are sharp, and how wide the lens opens: 0 keeps everything sharp.
  focus: number
  aperture: number
  // Leans the horizon, in radians.
  roll?: number
}

// The light a moment plays in.
export type Light = {
  // The horizon behind everything, which the floor fades into, and the color it rises to overhead.
  backdrop: THREE.Color
  above: THREE.Color
  // A glow in the air behind the subject: its color and strength, the place it's behind and how wide it spreads.
  halo: THREE.Color
  haloPower: number
  haloAt: THREE.Vector3
  haloSize: number
  // The floor's own color, and how much of the world it mirrors, from none (0) to all of it (1).
  floor: THREE.Color
  gloss: number
  // A light from behind that draws the edges of things.
  rim: THREE.Color
  rimPower: number
  rimFrom: THREE.Vector3
  // The sun: its color, strength, the direction it comes from and how large it is, which softens its shadows.
  sun: THREE.Color
  sunPower: number
  sunFrom: THREE.Vector3
  sunSize: number
  // The sky all around, which fills the shadows and darkens corners it can't reach.
  sky: THREE.Color
  skyPower: number
  // What metal and gloss reflect.
  reflections: number
  // Where the floor starts to fade, and where it's gone.
  haze: readonly [number, number]
  exposure: number
  vignette: number
  bloom: number
}

// The part of the world that shadows are drawn for.
export type Reach = { center: THREE.Vector3; radius: number }

export type Take = { shot: Shot; light: Light; reach: Reach }

const halton = (index: number, base: number) => {
  let result = 0
  let fraction = 1 / base
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    result += fraction * (i % base)
    fraction /= base
  }
  return result
}

const quad = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, blending = false) =>
  new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      transparent: blending,
      blending: blending ? THREE.CustomBlending : THREE.NoBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor
    })
  )

// A photographer's studio for metal to reflect: a bright ceiling, two tall strip lights and dark gaps between them.
const studio = (renderer: THREE.WebGLRenderer) => {
  const room = new THREE.Scene()
  const card = (color: string, power: number, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) })
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.05), material)
    mesh.position.set(x, y, z)
    room.add(mesh)
  }
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(30, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader:
        "varying vec3 way; void main() { way = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader:
        "varying vec3 way; void main() { vec3 low = vec3(0.50, 0.41, 0.33); vec3 mid = vec3(0.34, 0.30, 0.27); vec3 high = vec3(0.95, 0.90, 0.84); vec3 c = mix(low, mid, smoothstep(-0.5, 0.05, way.y)); c = mix(c, high, smoothstep(0.1, 0.95, way.y)); gl_FragColor = vec4(c, 1.0); }"
    })
  )
  room.add(shell)
  card("#fff6ea", 9, 0, 14, 2, 14, 0.4, 9)
  card("#fff4e6", 13, -11, 5, 7, 0.4, 14, 3.4)
  card("#ffe9d2", 7, 12, 4, 3, 0.4, 12, 2.2)
  card("#ffffff", 5, 3, 5, 14, 2.2, 10, 0.4)
  card("#15110e", 1, -6.5, 3, 12, 3.4, 14, 0.3)
  card("#15110e", 1, 9, 3, 11, 3, 14, 0.3)
  const generator = new THREE.PMREMGenerator(renderer)
  const { texture } = generator.fromScene(room, 0.015, 0.1, 100)
  generator.dispose()
  return texture
}

// The air's color looking one way: the horizon's, rising to the one overhead, with the glow behind the subject.
const airAt = /* glsl */ `
  uniform vec3 horizon; uniform vec3 above; uniform vec3 halo; uniform vec3 way; uniform float size;
  vec3 airAt(vec3 to) {
    float off = acos(clamp(dot(to, way), -1.0, 1.0)) / size;
    return mix(horizon, above, smoothstep(0.0, 0.42, abs(to.y))) + halo * (0.7 * exp(-off * off * 2.4) + 0.3 * exp(-off * 1.7));
  }`
const air = () => {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      horizon: { value: new THREE.Color() },
      above: { value: new THREE.Color() },
      halo: { value: new THREE.Color() },
      way: { value: new THREE.Vector3() },
      size: { value: 1 }
    },
    vertexShader:
      "varying vec3 look; void main() { look = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec3 look;
      ${airAt}
      void main() { gl_FragColor = vec4(airAt(normalize(look)), 1.0); }`
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(200, 48, 32), material)
  mesh.renderOrder = -1
  mesh.frustumCulled = false
  return { mesh, material }
}

const neutral = /* glsl */ `
  vec3 film(vec3 color) {
    float start = 0.8 - 0.04;
    float low = min(color.r, min(color.g, color.b));
    float offset = low < 0.08 ? low - 6.25 * low * low : 0.04;
    color -= offset;
    float peak = max(color.r, max(color.g, color.b));
    if (peak < start) return color;
    float d = 1.0 - start;
    float next = 1.0 - d * d / (peak + d - start);
    color *= next / peak;
    float g = 1.0 - 1.0 / (0.15 * (peak - next) + 1.0);
    return mix(color, vec3(next), g);
  }`

export class Cinema {
  readonly scene = new THREE.Scene()
  private readonly renderer: THREE.WebGLRenderer
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.05, 400)
  private readonly sun = new THREE.DirectionalLight()
  private readonly dome = new THREE.DirectionalLight()
  private readonly fill = new THREE.HemisphereLight()
  private readonly rim = new THREE.DirectionalLight()
  private readonly air = air()
  // The floor's reflection: the world seen from under the floor, looking up.
  private readonly below = new THREE.PerspectiveCamera(30, 1, 0.05, 400)
  private readonly mirror: THREE.WebGLRenderTarget
  private readonly polish = {
    mirror: { value: null as THREE.Texture | null },
    mirrored: { value: new THREE.Matrix4() },
    gloss: { value: 0 },
    smear: { value: new THREE.Vector2() }
  }
  private readonly fog = new THREE.Fog("#fff", 10, 60)
  private readonly reflected: THREE.Texture
  // Every shiny material and how much of the studio it reflects at full strength.
  private readonly shiny = new Map<THREE.MeshPhysicalMaterial, number>()
  private readonly exposure: THREE.WebGLRenderTarget
  private readonly average: THREE.WebGLRenderTarget
  private readonly glow: THREE.WebGLRenderTarget
  private readonly add: FullScreenQuad
  private readonly bright: FullScreenQuad
  private readonly develop: FullScreenQuad

  constructor(
    canvas: HTMLCanvasElement,
    private readonly width: number,
    private readonly height: number,
    private readonly floor: THREE.MeshPhysicalMaterial
  ) {
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance"
    })
    renderer.setPixelRatio(1)
    renderer.setSize(width, height, false)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.toneMapping = THREE.NoToneMapping
    renderer.autoClear = true
    this.renderer = renderer
    this.camera.aspect = this.below.aspect = width / height
    this.reflected = studio(renderer)
    this.scene.fog = this.fog
    for (const light of [this.sun, this.dome]) {
      light.castShadow = true
      light.shadow.mapSize.setScalar(2048)
      light.shadow.radius = 2.5
      light.shadow.bias = -0.0002
      light.shadow.normalBias = 0.02
      this.scene.add(light, light.target)
    }
    this.scene.add(this.fill, this.rim, this.rim.target, this.air.mesh)
    renderer.shadowMap.autoUpdate = false
    const options = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false }
    this.exposure = new THREE.WebGLRenderTarget(width, height, { ...options, depthBuffer: true })
    this.average = new THREE.WebGLRenderTarget(width, height, options)
    this.glow = new THREE.WebGLRenderTarget(width / 2, height / 2, {
      ...options,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter
    })
    this.mirror = new THREE.WebGLRenderTarget(width / 2, height / 2, { ...options, depthBuffer: true })
    this.polish.mirror.value = this.mirror.texture
    floor.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.polish, this.air.material.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace("void main() {", "uniform mat4 mirrored; varying vec4 inMirror; varying vec3 onFloor;\nvoid main() {")
        .replace(
          "#include <project_vertex>",
          `#include <project_vertex>
          onFloor = (modelMatrix * vec4(transformed, 1.0)).xyz;
          inMirror = mirrored * vec4(onFloor, 1.0);`
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "void main() {",
          `uniform sampler2D mirror; uniform float gloss; uniform vec2 smear; varying vec4 inMirror; varying vec3 onFloor;
          ${airAt}
          void main() {`
        )
        .replace(
          "#include <opaque_fragment>",
          `float glance = pow(1.0 - saturate(dot(normal, geometryViewDir)), 3.0);
          vec3 seen = texture2D(mirror, inMirror.xy / inMirror.w + smear).rgb;
          outgoingLight = mix(outgoingLight, seen, clamp(gloss * (0.45 + 0.75 * glance), 0.0, 1.0));
          #include <opaque_fragment>`
        )
        // Far off, the floor fades into the air right behind it, glow and all, so there's no line where they meet.
        .replace(
          "#include <fog_fragment>",
          `float far = smoothstep(fogNear, fogFar, vFogDepth);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, airAt(normalize(onFloor - cameraPosition)), far);`
        )
    }
    this.add = quad(
      { source: { value: this.exposure.texture }, share: { value: 1 } },
      "varying vec2 at; uniform sampler2D source; uniform float share; void main() { gl_FragColor = vec4(min(texture2D(source, at).rgb, vec3(24.0)) * share, share); }",
      true
    )
    this.bright = quad(
      { source: { value: this.average.texture } },
      "varying vec2 at; uniform sampler2D source; void main() { vec3 c = texture2D(source, at).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(1.0, 2.2, l), 1.0); }"
    )
    this.develop = quad(
      {
        source: { value: this.average.texture },
        glow: { value: this.glow.texture },
        exposure: { value: 1 },
        vignette: { value: 0 },
        bloom: { value: 0 },
        grain: { value: 0 }
      },
      `varying vec2 at;
      uniform sampler2D source; uniform sampler2D glow;
      uniform float exposure; uniform float vignette; uniform float bloom; uniform float grain;
      ${neutral}
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      vec3 soft(float level) {
        vec2 d = exp2(level) / vec2(960.0, 540.0) * 0.6;
        return 0.25 * (textureLod(glow, at + d * vec2(1.0, 0.4), level).rgb + textureLod(glow, at + d * vec2(-0.4, 1.0), level).rgb
          + textureLod(glow, at + d * vec2(-1.0, -0.4), level).rgb + textureLod(glow, at + d * vec2(0.4, -1.0), level).rgb);
      }
      void main() {
        vec3 color = texture2D(source, at).rgb;
        color += bloom * (soft(1.5) * 0.3 + soft(3.0) * 0.3 + soft(4.2) * 0.25 + soft(5.4) * 0.15);
        vec2 off = (at - 0.5) * vec2(1.0, 0.8);
        color *= exposure * (1.0 - vignette * smoothstep(0.12, 0.62, dot(off, off) * 2.0));
        color = film(max(color, 0.0));
        color = mix(color * 12.92, 1.055 * pow(max(color, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, color));
        float noise = hash(gl_FragCoord.xy + grain * 61.7) - 0.5;
        gl_FragColor = vec4(color + noise * 0.016, 1.0);
      }`
    )
  }

  // Puts a set in the world, and the studio in its reflections.
  add3D(group: THREE.Object3D) {
    this.scene.add(group)
    group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (material instanceof THREE.MeshPhysicalMaterial && !this.shiny.has(material)) {
            this.shiny.set(material, material.envMapIntensity)
            material.envMap = material.envMapIntensity > 0 ? this.reflected : null
          }
        }
      }
    })
  }

  // Shoots one frame. `take` poses the world for a moment and says how to shoot it; it's asked for `moments` of them
  // across the open shutter, `shutter` seconds long.
  shoot(t: number, take: (t: number) => Take, samples: number, moments: number, shutter: number) {
    const { renderer, camera, sun, dome, fill, fog, scene } = this
    renderer.setRenderTarget(this.average)
    renderer.setClearColor(0x000000, 0)
    renderer.clear()
    const right = new THREE.Vector3()
    const up = new THREE.Vector3()
    const ahead = new THREE.Vector3()
    const from = new THREE.Vector3()
    let now = take(t)
    let posed = -1
    for (let i = 0; i < samples; i++) {
      const moment = Math.floor((i / samples) * moments)
      if (moment !== posed) {
        posed = moment
        now = take(moments > 1 ? t + shutter * ((moment + 0.5) / moments - 0.5) : t)
        scene.updateMatrixWorld()
      }
      const { shot, light, reach } = now
      const n = i + 1
      // The lens: a point on its disc, still looking at the plane of focus.
      const angle = halton(n, 2) * Math.PI * 2
      const spread = Math.sqrt(halton(n, 3)) * shot.aperture
      ahead.copy(shot.target).sub(shot.eye).normalize()
      right.crossVectors(ahead, THREE.Object3D.DEFAULT_UP).normalize()
      up.crossVectors(right, ahead)
      if (shot.roll) {
        up.applyAxisAngle(ahead, shot.roll)
        right.crossVectors(ahead, up)
      }
      const sharp = from.copy(shot.eye).addScaledVector(ahead, shot.focus)
      camera.position
        .copy(shot.eye)
        .addScaledVector(right, Math.cos(angle) * spread)
        .addScaledVector(up, Math.sin(angle) * spread)
      camera.up.copy(up)
      camera.lookAt(sharp)
      camera.fov = shot.fov
      camera.setViewOffset(this.width, this.height, halton(n, 5) - 0.5, halton(n, 7) - 0.5, this.width, this.height)
      camera.updateProjectionMatrix()

      const place = (lamp: THREE.DirectionalLight, way: THREE.Vector3) => {
        lamp.target.position.copy(reach.center)
        lamp.position.copy(reach.center).addScaledVector(way, reach.radius * 3)
        const view = lamp.shadow.camera
        view.left = view.bottom = -reach.radius
        view.right = view.top = reach.radius
        view.near = 0.1
        view.far = reach.radius * 6
        view.updateProjectionMatrix()
      }
      // The sun: a spot on its disc.
      const turn = halton(n, 11) * Math.PI * 2
      const wide = Math.sqrt(halton(n, 13)) * light.sunSize
      const way = light.sunFrom.clone().normalize()
      const side = new THREE.Vector3(0, 1, 0).cross(way).normalize()
      const rise = way.clone().cross(side)
      place(
        sun,
        way
          .addScaledVector(side, Math.cos(turn) * wide)
          .addScaledVector(rise, Math.sin(turn) * wide)
          .normalize()
      )
      sun.color.copy(light.sun)
      sun.intensity = light.sunPower
      // The sky: a direction anywhere overhead, more often from high up.
      const around = ((i + 0.5) * 2.399963) % (Math.PI * 2)
      const out = Math.sqrt((i + 0.5) / samples) * 0.94
      place(dome, new THREE.Vector3(Math.cos(around) * out, Math.sqrt(1 - out * out), Math.sin(around) * out))
      dome.color.copy(light.sky)
      dome.intensity = light.skyPower
      fill.color.copy(light.sky)
      fill.groundColor.copy(light.backdrop)
      fill.intensity = light.skyPower * 0.22
      for (const [material, share] of this.shiny) {
        material.envMapIntensity = share * light.reflections
      }
      const { rim, polish, below } = this
      const { uniforms } = this.air.material
      rim.color.copy(light.rim)
      rim.intensity = light.rimPower
      rim.target.position.copy(reach.center)
      rim.position.copy(reach.center).addScaledVector(light.rimFrom.clone().normalize(), reach.radius * 3)
      this.air.mesh.position.copy(camera.position)
      uniforms.horizon?.value.copy(light.backdrop)
      uniforms.above?.value.copy(light.above)
      uniforms.halo?.value.copy(light.halo).multiplyScalar(light.haloPower)
      if (uniforms.size) {
        uniforms.size.value = light.haloSize
      }
      const glow = uniforms.way?.value
      glow?.copy(light.haloAt).sub(camera.position).normalize()
      this.floor.color.copy(light.floor)
      polish.gloss.value = light.gloss
      fog.color.copy(light.backdrop)
      fog.near = light.haze[0]
      fog.far = light.haze[1]

      renderer.setClearColor(light.backdrop, 1)
      renderer.shadowMap.needsUpdate = true
      if (light.gloss > 0) {
        // The world upside down, for the floor to mirror. It's a little smeared, more up and down than across, as in
        // polished stone.
        below.position.copy(camera.position).y *= -1
        below.up.copy(up).y *= -1
        below.fov = shot.fov
        below.lookAt(sharp.x, -sharp.y, sharp.z)
        below.updateProjectionMatrix()
        below.updateMatrixWorld()
        polish.mirrored.value
          .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
          .multiply(below.projectionMatrix)
          .multiply(below.matrixWorldInverse)
        const blur = Math.sqrt(halton(n, 17))
        const spin = halton(n, 19) * Math.PI * 2
        polish.smear.value.set(Math.cos(spin) * blur * 0.0035, Math.sin(spin) * blur * 0.011)
        this.floor.visible = false
        glow?.copy(light.haloAt).sub(below.position).normalize()
        this.air.mesh.position.copy(below.position)
        renderer.setRenderTarget(this.mirror)
        renderer.clear()
        renderer.render(scene, below)
        this.floor.visible = true
        this.air.mesh.position.copy(camera.position)
        glow?.copy(light.haloAt).sub(camera.position).normalize()
      }
      renderer.setRenderTarget(this.exposure)
      renderer.clear()
      renderer.render(scene, camera)
      renderer.autoClear = false
      this.uniform(this.add, "share", 1 / samples)
      renderer.setRenderTarget(this.average)
      this.add.render(renderer)
      renderer.autoClear = true
    }
    renderer.setRenderTarget(this.glow)
    this.bright.render(renderer)
    this.uniform(this.develop, "exposure", now.light.exposure)
    this.uniform(this.develop, "vignette", now.light.vignette)
    this.uniform(this.develop, "bloom", now.light.bloom)
    this.uniform(this.develop, "grain", Math.round(t * 60) % 997)
    renderer.setRenderTarget(null)
    this.develop.render(renderer)
  }

  private uniform(pass: FullScreenQuad, name: string, value: number) {
    const material = pass.material
    if (material instanceof THREE.ShaderMaterial && material.uniforms[name]) {
      material.uniforms[name].value = value
    }
  }
}

// Where a point in the world lands in the picture, in pixels, for a shot.
export const locate = (shot: Shot, point: THREE.Vector3, width: number, height: number) => {
  const camera = new THREE.PerspectiveCamera(shot.fov, width / height, 0.05, 400)
  camera.position.copy(shot.eye)
  camera.lookAt(shot.target)
  if (shot.roll) {
    camera.rotateZ(-shot.roll)
  }
  camera.updateMatrixWorld()
  const at = point.clone().project(camera)
  return { x: ((at.x + 1) / 2) * width, y: ((1 - at.y) / 2) * height, behind: at.z > 1 }
}
