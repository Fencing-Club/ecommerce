// Upright boxes that fall, stack and shove each other in one plane, for the footer's letters (./footer-letters). Small
// steps keep a stack stiff.

const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx

export class Body {
  x = 0
  y = 0
  // Its turn, and its speeds along x, along y and around.
  angle = 0
  vx = 0
  vy = 0
  spin = 0
  // Out of the way while something else moves it.
  off = false
  friction = 0.55
  readonly fixed: boolean
  halfWidth: number
  halfHeight: number
  // How little it resists a push and a turn: one over its mass and its inertia.
  readonly give: number
  readonly giveTurning: number

  constructor(halfWidth: number, halfHeight: number, fixed = false) {
    this.halfWidth = halfWidth
    this.halfHeight = halfHeight
    this.fixed = fixed
    const mass = 4 * halfWidth * halfHeight
    this.give = fixed ? 0 : 1 / mass
    this.giveTurning = fixed ? 0 : 3 / (mass * (halfWidth ** 2 + halfHeight ** 2))
  }

  // Sets it down, at rest.
  place(x: number, y: number, angle = 0) {
    this.x = x
    this.y = y
    this.angle = angle
    this.stop()
  }

  stop() {
    this.vx = 0
    this.vy = 0
    this.spin = 0
  }

  // Pushes it at a point.
  push(ix: number, iy: number, x: number, y: number) {
    this.vx += ix * this.give
    this.vy += iy * this.give
    this.spin += cross(x - this.x, y - this.y, ix, iy) * this.giveTurning
  }

  // How far it reaches from its middle in a direction.
  reach(nx: number, ny: number) {
    const cos = Math.cos(this.angle)
    const sin = Math.sin(this.angle)
    return Math.abs(nx * cos + ny * sin) * this.halfWidth + Math.abs(ny * cos - nx * sin) * this.halfHeight
  }

  // Whether a point is on it.
  covers(x: number, y: number) {
    const cos = Math.cos(this.angle)
    const sin = Math.sin(this.angle)
    const dx = x - this.x
    const dy = y - this.y
    return Math.abs(cos * dx + sin * dy) <= this.halfWidth && Math.abs(cos * dy - sin * dx) <= this.halfHeight
  }

  corners(): Point[] {
    const cos = Math.cos(this.angle)
    const sin = Math.sin(this.angle)
    const at = (i: number, j: number) => ({
      x: this.x + cos * i * this.halfWidth - sin * j * this.halfHeight,
      y: this.y + sin * i * this.halfWidth + cos * j * this.halfHeight
    })
    return [at(1, 1), at(-1, 1), at(-1, -1), at(1, -1)]
  }
}

type Point = { x: number; y: number }

// The direction two boxes overlap least in, from the first to the second, or null when they're apart.
function separation(a: Body, b: Body) {
  let best: { gap: number; nx: number; ny: number; face: Body } | null = null
  for (const face of [a, b]) {
    for (const turn of [0, Math.PI / 2]) {
      const cos = Math.cos(face.angle + turn)
      const sin = Math.sin(face.angle + turn)
      const toward = cos * (b.x - a.x) + sin * (b.y - a.y) < 0 ? -1 : 1
      const nx = cos * toward
      const ny = sin * toward
      const gap = nx * (b.x - a.x) + ny * (b.y - a.y) - a.reach(nx, ny) - b.reach(nx, ny)
      if (gap > 0) {
        return null
      }
      // A little loyalty to the first box's faces keeps a resting stack from flickering between two answers.
      if (!best || gap > best.gap + (face === b ? 0.004 : 0.0005)) {
        best = { gap, nx, ny, face }
      }
    }
  }
  return best
}

// The part of an edge that's within `half` of the face's middle, along (tx, ty); null when none of it is.
function clip(edge: [Point, Point], face: Body, tx: number, ty: number, half: number) {
  let [from, to] = edge
  for (const side of [1, -1]) {
    const beyond = ({ x, y }: Point) => side * ((x - face.x) * tx + (y - face.y) * ty) - half
    const a = beyond(from)
    const b = beyond(to)
    if (a > 0 && b > 0) {
      return null
    }
    if (a > 0 || b > 0) {
      const share = a / (a - b)
      const cut = { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }
      if (a > 0) {
        from = cut
      } else {
        to = cut
      }
    }
  }
  return [from, to]
}

