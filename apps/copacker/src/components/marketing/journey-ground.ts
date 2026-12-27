import * as THREE from "three"
import { type Kit, palette } from "./journey-kit"
import { createRandom } from "./scene-kit"

// The board the journey's world stands on (./journey-world): two shores with their roads, sheds and stacked containers,
// and the sea between them.

// The far sheds and the container stacks are scattered by chance, from this point on. It's picked for how they fall.
const scatter = 503_830_353

export function buildGround(kit: Kit) {
  const { scene, matte, paint, put, block, small, row, contact, rounded, coats } = kit
  const random = createRandom(scatter)

  // Each shore's concrete, its painted lanes and its curbs.
  for (const middle of [-33, 67]) {
    small(scene, middle, -0.66, 0, 66, 1.28, 108, matte.asphalt)
    for (const z of [2.17, 3.83]) {
      small(scene, middle, 0.061, z, 66, 0.008, 0.041, matte.signal)
    }
    for (let i = 0; i < 23; i++) {
      const x = middle - 32 + i * 2.85
      small(scene, x, 0.011, 5.6, 0.038, 0.012, 2.15, matte.paintLine).rotation.y = -0.35
      small(scene, x, 0.009, 4.18, 2.52, 0.009, 0.045, matte.paintLine)
      small(scene, x, 0.012, -9.8, 0.044, 0.012, 2.3, matte.signal)
    }
    for (const z of [-14, 11.5, 16.8]) {
      small(scene, middle, -0.007, z, 66, 0.04, 2.4, matte.road)
      row(scene, [middle - 32, 0.018, z], [0.87, 0.009, 0.043], matte.paintLine, 27, [2.5, 0, 0])
    }
  }
  // The quays' edges, with their fenders.
  for (const x of [-0.36, 34.36]) {
    small(scene, x, -0.39, 0, 0.66, 0.84, 85, matte.quay)
    for (let i = -17; i < 18; i++) {
      const z = i * 1.84
      small(scene, x, 0.053, z, 0.17, 0.104, 1.69, matte.obsidian)
      small(scene, x, 0.111, z, 0.16, 0.015, 0.74, matte.signal)
      small(scene, x + (x > 0 ? -0.32 : 0.32), -0.15, z, 0.24, 0.62, 0.52, matte.obsidian)
    }
  }
  // Where the order's pallets stand, marked out on the ground.
  for (const x of [-22.4, -20, -17.6, -15.2]) {
    for (const z of [-0.56, 1.56]) {
      small(scene, x, 0.017, z, 2.16, 0.015, 0.048, matte.signal)
    }
    for (const dx of [-1.08, 1.08]) {
      small(scene, x + dx, 0.017, 0.5, 0.048, 0.015, 2.16, matte.signal)
    }
    contact(scene, [x, 0.024, 0.5], 3.44, 3.45)
  }

  const shed = (x: number, z: number, w: number) => {
    small(scene, x, 1.65, z, w, 3.32, 4.44, matte.metal)
    small(scene, x, 3.37, z, w + 0.14, 0.14, 4.58, matte.graphite)
    row(scene, [x - w / 2, 3.46, z], [0.043, 0.037, 4.45], matte.zinc, Math.floor(w / 0.26), [0.26, 0, 0])
    for (let i = 0; i < w - 1; i += 1.95) {
      const middle = x - w / 2 + i + 1.15
      small(scene, middle, 1.18, z + 2.23, 1.54, 2.35, 0.08, matte.obsidian)
      small(scene, middle, 2.45, z + 2.27, 0.78, 0.038, 0.08, matte.lamp)
      row(scene, [middle, 0.35, z + 2.285], [1.5, 0.024, 0.025], matte.metal, 8, [0, 0.23, 0])
    }
    contact(scene, [x, 0.024, z], w + 3, 8)
  }
  for (let i = 0; i < 6; i++) {
    shed(-38 + i * 6.5, -18 - random(), 6.41)
    shed(37 + i * 6.6, -18 - random(), 6.5)
  }
  shed(-29, -5.2, 8)
  shed(-15, -10.85, 7)
  shed(51, -9.95, 8)

  const lightPole = (x: number, z: number, height: number) => {
    small(scene, x, height * 0.5, z, 0.065, height, 0.065, matte.metal)
    small(scene, x, 0.36, z, 0.24, 0.72, 0.24, matte.graphite)
    small(scene, x, height, z, 0.72, 0.12, 0.21, matte.obsidian)
    small(scene, x, height - 0.045, z + 0.11, 0.65, 0.056, 0.04, matte.lamp)
  }
  for (const x of [-24.4, -12.7, -4, 36.8, 46.1, 54.8, 63.2]) {
    lightPole(x, -3, 3.38)
    lightPole(x, 6.34, 2.67)
  }

  put(block(25, 1.6, 20, matte.land, 0.5), -12.5, -1.6, 0)
  put(block(31, 1.6, 20, matte.land, 0.5), 49.5, -1.6, 0)
  put(block(34.6, 1.22, 19.4, paint("#d8431d"), 0.3), 17, -2.6, 0)
  put(block(1.2, 0.08, 19.2, matte.quay, 0.03), -0.7, 0, 0)
  put(block(1.2, 0.08, 19.2, matte.quay, 0.03), 34.7, 0, 0)
  put(block(23.4, 0.05, 1.8, matte.road, 0.02), -13, 0, 3)
  put(block(1.8, 0.05, 6.1, matte.road, 0.02), -8, 0, -0.95)
  put(block(29.4, 0.05, 1.8, matte.road, 0.02), 49.9, 0, 3)
  for (const x of [50.5, 60]) {
    put(block(2.4, 0.05, 1.3, matte.road, 0.02), x, 0, 1.55)
  }
  // The yard in front of customs, a little lower than the road so the two never flicker where they meet.
  put(block(7.4, 0.04, 4.3, matte.road, 0.02), 41.8, 0, -0.1)
  // Dashes down the middle of the roads.
  const dashes = [-23, -20, -17, -14, -11, -5, -2, 37, 40, 43, 46, 49, 52, 55, 58, 61, 64]
  const lines = new THREE.InstancedMesh(rounded(0.7, 0.02, 0.12, 0.01), matte.white, dashes.length)
  for (const [i, x] of dashes.entries()) {
    lines.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0.05, 3))
  }
  lines.receiveShadow = true
  scene.add(lines)

  // Bollards along the quays, and beside the road at the far end.
  for (const x of [-0.6, 34.58]) {
    for (let z = -8; z < 10; z += 2.8) {
      small(scene, x, 0.26, z, 0.18, 0.41, 0.18, matte.cage)
      small(scene, x, 0.49, z, 0.25, 0.057, 0.25, matte.brass)
      contact(scene, [x, 0.09, z], 0.65, 0.65)
    }
  }
  for (const x of [40.33, 43.27, 45.5, 47.7, 50.5, 54.5]) {
    small(scene, x, 0.25, 4.17, 0.13, 0.48, 0.13, matte.brass)
    small(scene, x, 0.35, 4.17, 0.14, 0.088, 0.14, matte.ink)
  }

  // Containers stacked in the yards, in blocks of columns by rows from a corner at (x, z).
  const stacks: [number, number, number, number][] = [
    [-23, 8.8, 8, 2],
    [-5.24, -8, 2, 6],
    [-12.71, -6, 1, 4],
    [37.65, 8.85, 10, 2],
    [36.96, -11.69, 4, 3],
    [57.75, -9, 4, 4],
    [-23, -10.6, 2, 2]
  ]
  for (const [cornerX, cornerZ, columns, rows] of stacks) {
    for (let column = 0; column < columns; column++) {
      for (let line = 0; line < rows; line++) {
        const height = 1 + Math.floor(random() * 2.4)
        const x = cornerX + column * 2.44
        const z = cornerZ + line * 1.17
        for (let tier = 0; tier < height; tier++) {
          const y = tier * 0.969
          const coat = coats[Math.floor(random() * coats.length)]
          small(scene, x, 0.48 + y, z, 2.31, 0.96, 0.98, coat).castShadow = true
          small(scene, x, 0.89 + y, z + 0.496, 2.31, 0.043, 0.019, matte.metal)
          small(scene, x - 0.91, 0.598 + y, z + 0.501, 0.23, 0.123, 0.019, matte.paintLine)
        }
      }
    }
  }
}

