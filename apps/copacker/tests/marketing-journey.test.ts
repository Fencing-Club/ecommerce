import { describe, expect, it } from "vitest"
import { createTrip } from "../src/components/marketing/journey-trip"

describe.each([
  ["a wide screen", false],
  ["a phone", true]
])("the journey's scroll on %s", (_name, slim) => {
  const trip = createTrip(slim)
  const samples = Array.from({ length: 401 }, (_, i) => (i / 400) * trip.length)

  it("takes the trip from start to end without ever going back", () => {
    const places = samples.map(trip.at)
    expect(places[0]).toBe(0)
    expect(places.at(-1)).toBeCloseTo(slim ? 0.93 : 1)
    expect(places).toEqual(places.toSorted((a, b) => a - b))
  })

  it("moves smoothly from one step to the next", () => {
    const jumps = samples.slice(1).map((screens, i) => trip.at(screens) - trip.at(samples[i] ?? 0))
    expect(Math.max(...jumps)).toBeLessThan(0.02)
  })

  it("shows each of the six steps in turn, and none before the first", () => {
    const steps = samples.map(trip.step)
    expect([...new Set(steps)]).toEqual([-1, 0, 1, 2, 3, 4, 5])
  })

  it("links to a moment inside each step", () => {
    for (const step of [0, 1, 2, 3, 4, 5]) {
      expect(trip.step(trip.to(step))).toBe(step)
      const done = trip.done(trip.to(step), step)
      expect(done).toBeGreaterThan(0)
      expect(done).toBeLessThan(1)
    }
  })

  it("counts a step as done once the next begins", () => {
    expect(trip.done(trip.to(3), 2)).toBe(1)
    expect(trip.done(trip.to(3), 4)).toBe(0)
  })
})
