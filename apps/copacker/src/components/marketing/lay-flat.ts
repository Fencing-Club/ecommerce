export type Point = readonly [number, number]

// The CSS matrix that lays a flat box, `width` by `height` from the top left, onto four corners in a picture, given
// clockwise from its top left. It solves for the eight numbers of the perspective that takes each corner to its place.
export function layFlat(width: number, height: number, onto: readonly [Point, Point, Point, Point]) {
  const box: Point[] = [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height]
  ]
  // Each row is one equation: eight factors, then what they add up to.
  let rows = onto.flatMap(([u, v], i) => {
    const [x, y] = box[i] ?? [0, 0]
    return [
      [x, y, 1, 0, 0, 0, -u * x, -u * y, u],
      [0, 0, 0, x, y, 1, -v * x, -v * y, v]
    ]
  })
  const at = (row: number[] | undefined, column: number) => row?.[column] ?? 0
  for (let i = 0; i < 8; i++) {
    // Divides by the largest factor left, to keep the sums exact.
    const left = rows.slice(i).sort((a, b) => Math.abs(at(b, i)) - Math.abs(at(a, i)))
    const [first = []] = left
    const pivot = first.map((value) => value / at(first, i))
    const clear = (row: number[]) => row.map((value, k) => value - at(row, i) * at(pivot, k))
    rows = [...rows.slice(0, i).map(clear), pivot, ...left.slice(1).map(clear)]
  }
  const [a, c, x, b, d, y, g, h] = rows.map((row) => at(row, 8))
  return `matrix3d(${[a, b, 0, g, c, d, 0, h, 0, 0, 1, 0, x, y, 0, 1].join(",")})`
}
