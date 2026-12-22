// The film's sound effects, recorded by scripts/effects.ts and placed here on the moments in src/timeline.ts, so
// everything that lands, sells, prints or splashes is heard doing it. Written to public/audio/sfx.wav.
import { moments, sections, seconds } from "../src/timeline.ts"
import { master, mix, place, rate, read, reverb, seeded, stereo, writeWav } from "./audio/dsp.ts"
import { type Effect, effects } from "./effects.ts"

const random = seeded(4471)

// A recording as it's used: in mono, from where it's first heard, at an even loudness, and where it's loudest.
type Sound = { samples: Float32Array; peak: number }
const prepared = (left: Float32Array, right: Float32Array): Sound => {
  const mono = left.map((x, i) => (x + (right[i] ?? 0)) / 2)
  const highest = mono.reduce((most, x) => Math.max(most, Math.abs(x)), 0)
  const onset = Math.max(0, mono.findIndex((x) => Math.abs(x) > highest * 0.1) - Math.round(0.004 * rate))
  const samples = mono.slice(onset)
  // Its loudest 50 milliseconds decide its level, as they do for the ear, unless it's so sharp that it would sting.
  const block = Math.round(0.05 * rate)
  let [loudest, at] = [0, 0]
  for (let start = 0; start + block <= samples.length; start += Math.floor(block / 2)) {
    let sum = 0
    for (let i = start; i < start + block; i++) {
      sum += (samples[i] ?? 0) ** 2
    }
    const heard = Math.sqrt(sum / block)
    if (heard > loudest) {
      ;[loudest, at] = [heard, start]
    }
  }
  const level = Math.min(0.25 / loudest, 0.75 / highest)
  const fade = Math.min(samples.length, Math.round(0.03 * rate))
  return {
    samples: samples.map((x, i) => x * level * Math.min(1, (samples.length - i) / fade)),
    peak: (at + block / 2) / rate
  }
}
const names = Object.keys(effects).filter((name): name is Effect => name in effects)
const recordings = await read(names.map((name) => `public/sfx/${name}.mp3`))
const sounds = new Map(
  recordings.map(({ left, right }, i) => {
    const name = names[i]
    if (!name) {
      throw new Error("There are more recordings than effects")
    }
    return [name, prepared(left, right)]
  })
)

const out = stereo(seconds)
const sends = stereo(seconds)
type How = {
  // How loud, from silent to 1.
  gain: number
  // From left (-1) to right (1).
  pan?: number
  // How much of the room is heard.
  room?: number
  // Its speed, and with it its pitch.
  speed?: number
  // Its loudest point falls on the moment, instead of its start.
  peaks?: boolean
  // How many seconds of it play, and over how long it comes in and goes out.
  length?: number
  fade?: readonly [number, number]
}
const play = (name: Effect, time: number, { gain, pan = 0, room = 0, speed = 1, peaks, length, fade }: How) => {
  const sound = sounds.get(name)
  if (!sound) {
    throw new Error(`There is no recording of ${name}`)
  }
  const { samples } = sound
  const count = Math.min(Math.floor(samples.length / speed), length ? Math.round(length * rate) : Infinity)
  const played = Float32Array.from({ length: count }, (_, i) => {
    const x = i * speed
    const a = samples[Math.floor(x)] ?? 0
    const b = samples[Math.floor(x) + 1] ?? 0
    const edge = fade ? Math.min(1, i / (fade[0] * rate || 1), (count - i) / (fade[1] * rate || 1)) : 1
    return (a + (b - a) * (x % 1)) * edge
  })
  const at = peaks ? time - sound.peak / speed : time
  place(out, played, at, gain, pan)
  if (room > 0) {
    place(sends, played, at, room * gain, pan)
  }
}
const side = (width = 0.65) => (random() * 2 - 1) * width
// A little higher or lower each time, so nothing that repeats sounds copied.
const vary = (by: number) => 1 + (random() * 2 - 1) * by
// Something `count` times over between two moments, bunched towards the end when `rush` is over 1.
const many = (
  count: number,
  [from, to]: readonly [number, number],
  hit: (time: number, x: number) => void,
  rush = 1
) => {
  for (let i = 0; i < count; i++) {
    const x = (i + random() * 0.6) / count
    hit(from + (to - from) * x ** (1 / rush), x)
  }
}
// One chapter gives way to the next.
const turn = (at: number, gain = 0.34) => play("sweep", at, { gain, peaks: true, speed: vary(0.08) })

