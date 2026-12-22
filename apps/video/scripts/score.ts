// The film's score: one recorded take (scripts/compose.ts) cut to the story. It drops to the take's own quiet bass
// when the last bottle sells, and comes back in full as the logo lands. The take's thin stretch falls under the lost
// sales, its return on the order, and its quiet build under the agent. The drop comes round again with the stock. Written to
// public/audio/score.wav.
import { ramp } from "../src/motion.ts"
import { moments, sections, seconds } from "../src/timeline.ts"
import { filter, master, mix, rate, read, reverb, stereo, writeWav } from "./audio/dsp.ts"

const [take] = await read(["public/music/score.mp3"])
if (!take) {
  throw new Error("There is no take at public/music/score.mp3")
}

// The take's first beat, after the encoder's own silence.
const first = 0.02
// Which part of the take plays from each moment of the film. Both are on the same 120 BPM grid, so every cut falls on a
// bar and the groove carries on through it.
const cuts = [
  { at: 0, from: 0, to: moments.lastSold },
  { at: moments.lastSold, from: 77, to: 15 },
  { at: 15, from: 77, to: 21 },
  { at: 21, from: 15, to: sections.split.from },
  { at: sections.split.from, from: 48, to: sections.agents.from },
  { at: sections.agents.from, from: 72.5, to: 94 },
  { at: 94, from: 84, to: sections.stocked.from },
  { at: sections.stocked.from, from: 16, to: moments.landsAgain },
  { at: moments.landsAgain, from: 88, to: 105 },
  { at: 105, from: 90, to: seconds }
]
// How long one part takes to give way to the next, just before the beat.
const seam = 0.018

const song = stereo(seconds)
for (const { at, from, to } of cuts) {
  const start = Math.round((at - seam) * rate)
  const offset = Math.round((from - at + first) * rate)
  for (let i = Math.max(0, start); i < Math.min(song.left.length, Math.round(to * rate)); i++) {
    const t = i / rate
    const gain =
      (at ? Math.sin((Math.min(1, (t - at + seam) / seam) * Math.PI) / 2) : 1) *
      Math.cos((Math.max(0, Math.min(1, (t - to + seam) / seam)) * Math.PI) / 2)
    song.left[i] += (take.left[i + offset] ?? 0) * gain
    song.right[i] += (take.right[i + offset] ?? 0) * gain
  }
}

// The level, in decibels, section by section: the take plays its opening and its quiet build too softly for a film.
const levels = [
  { at: 0, db: 12 },
  { at: moments.lastSold - 0.5, db: 13 },
  { at: moments.lastSold - 0.02, db: 13 },
  { at: moments.lastSold, db: 2 },
  { at: moments.lands - 1.02, db: 2 },
  { at: moments.lands - 1, db: 1 },
  { at: moments.lands - 0.05, db: 5 },
  { at: moments.lands, db: 1 },
  { at: sections.connect.from, db: -0.5 },
  { at: moments.arrives, db: 0.5 },
  { at: sections.agents.from - 0.05, db: 0 },
  { at: sections.agents.from + 0.05, db: 3 },
  { at: sections.stocked.from - 0.05, db: 5 },
  { at: sections.stocked.from, db: 1.5 },
  { at: seconds, db: 1.5 }
]
const level = (t: number) => {
  const next = levels.findIndex(({ at }) => at > t)
  const [a, b] = [levels[next - 1], levels[next]]
  return a && b ? a.db + ((b.db - a.db) * (t - a.at)) / (b.at - a.at) : (levels.at(-1)?.db ?? 0)
}
// The groove goes under water while the page says what running out will cost.
const [under, back] = moments.warned
const low = [filter("lowpass"), filter("lowpass")] as const
for (let i = 0; i < song.left.length; i++) {
  const t = i / rate
  const gain = 10 ** (level(t) / 20)
  const wet = ramp(t, under - 0.05, under + 0.1) * (1 - ramp(t, back - 0.35, back))
  for (const [n, channel] of [song.left, song.right].entries()) {
    const x = (channel[i] ?? 0) * gain
    channel[i] = x + ((low[n]?.(x, 380) ?? x) * 1.25 - x) * wet
  }
}

// The last hit rings on to the end.
const last = stereo(seconds)
for (let i = Math.round(moments.join * rate); i < song.left.length; i++) {
  last.left[i] = song.left[i] ?? 0
  last.right[i] = song.right[i] ?? 0
}
mix(song, reverb(last, 0.9, 0.35), 1.4)
for (let i = Math.round((seconds - 0.7) * rate); i < song.left.length; i++) {
  const fade = (song.left.length - i) / (0.7 * rate)
  song.left[i] = (song.left[i] ?? 0) * fade
  song.right[i] = (song.right[i] ?? 0) * fade
}

master(song)
await writeWav("public/audio/score.wav", song)
process.stdout.write("public/audio/score.wav\n")
