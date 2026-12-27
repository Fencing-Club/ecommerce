// How things move. Every function is of the time alone, so any frame can be drawn on its own.

export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))
export const mixed = (from: number, to: number, amount: number) => from + (to - from) * amount
// How far `t` is from one moment to another, 0 to 1.
export const span = (t: number, from: number, to: number) => clamp((t - from) / (to - from))

export const easeIn = (x: number) => x ** 3
export const easeOut = (x: number) => 1 - (1 - x) ** 3
export const easeOutHard = (x: number) => 1 - (1 - x) ** 5
export const easeBoth = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)

// Goes 0 to 1 between two moments, eased in and out.
export const ramp = (t: number, from: number, to: number, ease = easeBoth) => ease(span(t, from, to))
// Up and back down again, as a hop.
export const hop = (x: number) => 4 * clamp(x) * (1 - clamp(x))

// A spring let go at `at` seconds: 0 before, then settling on 1. Lower damping overshoots more, higher speed is quicker.
export const spring = (t: number, at: number, damping = 0.55, speed = 14) => {
  const x = t - at
  if (x <= 0) {
    return 0
  }
  if (damping >= 1) {
    return 1 - Math.exp(-speed * x) * (1 + speed * x)
  }
  const wave = speed * Math.sqrt(1 - damping ** 2)
  return 1 - Math.exp(-damping * speed * x) * (Math.cos(wave * x) + ((damping * speed) / wave) * Math.sin(wave * x))
}

// A number from 0 to 1 that's always the same for the same index.
export const chance = (index: number, salt = 0) => {
  const x = Math.sin(index * 127.1 + salt * 311.7 + 74.7) * 43758.5453
  return x - Math.floor(x)
}

type Key = { at: number; hold?: boolean } & Record<string, number | boolean | undefined>
// Moves smoothly through keyed values without stopping at each: a curve through them, at rest at both ends. A key with
// `hold` comes to rest there.
export const track = <Name extends string>(names: readonly Name[], keys: readonly (Key & Record<Name, number>)[]) => {
  const slope = (i: number, name: Name) => {
    const before = keys[i - 1]
    const here = keys[i]
    const after = keys[i + 1]
    if (!before || !here || !after || here.hold) {
      return 0
    }
    const left = (here[name] - before[name]) / (here.at - before.at)
    const right = (after[name] - here[name]) / (after.at - here.at)
    // No overshoot where the value turns round.
    return left * right <= 0 ? 0 : (2 * left * right) / (left + right)
  }
  return (t: number) => {
    const next = keys.findIndex((key) => key.at > t)
    const i = next === -1 ? keys.length - 1 : Math.max(0, next - 1)
    const from = keys[i]
    const to = keys[i + 1]
    const values = names.map((name) => {
      if (!from) {
        return [name, 0]
      }
      if (!to || t <= from.at) {
        return [name, from[name]]
      }
      const length = to.at - from.at
      const x = (t - from.at) / length
      const a = 2 * x ** 3 - 3 * x ** 2 + 1
      const b = x ** 3 - 2 * x ** 2 + x
      const c = -2 * x ** 3 + 3 * x ** 2
      const d = x ** 3 - x ** 2
      return [name, a * from[name] + b * length * slope(i, name) + c * to[name] + d * length * slope(i + 1, name)]
    })
    return Object.fromEntries(values) as Record<Name, number>
  }
}
