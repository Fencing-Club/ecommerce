import { clamp, curve, smooth, span } from "./easing"

// Where the page's scroll puts PO-1048 on its trip (./journey). Scroll is counted in screens past the section's top: the
// opening line, six steps, then the view pulling back to the whole route. The trip itself runs from 0 to 1, along the
// beats of the world (./journey-world).

// How much of the scroll each step takes.
const each = 0.8
// Where the trip is as each step begins, and as the last one ends.
const limits = [0.02, 0.103, 0.337, 0.488, 0.694, 0.82, 0.891]
// The moment that shows a step best: where its link goes.
const moments = [0.042, 0.165, 0.386, 0.637, 0.805, 0.881]
const last = limits.length - 1

// The trip at a point in the steps: 2.5 is halfway through the third.
const along = curve(
  limits.map((limit, i) => [i, limit]),
  0.083
)

// The point in the steps where the trip gets to a moment, found by halving.
function when(moment: number, step: number) {
  let from = step
  let to = step + 1
  while (to - from > 1e-6) {
    const middle = (from + to) / 2
    if (along(middle) < moment) {
      from = middle
    } else {
      to = middle
    }
  }
  return from
}
const best = moments.map(when)

// A phone's opening is shorter, and its last view stays closer in.
export function createTrip(slim: boolean) {
  const opening = slim ? 0.5 : 0.6
  const steps = opening + last * each
  const length = steps + 0.7
  const end = slim ? 0.93 : 1
  return {
    length,
    // Where the trip is, 0 to 1.
    at(screens: number) {
      if (screens < opening) {
        return 0.02 * clamp(screens / opening)
      }
      if (screens < steps) {
        return along((screens - opening) / each)
      }
      return 0.891 + (end - 0.891) * smooth(span(screens, steps, length))
    },
    // Which step is showing, from 0, or -1 before the first.
    step: (screens: number) => (screens < opening ? -1 : Math.min(last - 1, Math.floor((screens - opening) / each))),
    // How much of a step has gone by, 0 to 1.
    done: (screens: number, step: number) => clamp((screens - opening) / each - step),
    // How far to scroll to see a step at its best.
    to: (step: number) => opening + each * (best[step] ?? 0)
  }
}
