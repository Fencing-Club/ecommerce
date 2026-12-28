import { boxIn, createMotion, fitWires, marked, tenth as r } from "./motion"

// One purchase order splits into four shipments. Every band is as wide as its share of the 150 cartons, and fills with
// its carrier's color as they ship.

export const carriers = ["agl", "forwarder", "supplier"] as const
export type Carrier = (typeof carriers)[number]
export type Leg = "packed" | "transit" | "received"
export type SplitState = {
  note: "packed" | "left" | "shipped"
  legs: Record<Carrier, Leg>
  // Whether a carrier's color has reached its name, which turns white on it.
  covered: Record<Carrier, boolean>
}
export const totalCartons = 150

const every = <T>(value: T): Record<Carrier, T> => ({ agl: value, forwarder: value, supplier: value })
export const delivered: SplitState = { note: "shipped", legs: every("received"), covered: every(true) }

const easeInOut = (share: number) => (share < 0.5 ? 2 * share * share : 1 - (2 - 2 * share) ** 2 / 2)

export function playSplit(
  stage: HTMLElement,
  { write, change }: { write: (cartons: number) => void; change: (update: (state: SplitState) => SplitState) => void }
) {
  const narrow = matchMedia("(width < 1101px)")
  const [wires] = stage.getElementsByTagName("svg")
  const whole = marked(stage, "whole", HTMLElement).get()
  const via = marked(stage, "via", HTMLElement)
  const by = marked(stage, "by", HTMLElement)
  const stops = marked(stage, "stop", HTMLElement)
  const lanes = marked(stage, "lane", SVGPathElement)
  const fills = marked(stage, "fill", SVGPathElement)
  const share = (stop: HTMLElement) => Number(stop.dataset.cartons)
  const groups = carriers.map((carrier) => ({
    carrier,
    stops: stops.all.filter((stop) => via.get(carrier).contains(stop))
  }))
  const trace = (stop: HTMLElement, path: string) => {
    lanes.get(stop.dataset.stop).setAttribute("d", path)
    fills.get(stop.dataset.stop).setAttribute("d", path)
  }

  // Narrow screens: the bands run down the left and turn in at each warehouse.
  function drawDown(unit: number) {
    const from = boxIn(stage, whole)
    const corner = 12
    let right = from.left + totalCartons * unit
    for (const stop of stops.all) {
      const band = share(stop) * unit
      const to = boxIn(stage, stop)
      const left = right - band
      trace(
        stop,
        `M${r(left)} ${r(from.bottom - 1)}V${r(to.y + band / 2 - band - corner)}A${r(band + corner)} ${r(band + corner)} 0 0 0 ${r(right + corner)} ${r(to.y + band / 2)}H${r(to.left + 1)}V${r(to.y - band / 2)}H${r(right + corner)}A${corner} ${corner} 0 0 1 ${r(right)} ${r(to.y - band / 2 - corner)}V${r(from.bottom - 1)}Z`
      )
      right = left
    }
  }
  // Wide ones: they fan out from the order, straighten under the carrier's name, and part again for its warehouses.
  function drawAcross(unit: number) {
    const from = boxIn(stage, whole)
    let start = from.top
    for (const group of groups) {
      const label = boxIn(stage, by.get(group.carrier))
      const all = group.stops.reduce((sum, stop) => sum + share(stop), 0) * unit
      let middle = boxIn(stage, via.get(group.carrier)).y - all / 2
      for (const stop of group.stops) {
        const band = share(stop) * unit
        const to = boxIn(stage, stop)
        const end = to.y - band / 2
        const x0 = from.right - 1
        const x3 = to.left + 1
        const x1 = Math.max(x0 + 40, label.left - 16)
        const x2 = Math.min(x3 - 30, label.right + 16)
        const c1 = (x0 + x1) / 2
        const c2 = (x2 + x3) / 2
        trace(
          stop,
          `M${r(x0)} ${r(start)}C${r(c1)} ${r(start)} ${r(c1)} ${r(middle)} ${r(x1)} ${r(middle)}H${r(x2)}C${r(c2)} ${r(middle)} ${r(c2)} ${r(end)} ${r(x3)} ${r(end)}V${r(end + band)}C${r(c2)} ${r(end + band)} ${r(c2)} ${r(middle + band)} ${r(x2)} ${r(middle + band)}H${r(x1)}C${r(c1)} ${r(middle + band)} ${r(c1)} ${r(start + band)} ${r(x0)} ${r(start + band)}Z`
        )
        start += band
        middle += band
      }
    }
  }
  function draw() {
    if (!wires) {
      return
    }
    fitWires(stage, wires)
    const unit = Number.parseFloat(getComputedStyle(stage).getPropertyValue("--unit"))
    if (narrow.matches) {
      drawDown(unit)
    } else {
      drawAcross(unit)
    }
  }

  // Uncovers a filled band, across on wide screens and down on narrow ones.
  const filled = new Map<string, number>()
  function cover(stop: HTMLElement, amount: number) {
    const key = stop.dataset.stop ?? ""
    filled.set(key, amount)
    const hidden = r((1 - amount) * 100)
    fills.get(key).style.clipPath = narrow.matches ? `inset(0 0 ${hidden}% 0)` : `inset(0 ${hidden}% 0 0)`
  }
  const leg = (carrier: Carrier, to: Leg) => change((state) => ({ ...state, legs: { ...state.legs, [carrier]: to } }))
  function reset() {
    write(totalCartons)
    change(() => ({ note: "packed", legs: every("packed"), covered: every(false) }))
    for (const stop of stops.all) {
      cover(stop, 0)
    }
  }
  async function ship(carrier: Carrier, from: number, to: number, milliseconds: number) {
    const group = groups.find((entry) => entry.carrier === carrier)?.stops ?? []
    leg(carrier, "transit")
    change((state) => ({ ...state, note: "left" }))
    let under = false
    await Promise.all([
      motion.roll(from, to, 700, write),
      motion.over(milliseconds, (time) => {
        const amount = easeInOut(time)
        for (const stop of group) {
          cover(stop, amount)
        }
        if (!under && amount > 0.34) {
          under = true
          change((state) => ({ ...state, covered: { ...state.covered, [carrier]: true } }))
        }
      })
    ])
    leg(carrier, "received")
    await motion.rest(700)
  }
  async function play() {
    for (;;) {
      reset()
      await motion.rest(1100)
      await ship("agl", 150, 75, 1900)
      await ship("forwarder", 75, 25, 1700)
      await ship("supplier", 25, 0, 1300)
      write(totalCartons)
      change((state) => ({ ...state, note: "shipped" }))
      await motion.rest(4600)
    }
  }

  const motion = createMotion(stage, play)
  const watch = new ResizeObserver(draw)
  watch.observe(stage)
  void document.fonts.ready.then(() => {
    // Measuring a picture the browser isn't drawing yet would have it laid out now. It's drawn as it comes near.
    if (stage.checkVisibility({ contentVisibilityAuto: true })) {
      draw()
    }
  })
  narrow.addEventListener(
    "change",
    () => {
      for (const stop of stops.all) {
        const amount = filled.get(stop.dataset.stop ?? "")
        if (amount !== undefined) {
          cover(stop, amount)
        }
      }
    },
    { signal: motion.signal }
  )
  motion.signal.addEventListener("abort", () => watch.disconnect())
  if (!motion.still) {
    reset()
  }
  return motion
}