// The lights find the best-seller. It sells on both sites, and then sells out, faster and faster, until the last goes.
play("lamp", 0.04, { gain: 0.42, room: 0.5 })
turn(sections.listings.from, 0.45)
play("panel", sections.listings.from, { gain: 0.3, length: 0.7, fade: [0, 0.3] })
many(12, moments.day, (time, x) => play("sale", time, { gain: 0.26 + 0.08 * x, pan: side(), speed: vary(0.03) }))
many(18, moments.day, (time) => play("pop", time, { gain: 0.16, pan: side(), speed: vary(0.25) }))
turn(sections.selling.from, 0.45)
play("rush", moments.selling[0] + 0.2, { gain: 0.34, speed: 0.78, fade: [0.7, 0.05] })
many(
  70,
  moments.selling,
  (time, x) => play("clink", time, { gain: 0.1 + 0.16 * x, pan: side(), speed: vary(0.2) }),
  1.7
)
play("stop", moments.lastSold, { gain: 0.95, room: 0.4 })
// The days left line up on the shelf, down to the factory and along to the ship, and both slide back to when it was due.
many(18, moments.lasts, (time) => play("clink", time, { gain: 0.2, pan: side(0.4), speed: vary(0.12) }))
turn(moments.made[0] - 0.05, 0.3)
play("stack", moments.made[0] + 0.12, { gain: 0.5, room: 0.3, speed: 0.72 })
play("parcels", moments.made[0] + 0.2, { gain: 0.16, length: 1.4, fade: [0.3, 0.5] })
turn(moments.shipped[0] - 0.05, 0.3)
play("stack", moments.shipped[0] + 0.12, { gain: 0.5, pan: 0.3, room: 0.3, speed: 0.66 })
play("sea", moments.shipped[0], { gain: 0.26, length: 3.4, fade: [0.4, 0.9] })
play("horn", moments.shipped[0] + 0.35, { gain: 0.2, pan: 0.3, room: 0.4, length: 1.6, fade: [0.05, 0.7] })
play("rush", moments.slides[0] - 0.1, {
  gain: 0.24,
  speed: 0.9,
  length: moments.slides[1] - moments.slides[0] + 0.1,
  fade: [0.2, 0.05]
})
play("stop", moments.slides[1], { gain: 0.6, speed: 0.8, length: 1.4, fade: [0, 0.8] })

// The logo lands and the shelves fill.
play("land", moments.lands, { gain: 0.95, room: 0.5 })
play("refill", moments.lands + 0.1, { gain: 0.3, fade: [0.05, 0.5] })
many(34, [moments.lands + 0.1, moments.lands + 1.9], (time, x) =>
  play("clink", time, { gain: 0.24 * (1 - x * 0.6), pan: side(), speed: vary(0.22) })
)

// The stores, their orders running in, and each new one on the page.
turn(sections.connect.from)
for (const [i, time] of moments.stores.entries()) {
  play("tile", time, { gain: 0.62, pan: (i - 1) * 0.4, room: 0.2, speed: 1 - i * 0.04 })
}
play("parcels", moments.stores[2] + 0.2, { gain: 0.3, length: 2.6, fade: [0.2, 0.6] })
play("panel", moments.sales, { gain: 0.42, length: 0.9, fade: [0, 0.4] })
for (let time = moments.sales + 0.5; time < sections.connect.to - 0.1; time += 0.32) {
  play("pop", time, { gain: 0.2, pan: 0.2, speed: vary(0.12) })
}

