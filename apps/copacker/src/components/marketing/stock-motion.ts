import { boxIn, createMotion, fitWires, lighting, marked, onWire, tenth as r } from "./motion"
import type { SalesChannel } from "./store-marks"

// Orders come in from each store, one count changes, and the new count goes back out to the others.

export const channels = ["amazon", "shopify", "ebay"] as const satisfies SalesChannel[]
export const places = ["fba", "oakland", "austin"] as const
export type StockPlace = (typeof places)[number]
export type Change = { id: number; from: SalesChannel | "delivery"; units: number }
export type StockState = {
  // The latest changes, newest first.
  feed: Change[]
  // Stores still showing the count from before.
  stale: Record<SalesChannel, boolean>
}

// How it stands once the purchase order has landed and a few orders have come in: what people with reduced motion see.
export const restingStock = { fba: 1200, oakland: 275, austin: 125 }
const synced = { amazon: false, shopify: false, ebay: false }
const behind = { amazon: true, shopify: true, ebay: true }
export const restingState: StockState = {
  feed: [
    { id: -1, from: "shopify", units: -3 },
    { id: -2, from: "delivery", units: 1200 },
    { id: -3, from: "ebay", units: -1 }
  ],
  stale: synced
}
// Just before that purchase order lands, with Amazon running low.
const lowStock = { fba: 2, oakland: 278, austin: 126 }
const lowState: StockState = {
  feed: [
    { id: -4, from: "shopify", units: -1 },
    { id: -5, from: "ebay", units: -2 },
    { id: -6, from: "amazon", units: -1 }
  ],
  stale: synced
}
const shipsFrom: Record<SalesChannel, StockPlace> = { amazon: "fba", shopify: "oakland", ebay: "austin" }
const round = [
  ["ebay", 1],
  ["amazon", 2],
  ["shopify", 1],
  ["amazon", 1],
  ["ebay", 2],
  ["shopify", 3]
] as const satisfies [SalesChannel, number][]

