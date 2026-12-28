import { describe, expect, it } from "vitest"
import { readLetters } from "../src/components/marketing/footer-letters"
import { Body, step } from "../src/components/marketing/letter-physics"
import { wordmark } from "../src/components/marketing/packed"

const floor = () => {
  const ground = new Body(20, 1, true)
  ground.place(0, -1)
  return ground
}

// Lets the boxes move for a while, in the steps the footer takes.
function run(bodies: Body[], seconds: number) {
  for (let i = 0; i < seconds * 600; i++) {
    step(bodies, 1 / 600)
  }
}

describe("the footer's falling letters", () => {
  it("come to rest on the floor", () => {
    const box = new Body(0.5, 0.5)
    box.place(0, 4, 0.3)
    run([floor(), box], 5)
    expect(box.y).toBeCloseTo(0.5, 1)
    expect(Math.hypot(box.vx, box.vy)).toBeLessThan(0.1)
    // Flat on one of its sides.
    expect(Math.abs(Math.sin(box.angle * 2))).toBeLessThan(0.05)
  })

  it("stay stacked", () => {
    const boxes = [0.5, 1.5, 2.5].map((y) => {
      const box = new Body(0.5, 0.5)
      box.place(0, y)
      return box
    })
    run([floor(), ...boxes], 2)
    for (const [i, box] of boxes.entries()) {
      expect(box.x).toBeCloseTo(0, 1)
      expect(box.y).toBeCloseTo(i + 0.5, 1)
    }
  })

  it("shove each other aside", () => {
    const still = new Body(0.5, 0.5)
    still.place(1.5, 0.5)
    const moving = new Body(0.5, 0.5)
    moving.place(0, 0.5)
    moving.vx = 8
    run([floor(), still, moving], 1)
    expect(still.x).toBeGreaterThan(1.7)
    expect(still.x - moving.x).toBeGreaterThan(0.95)
  })

  it("pass through one that's being carried", () => {
    const carried = new Body(0.5, 0.5)
    carried.place(0, 0.5)
    carried.off = true
    const box = new Body(0.5, 0.5)
    box.place(0, 3)
    run([floor(), carried, box], 3)
    expect(box.y).toBeCloseTo(0.5, 1)
    expect([carried.x, carried.y]).toEqual([0, 0.5])
  })

  it("know when they're under the pointer, turned or not", () => {
    const box = new Body(1, 0.25)
    box.place(2, 2, Math.PI / 2)
    expect(box.covers(2, 2.9)).toBe(true)
    expect(box.covers(2.9, 2)).toBe(false)
  })
})

describe("readLetters", () => {
  it("finds the logo's eight letters, left to right, each with its own holes", () => {
    const letters = readLetters(wordmark.path)
    expect(letters).toHaveLength(8)
    const lefts = letters.map(({ box }) => box.min.x)
    expect(lefts).toEqual(lefts.toSorted((a, b) => a - b))
    for (const { box, holes } of letters) {
      for (const hole of holes) {
        for (const point of hole) {
          expect(box.containsPoint(point)).toBe(true)
        }
      }
    }
    expect(letters.some(({ holes }) => holes.length > 0)).toBe(true)
  })
})
