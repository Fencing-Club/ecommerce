// The arithmetic the marketing pages move by.

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
// How far `value` is from one point to another, 0 to 1.
export const span = (value: number, from: number, to: number) => clamp((value - from) / (to - from))
export const lerp = (from: number, to: number, share: number) => from + (to - from) * share
export const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
export const easeOut = (t: number) => 1 - (1 - t) ** 3
export const smooth = (t: number) => t * t * (3 - 2 * t)
// Up and back down over t, for hops.
export const hop = (t: number) => 4 * t * (1 - t)
// Overshoots a little, then settles: for things that pop into place.
export const pop = (t: number) => {
  if (t <= 0) {
    return 0
  }
  if (t >= 1) {
    return 1
  }
  return 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2
}

// A smooth line through `points`, each [where, value], that never overshoots between them. It sets off from the first
// at `slope`, and comes to rest at the last.
export function curve(points: readonly (readonly [number, number])[], slope = 0) {
  const steepness = points.map(([at, value], i) => {
    const before = points[i - 1]
    const after = points[i + 1]
    if (!before || !after) {
      return i === 0 ? slope : 0
    }
    const rise = (value - before[1]) / (at - before[0])
    const next = (after[1] - value) / (after[0] - at)
    return rise * next > 0 ? (2 * rise * next) / (rise + next) : 0
  })
  return (at: number) => {
    const found = points.findIndex((point) => point[0] >= at)
    const i = found === -1 ? points.length - 1 : Math.max(1, found)
    const from = points[i - 1]
    const to = points[i]
    if (!from || !to) {
      return points[0]?.[1] ?? 0
    }
    const length = to[0] - from[0]
    const t = span(at, from[0], to[0])
    return (
      lerp(from[1], to[1], smooth(t)) +
      length * t * (1 - t) * ((1 - t) * (steepness[i - 1] ?? 0) - t * (steepness[i] ?? 0))
    )
  }
}
