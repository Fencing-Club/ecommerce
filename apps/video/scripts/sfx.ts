// The film's sound effects, from scripts/library.ts and scripts/effects.ts, placed here on the moments in
// src/timeline.ts, so everything that lands, sells or prints is heard doing it. Written to public/audio/sfx.wav.
import { moments, sections, seconds } from "../src/timeline.ts"
import { master, mix, place, rate, read, reverb, seeded, stereo, writeWav } from "./audio/dsp.ts"
import { type Effect, effects } from "./effects.ts"
import { type Cut, library } from "./library.ts"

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
const sources = [...Object.keys(effects).map((name) => [name, `public/sfx/${name}.mp3`] as const), ...library]
const recordings = await read(sources.map(([, source]) => source))
const sounds = new Map(
  sources.flatMap(([name], i) => {
    const recording = recordings[i]
    return recording ? [[name, prepared(recording.left, recording.right)] as const] : []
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
const play = (name: Effect | Cut, time: number, { gain, pan = 0, room = 0, speed = 1, peaks, length, fade }: How) => {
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
// Something `count` times over between two moments.
const many = (count: number, [from, to]: readonly [number, number], hit: (time: number, x: number) => void) => {
  for (let i = 0; i < count; i++) {
    const x = (i + random() * 0.6) / count
    hit(from + (to - from) * x, x)
  }
}
// One chapter gives way to the next.
const turn = (at: number, gain = 0.34) => play("sweep", at, { gain, peaks: true, speed: vary(0.08) })

// The sound of a place, under everything in it.
const around = (name: Cut, from: number, to: number, gain: number) => {
  for (let at = from; at < to - 0.5; at += 7) {
    play(name, at, {
      gain,
      length: Math.min(8, to - at + 0.4),
      fade: [at === from ? 0.4 : 1, at + 7.6 >= to ? 0.5 : 1]
    })
  }
}

// The lights find the best-seller. It sells on both sites, and then sells out, faster and faster, until the last goes.
play("lamp", 0.04, { gain: 0.7, room: 0.5 })
turn(sections.listings.from, 0.45)
play("panel", sections.listings.from, { gain: 0.3, length: 0.7, fade: [0, 0.3] })
many(12, moments.day, (time, x) => play("sale", time, { gain: 0.24 + 0.08 * x, pan: side(), speed: vary(0.03) }))
many(18, moments.day, (time) => play("pop", time, { gain: 0.14, pan: side(), speed: vary(0.25) }))
turn(sections.selling.from, 0.4)
play("surge", moments.lastSold, { gain: 0.42, peaks: true, fade: [0.5, 0.05] })
play("stop", moments.lastSold, { gain: 0.95, room: 0.4 })
// The days left line up, down to the factory and along to the ship, and both slide back to when it was due.
play("blocks", moments.lasts[0], { gain: 0.2, length: 0.8, fade: [0.05, 0.3] })
turn(moments.made[0] - 0.05, 0.3)
play("stack", moments.made[0] + 0.12, { gain: 0.5, room: 0.3, speed: 0.72 })
play("factory", moments.made[0], { gain: 0.2, length: 2.6, fade: [0.3, 0.8] })
turn(moments.shipped[0] - 0.05, 0.3)
play("stack", moments.shipped[0] + 0.12, { gain: 0.5, pan: 0.3, room: 0.3, speed: 0.66 })
play("sea", moments.shipped[0], { gain: 0.26, length: 3.4, fade: [0.4, 0.9] })
play("horn", moments.shipped[0] + 0.35, { gain: 0.18, pan: 0.3, room: 0.4, length: 1.6, fade: [0.05, 0.7] })
play("surge", moments.slides[1], { gain: 0.28, speed: 1.4, peaks: true, fade: [0.3, 0.05] })
play("stop", moments.slides[1], { gain: 0.6, speed: 0.8, length: 1.4, fade: [0, 0.8] })

// Back from the one bottle to every shelf, going dark one after another, each with its own wait. Then the logo lands and
// they fill, and what's due lights up.
around("warehouse", sections.hundreds.from, moments.lands, 0.16)
play("sweep", moments.wide[0] + 0.5, { gain: 0.3, speed: 0.5, peaks: true, room: 0.3 })
many(22, moments.runOut, (time) => play("pop", time, { gain: 0.15, pan: side(), speed: 0.62 * vary(0.12) }))
play("tally", moments.waits, { gain: 0.16, length: 1.2, fade: [0.1, 0.5] })
play("land", moments.lands, { gain: 0.95, room: 0.5 })
play("bloom", moments.lands + 0.05, { gain: 0.4, fade: [0.05, 0.6] })
many(16, [moments.lands + 0.3, moments.lands + 1.9], (time, x) =>
  play("placed", time, { gain: 0.2 * (1 - x * 0.5), pan: side(), speed: vary(0.15) })
)
play("check", moments.due, { gain: 0.32, room: 0.3 })

// The stores, their orders running in, and each new one on the page.
turn(sections.connect.from)
for (const [i, time] of moments.stores.entries()) {
  play("tile", time, { gain: 0.62, pan: (i - 1) * 0.4, room: 0.2, speed: 1 - i * 0.04 })
}
play("parcels", moments.stores[2] + 0.2, { gain: 0.18, length: 1.8, fade: [0.2, 0.6] })
play("panel", moments.sales, { gain: 0.42, length: 0.9, fade: [0, 0.4] })
for (let time = moments.sales + 0.5; time < sections.connect.to - 0.1; time += 0.32) {
  play("pop", time, { gain: 0.17, pan: 0.2, speed: vary(0.12) })
}

// The forecast, the day to order, how many, and what missing it costs.
turn(sections.forecast.from)
play("blocks", moments.days[0], { gain: 0.5, speed: 0.72, fade: [0.05, 0.2] })
play("stack", moments.runsOut + 0.05, { gain: 0.4, pan: 0.2, speed: 0.8, room: 0.2 })
play("pop", moments.orderBy + 0.1, { gain: 0.42, pan: -0.4 })
play("check", moments.howMany, { gain: 0.36, pan: -0.4, room: 0.3 })
play("tally", moments.lost[0], { gain: 0.32, length: moments.lost[1] - moments.lost[0], fade: [0.1, 0.05] })
play("cut", moments.warned[0], { gain: 0.42, peaks: true })
play("warning", moments.warned[0] + 0.1, { gain: 0.45, room: 0.2 })
turn(moments.warned[1])
play("arc", moments.flight[0], { gain: 0.38, pan: -0.2 })
play("parcel", moments.arrives, { gain: 0.55, pan: 0.3, room: 0.2, peaks: true })
play("glow", moments.holidays, { gain: 0.26, pan: 0.2, room: 0.4 })

// Everything due is lit, one click writes the order, and one more sends it.
turn(sections.reorder.from, 0.26)
for (let i = 0; i < 6; i++) {
  play("pop", sections.reorder.from + 0.15 + i * 0.11, { gain: 0.18, speed: 0.9 + i * 0.05 })
}
play("click", moments.press, { gain: 0.4, peaks: true })
play("printing", moments.lines[0] - 0.05, { gain: 0.42, length: 1.15, fade: [0.02, 0.1] })
play("check", moments.totaled, { gain: 0.26, room: 0.2, speed: 0.9 })
play("click", moments.sent, { gain: 0.4, peaks: true })
play("check", moments.sent + 0.2, { gain: 0.36, room: 0.3 })
play("paper", moments.paper, { gain: 0.55, pan: 0.3 })
play("flying", moments.leaves + 0.25, { gain: 0.75, pan: 0.5, peaks: true })

// The order becomes shipments, and each network's rules are ticked off.
turn(sections.shipment.from, 0.26)
play("panel", moments.planned, { gain: 0.42, length: 0.9, fade: [0, 0.4] })
play("sweep", moments.checks + 0.1, { gain: 0.3, speed: 0.8, peaks: true })
for (let i = 0; i < 6; i++) {
  play("pop", moments.checks + 0.44 + i * 0.13, { gain: 0.2, pan: -0.2, speed: 1 + i * 0.05 })
}

// Amazon's three warehouses: the mixed carton sorted, the oversize one moved, and the three limits.
turn(sections.rules.from)
around("warehouse", sections.rules.from, sections.rules.to, 0.2)
for (const [i, time] of moments.gates.entries()) {
  play("stack", time, { gain: 0.4, pan: (i - 1) * 0.5, speed: 0.85, room: 0.3 })
}
play("warning", moments.mixed, { gain: 0.3, room: 0.2, length: 0.9, fade: [0, 0.4] })
play("apart", moments.sorted[0], { gain: 0.55, room: 0.2 })
play("check", moments.sorted[1], { gain: 0.32, room: 0.3 })
play("warning", moments.oversize, { gain: 0.3, room: 0.2, length: 0.9, fade: [0, 0.4] })
play("truck", moments.moved[1], { gain: 0.34, pan: -0.2, peaks: true, fade: [0.3, 0.3] })
for (const [i, time] of moments.limits.entries()) {
  play("tile", time, { gain: 0.44, room: 0.3, speed: 0.92 + i * 0.08 })
}

// The factory: the case is filled, the packing list written up, two flaps and a strip of tape.
turn(sections.packing.from)
around("factory", sections.packing.from, sections.packing.to, 0.2)
many(8, moments.bottles, (time) => play("placed", time + 0.1, { gain: 0.2, pan: side(0.4), speed: vary(0.12) }))
for (const [i, time] of moments.listed.entries()) {
  play("pop", time, { gain: 0.2, pan: -0.4, speed: 0.95 + i * 0.04 })
}
play("flaps", moments.closes[0] + 0.2, { gain: 0.5, pan: 0.2 })
play("tape", moments.tape[0] - 0.05, { gain: 0.5, pan: 0.2 })

// The gate: two cartons pass, the next is refused and pushed off, and the labels go on one that passed.
play("sweep", moments.tape[1] + 0.12, { gain: 0.3, peaks: true })
for (const [i, time] of moments.passes.entries()) {
  play("check", time, { gain: 0.42, pan: (i - 0.5) * 0.6, room: 0.3, speed: 1 + i * 0.12 })
}
play("warning", moments.refused, { gain: 0.45, room: 0.2 })
play("apart", moments.swept[0], { gain: 0.75, room: 0.2 })
for (const [i, time] of moments.labels.entries()) {
  play("slap", time, { gain: 0.7, pan: i ? 0.4 : 0.1, room: 0.25, speed: i ? 0.8 : 1, peaks: true })
}

// The port: the cartons part, slide into their containers, and the first is lifted aboard.
turn(sections.split.from, 0.3)
around("port", sections.split.from, sections.split.to + 0.5, 0.13)
play("apart", moments.parts, { gain: 0.5 })
for (const [i, time] of moments.signs.entries()) {
  play("pop", time + 0.05, { gain: 0.42, pan: (i - 1) * 0.5, room: 0.1 })
}
for (const [i, time] of moments.loads.entries()) {
  play("apart", time - 0.2, { gain: 0.4, pan: (i - 1) * 0.5, speed: 0.9, length: 0.8, fade: [0.02, 0.3] })
}
play("crane", moments.lifts - 0.1, { gain: 0.5, pan: -0.3, length: 1.6, fade: [0, 0.6] })
play("land", sections.voyage.from, { gain: 0.5, speed: 0.85, room: 0.4, length: 1.6, fade: [0, 0.9] })

// The voyage, and each update.
play("sea", sections.voyage.from - 0.3, { gain: 0.32, fade: [0.5, 0.8], length: 8.3 })
play("horn", sections.voyage.from + 0.6, { gain: 0.26, pan: 0.4, room: 0.4, length: 2.4, fade: [0.1, 1] })
for (const [i, time] of moments.updates.entries()) {
  play("message", time, { gain: 0.42, pan: -0.4, room: 0.2, speed: 1 + i * 0.06 })
}

// A parcel on a doorstep, opened.
turn(sections.doorstep.from, 0.3)
play("parcel", moments.delivered, { gain: 0.6, room: 0.2, speed: 0.85, peaks: true })
play("flaps", moments.opened - 0.05, { gain: 0.5, speed: 1.15 })
play("glow", moments.opened + 0.1, { gain: 0.28, room: 0.3 })

// Sales come down as coins, and each cost takes its share of them away.
turn(sections.profit.from, 0.26)
play("poured", sections.profit.from + 0.1, { gain: 0.5, fade: [0.02, 0.3] })
for (const time of moments.costs) {
  play("swept", time, { gain: 0.44, pan: 0.4, speed: vary(0.1) })
}
play("gathered", moments.kept - 0.1, { gain: 0.36, room: 0.3 })
play("glow", moments.kept - 0.1, { gain: 0.36, room: 0.3 })

// The agents land on the desk and join the screen. One is asked, and what it does comes up on its word.
turn(sections.agents.from, 0.3)
for (const [i, time] of moments.named.entries()) {
  play("tile", time, { gain: 0.56, pan: i - 0.5, room: 0.2, speed: 0.92 + i * 0.05 })
}
play("power", moments.named[1] + 0.35, { gain: 0.34, room: 0.3, peaks: true })
play("typing", moments.asked[0], {
  gain: 0.48,
  length: moments.asked[1] - moments.asked[0] - 0.2,
  fade: [0.02, 0.1]
})
play("click", moments.asked[1], { gain: 0.36, peaks: true })
play("panel", moments.plan - 0.2, { gain: 0.36, length: 0.8, fade: [0, 0.4] })
for (let i = 0; i < 6; i++) {
  play("pop", moments.plan + 0.02 + i * 0.1, { gain: 0.2, pan: ((i % 3) - 1) * 0.3, speed: 0.95 + i * 0.04 })
}
for (const [i, time] of [moments.order, moments.ship, moments.ship + 0.22].entries()) {
  play("check", time, { gain: 0.36, pan: (i - 1) * 0.3, room: 0.2, speed: 1 + i * 0.06 })
}

// Back to every shelf, kept full, and the logo.
play("bloom", sections.stocked.from, { gain: 0.4, fade: [0.05, 0.6] })
around("warehouse", sections.stocked.from, sections.stocked.to, 0.14)
many(16, [sections.stocked.from + 0.2, sections.stocked.to - 0.6], (time) =>
  play("placed", time, { gain: 0.15, pan: side(), speed: vary(0.15) })
)
play("land", moments.landsAgain, { gain: 0.9, room: 0.5 })
play("bloom", moments.landsAgain + 0.05, { gain: 0.3, fade: [0.05, 0.6] })
play("glow", moments.handled, { gain: 0.32, room: 0.4 })
play("pop", moments.join, { gain: 0.4, room: 0.1 })
play("pop", moments.address, { gain: 0.4, room: 0.1, speed: 1.12 })

mix(out, reverb(sends, 0.8, 0.4), 0.8)
master(out, 0.8)
await writeWav("public/audio/sfx.wav", out)
process.stdout.write("public/audio/sfx.wav\n")
