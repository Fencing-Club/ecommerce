// Records the film's sound effects with ElevenLabs, into public/sfx. scripts/sfx.ts places them in the film. Name some
// to record only those again:
//
//   node --env-file=.env scripts/effects.ts [name…]
import { mkdir, writeFile } from "node:fs/promises"
import { request } from "./audio/request.ts"

// What each is, and how many seconds of it.
export const effects = {
  lamp: ["a heavy electrical power switch thrown in an empty studio, one loud clunk with a short echo", 1.5],
  sale: ["single short cheerful cash register ding, clean, close, no drawer", 0.6],
  surge: ["soft low airy swell that builds and builds, warm and smooth, no rattle, stops dead at its height", 2.4],
  bloom: ["warm soft wave of air washing outward after a deep hit, gentle and wide, no metal", 2.6],
  placed: ["one small cardboard box set down gently on a wooden shelf, soft, close", 0.5],
  warehouse: [
    "inside a very large quiet warehouse by day, soft air handling, a distant electric truck, calm room tone",
    10
  ],
  factory: ["clean modern factory floor, a conveyor belt rolling steadily, soft motor hum, no voices", 8],
  port: ["container port by day, far away cranes working, water against the quay, a few distant gulls", 9],
  truck: ["electric forklift drives past and sets a wooden pallet down on concrete, close, gentle", 2.5],
  crane: ["a harbor crane takes the weight of a shipping container, one heavy metal clank then a smooth winch", 3],
  stop: ["enormous deep cinematic boom, one single hit, then a long dark empty tail", 3.5],
  land: ["one very heavy solid object lands on a stone floor, huge warm satisfying thud, single impact", 1.6],
  tile: ["one thick smooth plastic block dropped flat on a table, single round thud, close", 0.6],
  parcels: ["many small cardboard boxes tumbling and landing softly one after another, light tumble", 5],
  panel: ["fast smooth airy whoosh, a large panel slides into place, soft stop at the end", 1],
  sweep: ["short quick air whoosh passing by left to right, clean, no impact", 0.7],
  pop: ["one tiny soft bubble pop, clean user interface sound", 0.5],
  tally: ["very fast mechanical counter spinning up, tiny clicks getting quicker", 1.5],
  blocks: ["long row of small wooden blocks falling into place one after another very fast, rapid light clatter", 1.9],
  warning: ["low tense warning pulse, two dull deep synth throbs, serious, no siren", 1.6],
  arc: ["an object thrown in a high arc whooshes past, rising then falling", 1.1],
  stack: ["a stack of cartons lands firmly on a warehouse floor, single solid cardboard thump", 0.8],
  click: ["a computer mouse button pressed exactly once, one single soft click, then silence", 1],
  printing: ["small office printer quickly prints three short lines, light rhythmic", 1.2],
  paper: ["one sheet of paper pulled off a pad and fluttering, crisp, close", 1],
  flying: ["a sheet of paper whips away through the air, quick flutter and whoosh", 1.1],
  flaps: ["cardboard box flaps folded shut, two quick cardboard thumps", 0.9],
  tape: ["packing tape gun pulls one strip of tape across a carton and tears it, close", 0.9],
  slap: ["hand slaps a sticker onto a cardboard box, loud crisp slap", 1.5],
  apart: ["heavy pallets slide apart across a concrete floor, low scrape, short", 1],
  horn: ["a large cargo ship sounds its horn once, long, low, majestic, far across open water", 3.5],
  sea: ["calm open ocean, water against the side of a big ship, a few distant gulls, wide", 10],
  message: ["one gentle two-note message chime, warm marimba, clean", 0.8],
  poured: ["a big heap of heavy gold coins poured onto a table quickly", 1.3],
  swept: ["a handful of coins swept off a table, quick bright metallic scatter", 0.9],
  gathered: ["stacks of coins pushed firmly together, short rich metallic clack and shimmer", 0.9],
  typing: ["someone typing fast and lightly on a laptop keyboard, continuous, close", 2],
  power: ["warm electric power up swell, energy connecting, smooth rising hum that locks in place", 1.5],
  check: ["one short marimba note, positive, bright, loud, app success sound", 1],
  cut: ["one short punchy cinematic whoosh ending in a tight low hit", 0.7],
  glow: ["warm shimmering bell swell, bright, hopeful, gentle magical sparkle", 2.2]
} as const satisfies Record<string, readonly [string, number]>
export type Effect = keyof typeof effects

if (import.meta.main) {
  const wanted = process.argv.slice(2)
  const queue = Object.entries(effects).filter(([name]) => !wanted.length || wanted.includes(name))
  await mkdir("public/sfx", { recursive: true })
  const work = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, [text, seconds]] = next
      const audio = await request("/v1/sound-generation?output_format=mp3_44100_192", {
        text,
        duration_seconds: seconds,
        prompt_influence: 0.6
      })
      await writeFile(`public/sfx/${name}.mp3`, Buffer.from(await audio.arrayBuffer()))
      process.stdout.write(`${name}\n`)
    }
  }
  await Promise.all(Array.from({ length: 4 }, work))
}