// The forecast, the day to order, and what missing it costs.
turn(sections.forecast.from)
play("blocks", moments.days[0], { gain: 0.6, speed: 0.72, fade: [0.05, 0.2] })
play("stack", moments.runsOut + 0.05, { gain: 0.4, pan: 0.2, speed: 0.8, room: 0.2 })
play("pop", moments.orderBy + 0.1, { gain: 0.42, pan: -0.4 })
play("check", moments.howMany, { gain: 0.36, pan: -0.4, room: 0.3 })
play("tally", moments.lost[0], { gain: 0.32, length: moments.lost[1] - moments.lost[0], fade: [0.1, 0.05] })
play("cut", moments.warned[0], { gain: 0.42, peaks: true })
play("warning", moments.warned[0] + 0.1, { gain: 0.5, room: 0.2 })
turn(moments.warned[1])
play("arc", moments.flight[0], { gain: 0.38, pan: -0.2 })
play("stack", moments.arrives, { gain: 0.62, pan: 0.3, room: 0.2 })
play("check", moments.arrives + 0.06, { gain: 0.32, pan: 0.3, room: 0.3, speed: 1.12 })

// One click writes the order, and one more sends it.
turn(sections.reorder.from, 0.26)
play("click", moments.press, { gain: 0.55, peaks: true })
play("printing", moments.lines[0] - 0.05, { gain: 0.5, length: 0.9, fade: [0.02, 0.1] })
play("click", moments.sent, { gain: 0.55, peaks: true })
play("paper", moments.paper, { gain: 0.4, pan: 0.3 })
play("check", moments.sent + 0.2, { gain: 0.36, room: 0.3 })
play("flying", moments.leaves + 0.25, { gain: 0.5, pan: 0.5, peaks: true })

// The factory: 24 bottles off the line and into the case, the packing list filled in, two flaps and a strip of tape.
turn(sections.packing.from)
play("parcels", sections.packing.from, { gain: 0.12, length: 4.6, fade: [0.3, 0.8] })
many(24, moments.bottles, (time) => play("clink", time + 0.1, { gain: 0.26, pan: side(0.4), speed: vary(0.14) }))
many(8, moments.bottles, (time) =>
  play("filling", time + 0.1, { gain: 0.3, pan: 0.2, speed: vary(0.1), length: 0.25, fade: [0, 0.1] })
)
play("flaps", moments.closes[0] + 0.2, { gain: 0.62, pan: 0.2 })
play("tape", moments.tape[0] - 0.05, { gain: 0.6, pan: 0.2 })

// The gate: a carton measured, refused and pushed off, and the next one passed twice.
play("rush", moments.tape[1] + 0.2, { gain: 0.2, speed: 0.85, length: 1.7, fade: [0.5, 0.4] })
play("glow", moments.measured[0], { gain: 0.24, length: 0.95, fade: [0.05, 0.1] })
play("warning", moments.refused, { gain: 0.5, room: 0.2 })
play("apart", moments.swept[0], { gain: 0.6, room: 0.2 })
play("wall", moments.swept[1] - 0.05, { gain: 0.34, room: 0.3, length: 0.9, fade: [0.02, 0.5] })
play("glow", moments.passes[0] - 0.42, { gain: 0.2, length: 0.45, fade: [0.03, 0.1] })
for (const [i, time] of moments.passes.entries()) {
  play("check", time, { gain: 0.44, pan: (i - 0.5) * 0.6, room: 0.3, speed: 1 + i * 0.12 })
}
// The shipment, and its labels.
turn(moments.packet - 0.1, 0.26)
play("panel", moments.packet, { gain: 0.5, pan: -0.4, length: 0.8, fade: [0, 0.4] })
for (const [i, time] of moments.picked.entries()) {
  play("click", time, { gain: 0.5, pan: -0.4, peaks: true })
  play("paper", time + 0.2, { gain: 0.24, pan: -0.1, speed: 1.15 - i * 0.1 })
}
for (const [i, time] of moments.labels.entries()) {
  play("slap", time, { gain: 0.8, pan: i ? 0.4 : 0.1, room: 0.25, speed: i ? 0.8 : 1, peaks: true })
}
// The port: the cartons land on the quay, part, and slide into their containers.
turn(sections.split.from, 0.3)
play("wall", sections.split.from - 0.15, { gain: 0.56, fade: [0.05, 0.4] })
many(12, [sections.split.from - 0.1, sections.split.from + 0.5], (time) =>
  play("stack", time, { gain: 0.3, pan: side(), speed: vary(0.2) })
)
play("apart", moments.parts, { gain: 0.34 })
for (const [i, time] of moments.signs.entries()) {
  play("pop", time + 0.05, { gain: 0.42, pan: (i - 1) * 0.5, room: 0.1 })
}

