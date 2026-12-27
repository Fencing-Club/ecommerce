import { describe, expect, it } from "vitest"
import { layFlat, type Point } from "../src/components/marketing/lay-flat"

// Where a CSS matrix puts a point of the flat box.
function put(matrix: string, [x, y]: Point) {
  const [a = 0, b = 0, , g = 0, c = 0, d = 0, , h = 0, , , , , e = 0, f = 0] = matrix
    .replace("matrix3d(", "")
    .replace(")", "")
    .split(",")
    .map(Number)
  const depth = g * x + h * y + 1
  return [(a * x + c * y + e) / depth, (b * x + d * y + f) / depth]
}

describe("layFlat", () => {
  it.each<[string, [Point, Point, Point, Point]]>([
    [
      "a tilted face",
      [
        [120, 40],
        [310, 88],
        [296, 240],
        [112, 170]
      ]
    ],
    [
      "the same box, moved",
      [
        [10, 20],
        [210, 20],
        [210, 120],
        [10, 120]
      ]
    ]
  ])("puts every corner of the box on %s", (_name, corners) => {
    const matrix = layFlat(200, 100, corners)
    const box: Point[] = [
      [0, 0],
      [200, 0],
      [200, 100],
      [0, 100]
    ]
    for (const [i, corner] of box.entries()) {
      const [x, y] = put(matrix, corner)
      expect(x).toBeCloseTo(corners[i]?.[0] ?? NaN, 5)
      expect(y).toBeCloseTo(corners[i]?.[1] ?? NaN, 5)
    }
  })
})