// Where two boxes touch, and how deep: the other box's nearest edge, clipped to the face that separates them best.
function touch(a: Body, b: Body) {
  if (
    (b.x - a.x) ** 2 + (b.y - a.y) ** 2 >
    (Math.hypot(a.halfWidth, a.halfHeight) + Math.hypot(b.halfWidth, b.halfHeight)) ** 2
  ) {
    return null
  }
  const best = separation(a, b)
  if (!best) {
    return null
  }
  const { nx, ny, face } = best
  const other = face === a ? b : a
  const sx = face === a ? nx : -nx
  const sy = face === a ? ny : -ny
  const corners = other.corners()
  let edge: [Point, Point] | null = null
  let lowest = Infinity
  for (const [i, from] of corners.entries()) {
    const to = corners[(i + 1) % 4] ?? from
    const facing = ((to.y - from.y) * sx - (to.x - from.x) * sy) / Math.hypot(to.x - from.x, to.y - from.y)
    if (facing < lowest) {
      lowest = facing
      edge = [from, to]
    }
  }
  const line = edge && clip(edge, face, -sy, sx, face.reach(-sy, sx))
  if (!line) {
    return null
  }
  const surface = face.reach(sx, sy)
  const points = line
    .map(({ x, y }) => ({ x, y, depth: (x - face.x) * sx + (y - face.y) * sy - surface }))
    .filter(({ depth }) => depth <= 0)
  return { nx, ny, points }
}

type Contact = ReturnType<typeof meet>[number]

// What the solver needs for each point where two boxes touch.
function meet(a: Body, b: Body, seconds: number) {
  const { nx, ny, points } = touch(a, b) ?? { nx: 0, ny: 0, points: [] }
  return points.map(({ x, y, depth }) => {
    const ax = x - a.x
    const ay = y - a.y
    const bx = x - b.x
    const by = y - b.y
    const resist = (tx: number, ty: number) =>
      1 / (a.give + b.give + cross(ax, ay, tx, ty) ** 2 * a.giveTurning + cross(bx, by, tx, ty) ** 2 * b.giveTurning)
    const speed = (b.vx - b.spin * by - a.vx + a.spin * ay) * nx + (b.vy + b.spin * bx - a.vy - a.spin * ax) * ny
    return {
      a,
      b,
      nx,
      ny,
      ax,
      ay,
      bx,
      by,
      resistance: resist(nx, ny),
      grip: resist(-ny, nx),
      // Eases them apart when they overlap, and bounces them a little when they meet fast.
      apart: Math.min(3, (-0.12 / seconds) * Math.min(0, depth + 0.004)) + (speed < -2.2 ? -0.24 * speed : 0),
      friction: Math.sqrt(a.friction * b.friction),
      pressed: 0,
      rubbed: 0
    }
  })
}

// Pushes two boxes apart where they touch, and holds them there by friction.
function solve(contact: Contact) {
  const { a, b, nx, ny, ax, ay, bx, by } = contact
  const vx = b.vx - b.spin * by - a.vx + a.spin * ay
  const vy = b.vy + b.spin * bx - a.vy - a.spin * ax
  const { pressed, rubbed } = contact
  contact.pressed = Math.max(0, pressed + contact.resistance * (contact.apart - (vx * nx + vy * ny)))
  const most = contact.friction * contact.pressed
  contact.rubbed = Math.min(most, Math.max(-most, rubbed - contact.grip * (vy * nx - vx * ny)))
  const push = contact.pressed - pressed
  const rub = contact.rubbed - rubbed
  const ix = nx * push - ny * rub
  const iy = ny * push + nx * rub
  a.push(-ix, -iy, a.x + ax, a.y + ay)
  b.push(ix, iy, b.x + bx, b.y + by)
}

export const gravity = -26

// Moves every body on by a moment. `steer` adds the pushes of its own.
export function step(bodies: Body[], seconds: number, steer?: () => void) {
  const loose = bodies.filter((body) => !body.fixed && !body.off)
  for (const body of loose) {
    body.vy += gravity * seconds
    const drag = 1 - 0.25 * seconds
    body.vx *= drag
    body.vy *= drag
    body.spin *= 1 - 1.2 * seconds
  }
  steer?.()
  const contacts = bodies.flatMap((a, i) =>
    bodies.slice(i + 1).flatMap((b) => (a.off || b.off || (a.fixed && b.fixed) ? [] : meet(a, b, seconds)))
  )
  for (let pass = 0; pass < 4; pass++) {
    for (const contact of contacts) {
      solve(contact)
    }
  }
  for (const body of loose) {
    const speed = Math.hypot(body.vx, body.vy)
    if (speed > 34) {
      body.vx *= 34 / speed
      body.vy *= 34 / speed
    }
    body.spin = Math.max(-14, Math.min(14, body.spin))
    body.x += body.vx * seconds
    body.y += body.vy * seconds
    body.angle += body.spin * seconds
  }
}