for (const [i, time] of moments.loads.entries()) {
  play("apart", time - 0.2, { gain: 0.26, pan: (i - 1) * 0.5, speed: 0.9, length: 0.8, fade: [0.02, 0.3] })
}
// The first is lifted aboard.
play("flaps", moments.lifts - 0.1, { gain: 0.5, pan: -0.3, speed: 0.7, room: 0.3 })
play("rush", moments.lifts, { gain: 0.3, speed: 0.8, length: sections.split.to - moments.lifts, fade: [0.3, 0.08] })
play("land", sections.voyage.from, { gain: 0.6, speed: 0.85, room: 0.4, length: 1.6, fade: [0, 0.9] })

// The voyage, and each update.
play("sea", sections.split.from, { gain: 0.32, fade: [0.8, 0.8] })
play("horn", sections.voyage.from + 1.15, { gain: 0.34, pan: 0.4, room: 0.4, fade: [0.1, 0.8] })
for (const [i, time] of moments.updates.entries()) {
  play("message", time, { gain: 0.42, pan: -0.4, room: 0.2, speed: 1 + i * 0.06 })
}

// A parcel on a doorstep, opened.
turn(sections.doorstep.from, 0.3)
play("stack", moments.delivered, { gain: 0.7, room: 0.2, speed: 0.7 })
play("flaps", moments.opened - 0.05, { gain: 0.5, speed: 1.15 })
play("clink", moments.opened + 0.25, { gain: 0.34, room: 0.2 })
play("glow", moments.opened + 0.1, { gain: 0.24, room: 0.3 })

// Sales come down as coins, and each cost takes its share of them away.
turn(sections.profit.from, 0.26)
play("poured", sections.profit.from + 0.1, { gain: 0.6, fade: [0.02, 0.3] })
for (const time of moments.costs) {
  play("swept", time, { gain: 0.6, pan: 0.4, speed: vary(0.1) })
}
play("gathered", moments.kept - 0.1, { gain: 0.42, room: 0.3 })
play("glow", moments.kept - 0.1, { gain: 0.36, room: 0.3 })

// The agents: connected, one typed to, and then what it does, each on its word.
play("typing", moments.asked[0], { gain: 0.5, length: moments.asked[1] - moments.asked[0], fade: [0.02, 0.1] })
play("power", moments.linked, { gain: 0.5, room: 0.3, peaks: true })
for (const [i, time] of moments.works.entries()) {
  play("check", time, { gain: 0.38, pan: 0.4, room: 0.2, speed: 1 + i * 0.06 })
}
for (const time of [moments.plan, moments.order, moments.ship]) {
  play("cut", time, { gain: 0.6, peaks: true })
}
turn(moments.alongside)

// Back in stock, and the logo.
play("land", sections.stocked.from, { gain: 0.8, speed: 0.9 })
play("refill", sections.stocked.from + 0.05, { gain: 0.3, fade: [0.05, 0.5] })
many(44, [sections.stocked.from, sections.stocked.to - 0.6], (time) =>
  play("clink", time, { gain: 0.18, pan: side(), speed: vary(0.22) })
)
play("land", moments.landsAgain, { gain: 0.9, room: 0.5 })
play("glow", moments.handled, { gain: 0.32, room: 0.4 })
for (const time of [moments.landsAgain, moments.handled]) {
  many(26, [time + 0.35, time + 1.2], (when, x) =>
    play("clink", when, { gain: 0.2 * (1 - x * 0.6), pan: side(), speed: vary(0.22) })
  )
}
play("pop", moments.join, { gain: 0.4, room: 0.1 })
play("pop", moments.address, { gain: 0.4, room: 0.1, speed: 1.12 })

mix(out, reverb(sends, 0.8, 0.4), 0.8)
master(out, 0.8)
await writeWav("public/audio/sfx.wav", out)
process.stdout.write("public/audio/sfx.wav\n")