// The sea: a sheet of soft waves, pale by the quays and deeper out in the middle, with foam lapping at the quays and
// round the ship's hull, a wake behind it, and slow glints of light drifting over it. Its color is worked out for every
// point of it from where the point is on the board. Returns what moves it.
export function buildSea({ put, paint }: Kit) {
  const geometry = new THREE.PlaneGeometry(34, 88, 74, 128)
  geometry.rotateX(-Math.PI / 2)
  const uniforms = {
    tide: { value: 0 },
    hull: { value: new THREE.Vector2(5.8, 3) },
    shallow: { value: new THREE.Color("#e9633a") },
    deep: { value: new THREE.Color("#dc5029") }
  }
  const material = paint(palette.orange, { roughness: 0.4 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 seaPoint;")
      .replace("#include <fog_vertex>", "#include <fog_vertex>\nseaPoint = (modelMatrix * vec4(transformed, 1.0)).xyz;")
    // The glints are contour lines of a slowly drifting noise, stretched along the sea, which reads as lines of
    // ripples rather than a pattern.
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 seaPoint;
        uniform float tide;
        uniform vec2 hull;
        uniform vec3 shallow;
        uniform vec3 deep;
        float seaHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float seaNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(seaHash(i), seaHash(i + vec2(1.0, 0.0)), u.x), mix(seaHash(i + vec2(0.0, 1.0)), seaHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float shore = min(seaPoint.x, 34.0 - seaPoint.x);
        diffuseColor.rgb = mix(shallow, deep, smoothstep(0.4, 9.0, shore));
        vec2 drift = seaPoint.xz * vec2(0.22, 0.6) + vec2(tide * 0.05, tide * 0.02);
        float swell = seaNoise(drift) * 0.65 + seaNoise(drift * 2.3 + 7.0) * 0.35;
        float ripple = 1.0 - smoothstep(0.0, 0.045, abs(fract(swell * 3.0) - 0.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, shallow, 0.13 * ripple * smoothstep(0.6, 3.0, shore));
        float lap = 0.5 + 0.14 * sin(seaPoint.z * 2.3 + tide * 1.7);
        float foam = 1.0 - smoothstep(lap - 0.3, lap, shore);
        float ring = length((seaPoint.xz - hull) / vec2(6.1, 1.75));
        foam = max(foam, 0.5 * smoothstep(0.9, 1.0, ring) * (1.0 - smoothstep(1.0, 1.16, ring)));
        // Chop, and the wake the ship leaves in it.
        vec2 flow = seaPoint.xz * vec2(3.0, 11.0) + vec2(tide * 0.75, tide * 0.45);
        float chop = seaNoise(flow) * 0.58 + seaNoise(flow * 2.2 + 1.0) * 0.42;
        vec2 behind = seaPoint.xz - hull;
        float band = abs(abs(behind.y) - 1.39 + min(behind.x + 4.0, 0.0) * 0.2);
        float trailing = (1.0 - smoothstep(-7.0, -3.0, behind.x)) * smoothstep(-18.0, -7.0, behind.x);
        float froth = (1.0 - smoothstep(0.2, 1.0, band)) * trailing * smoothstep(0.26, 0.76, chop);
        float detail = seaNoise(flow * 2.6 + vec2(1.0, -tide * 1.45));
        float fringe = abs(behind.y) - 1.39 + min(behind.x + 4.0, 0.0) * 0.198;
        float edges = (1.0 - smoothstep(0.01, 1.18, abs(fringe + 0.37 * (detail - 0.5)))) * trailing;
        float trail = (1.0 - smoothstep(0.18, 1.97, abs(behind.y))) * smoothstep(3.9, 6.0, -behind.x) * (1.0 - smoothstep(6.0, 17.0, -behind.x));
        float turbulence = edges * 0.85 + trail * 0.8;
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.86 + 0.22 * chop), vec3(1.0, 0.52, 0.34), turbulence * (0.22 + chop * 0.36));
        froth += turbulence * smoothstep(0.37, 0.71, detail * chop * 1.7);
        foam *= 0.4 + 1.06 * chop;
        diffuseColor.rgb += vec3(0.5, 0.42, 0.36) * pow(smoothstep(0.42, 0.86, chop), 6.0) * 0.14;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.95, 0.92), clamp(0.8 * foam + froth * 0.68, 0.0, 0.94));`
      )
  }
  const water = put(new THREE.Mesh(geometry, material), 17, -0.32, 0)
  water.receiveShadow = true
  // Beyond the waves, it runs on flat to the edges of the view.
  for (const z of [-104, 104]) {
    put(new THREE.Mesh(new THREE.PlaneGeometry(34, 120).rotateX(-Math.PI / 2), material), 17, -0.32, z)
  }
  const flat = Float32Array.from(geometry.attributes.position?.array ?? [])
  return {
    // Moves the waves on, round the ship at (x, z). The waves' normals follow them, so they shade softly; while the sea
    // is out of view, only the clock moves.
    move(time: number, x: number, z: number, inView: boolean) {
      uniforms.tide.value = time
      uniforms.hull.value.set(x, z)
      const { position } = geometry.attributes
      if (!position || !inView) {
        return
      }
      for (let i = 0; i < position.count; i++) {
        const along = flat[i * 3] ?? 0
        const across = flat[i * 3 + 2] ?? 0
        position.setY(
          i,
          Math.sin(along * 0.8 + time * 1.1) * 0.04 +
            Math.sin(across * 1.2 - time * 0.9 + along * 0.3) * 0.03 +
            Math.sin((along + across) * 2.1 + time * 1.6) * 0.012
        )
      }
      position.needsUpdate = true
      geometry.computeVertexNormals()
    }
  }
}