export function playStock(
  stage: HTMLElement,
  {
    number,
    sold,
    change
  }: {
    number: (value: number) => string
    sold: (units: number) => string
    change: (update: (state: StockState) => StockState) => void
  }
) {
  const [svg] = stage.getElementsByTagName("svg")
  const hub = marked(stage, "hub", HTMLElement).get()
  const shops = marked(stage, "shop", HTMLElement)
  const wires = marked(stage, "wire", SVGPathElement)
  const lights = marked(stage, "light", SVGPathElement)
  const bars = marked(stage, "bar", HTMLElement)
  const ticks = marked(stage, "tick", HTMLElement)
  // The counts on show: one for each store, each place, and the total.
  const counts = marked(stage, "count", HTMLElement)
  const shown = new Map<string, number>()
  const write = (key: string, value: number) => {
    shown.set(key, value)
    counts.get(key).textContent = number(value)
  }
  const at = { ...restingStock }
  const total = () => at.fba + at.oakland + at.austin
  const measure = (place: StockPlace) => {
    bars.get(place).style.width = `${at[place] / 12}%`
  }
  let ids = 0

  // Each wire runs from its store down to Copacker.
  function draw() {
    if (!svg) {
      return
    }
    fitWires(stage, svg)
    const to = boxIn(stage, hub)
    const bottom = to.top - 6
    for (const [index, channel] of channels.entries()) {
      const from = boxIn(stage, shops.get(channel))
      const x = to.x + (index - 1) * (to.right - to.left) * 0.26
      const bend = (from.bottom + bottom) / 2
      const path = `M${r(from.x)} ${r(from.bottom)}C${r(from.x)} ${r(bend)} ${r(x)} ${r(bend)} ${r(x)} ${r(bottom)}`
      wires.get(channel).setAttribute("d", path)
      lights.get(channel).setAttribute("d", path)
    }
    for (const parcel of stage.querySelectorAll<HTMLElement>("[data-parked]")) {
      parcel.style.transform = onWire(wires.get(parcel.dataset.parked), Number(parcel.dataset.share))
    }
  }
  function parcel(text: string, outward: boolean) {
    const element = document.createElement("span")
    element.className = "stock-parcel"
    element.dataset.outward = String(outward)
    element.setAttribute("aria-hidden", "true")
    element.textContent = text
    stage.appendChild(element)
    return element
  }

  const beat = () => {
    for (const ring of hub.querySelectorAll<HTMLElement>("[data-ring]")) {
      ring.animate(
        [
          { transform: "none", opacity: 0.9 },
          { transform: "scale(1.62)", opacity: 0 }
        ],
        { duration: 1100, delay: Number(ring.dataset.ring), easing: "ease-out" }
      )
    }
  }
  const roll = (key: string, to: number, milliseconds: number) =>
    motion.roll(shown.get(key) ?? to, to, milliseconds, (value) => write(key, value))
  // A sale travels down its store's wire, or the new count back up it.
  async function fly(channel: SalesChannel, text: string, outward: boolean) {
    const element = parcel(text, outward)
    const wire = wires.get(channel)
    const light = lights.get(channel)
    light.dataset.outward = String(outward)
    const timing = { duration: 900, easing: "cubic-bezier(.5, 0, .3, 1)", fill: "both" } as const
    const path = Array.from({ length: 25 }, (_, index) => {
      const share = index / 24
      const edge = Math.min(1, share * 8, (1 - share) * 8)
      return {
        transform: `${onWire(wire, outward ? 1 - share : share)} scale(${0.5 + edge / 2})`,
        opacity: edge
      }
    })
    const glow = light.animate(lighting(outward), timing)
    await Promise.all([motion.track(glow), motion.track(element.animate(path, timing))])
    element.remove()
    glow.cancel()
    void motion.track(
      light.animate(
        [
          { strokeDasharray: "1 1", opacity: 0.9 },
          { strokeDasharray: "1 1", opacity: 0 }
        ],
        500
      )
    )
  }
  const log = (from: Change["from"], units: number) => {
    ids += 1
    change((state) => ({ ...state, feed: [{ id: ids, from, units }, ...state.feed].slice(0, 4) }))
  }
  const send = (to: readonly SalesChannel[]) =>
    Promise.all(
      to.map(async (channel, index) => {
        await motion.rest(1 + index * 110)
        await fly(channel, number(total()), true)
        change((state) => ({ ...state, stale: { ...state.stale, [channel]: false } }))
        ticks
          .get(channel)
          .animate([{ transform: "scale(.3)" }, { transform: "scale(1.18)", offset: 0.6 }, { transform: "none" }], {
            duration: 500,
            easing: "cubic-bezier(.16, 1, .3, 1)"
          })
        await roll(channel, total(), 260)
      })
    )
  async function sale(channel: SalesChannel, units: number) {
    const from = at[shipsFrom[channel]] >= units ? shipsFrom[channel] : "fba"
    const others = channels.filter((other) => other !== channel)
    at[from] -= units
    shops.get(channel).animate([{ transform: "none" }, { transform: "translateY(4px)" }, { transform: "none" }], {
      duration: 420,
      easing: "ease-out"
    })
    void roll(channel, total(), 260)
    change((state) => ({ ...state, stale: { ...behind, [channel]: false } }))
    await fly(channel, sold(units), false)
    beat()
    log(channel, -units)
    measure(from)
    await Promise.all([roll("total", total(), 320), roll(from, at[from], 320)])
    await motion.rest(160)
    await send(others)
    await motion.rest(650)
  }
  async function delivery() {
    at.fba += 1200
    change((state) => ({ ...state, stale: behind }))
    log("delivery", 1200)
    beat()
    measure("fba")
    await Promise.all([roll("total", total(), 1100), roll("fba", at.fba, 1100)])
    await send(channels)
    await motion.rest(1100)
  }
  async function play() {
    await motion.rest(500)
    await sale("amazon", 2)
    await sale("ebay", 1)
    await delivery()
    await sale("shopify", 3)
    await motion.rest(900)
    for (;;) {
      for (const [channel, units] of round) {
        await sale(channel, units)
      }
    }
  }

  const motion = createMotion(stage, play)
  const watch = new ResizeObserver(draw)
  watch.observe(stage)
  motion.signal.addEventListener("abort", () => {
    watch.disconnect()
    for (const left of stage.querySelectorAll(".stock-parcel")) {
      left.remove()
    }
  })
  if (motion.still) {
    // The order and the counts it sends sit on the wires instead, the order below, so no two touch on a phone.
    for (const [channel, text, outward, share] of [
      ["shopify", sold(3), false, 0.72],
      ["amazon", number(total()), true, 0.28],
      ["ebay", number(total()), true, 0.28]
    ] as const) {
      const element = parcel(text, outward)
      element.dataset.parked = channel
      element.dataset.share = String(share)
    }
    draw()
    return motion
  }
  Object.assign(at, lowStock)
  change(() => lowState)
  for (const place of places) {
    write(place, at[place])
    measure(place)
  }
  for (const key of [...channels, "total"]) {
    write(key, total())
  }
  return motion
}
