// The voiceover's word timings, as src/voiceover-takes.json keeps them, and how one read of the whole script is cut into
// its lines.
import { readFile } from "node:fs/promises"
import { z } from "zod"
import { fps } from "../src/timeline.ts"

export const Takes = z.object({
  voiceId: z.string(),
  // Each line's place in the read: `from` is where it's cut, and the rest is counted from there.
  lines: z.record(
    z.string(),
    z.object({
      from: z.number(),
      length: z.number(),
      start: z.number(),
      end: z.number(),
      words: z.array(z.object({ text: z.string(), start: z.number(), end: z.number() }))
    })
  )
})
export type Takes = z.infer<typeof Takes>

export const readTakes = async () => Takes.parse(JSON.parse(await readFile("src/voiceover-takes.json", "utf8")))

// Where each word of a script is heard in its recording, from ElevenLabs' forced alignment, the gaps between words
// counted as words of their own.
export const Alignment = z.object({
  words: z.array(z.object({ text: z.string(), start: z.number(), end: z.number() }))
})

const seconds = (value: number) => Math.round(value * 1000) / 1000
// The most of the pause kept before a line and after it.
const lead = 0.1
const tail = 0.35

// Cuts a read into its lines, each in the pause either side of it, on a frame.
export const cut = (alignment: z.infer<typeof Alignment>, script: Record<string, { spoken: string }>) => {
  const words = alignment.words.filter(({ text }) => text.trim())
  let next = 0
  const lines = Object.entries(script).map(([id, { spoken }]) => {
    const own = words.slice(next, (next += spoken.split(" ").length))
    if (own.map(({ text }) => text).join(" ") !== spoken) {
      throw new Error(`The read doesn't line up with ${id}`)
    }
    return { id, own, start: own[0]?.start ?? 0, end: own.at(-1)?.end ?? 0 }
  })
  return Object.fromEntries(
    lines.map(({ id, own, start, end }, i) => {
      const before = (start - (lines[i - 1]?.end ?? 0)) / 2
      const after = ((lines[i + 1]?.start ?? Number.POSITIVE_INFINITY) - end) / 2
      const from = Math.max(0, Math.floor((start - Math.min(lead, before)) * fps) / fps)
      const length = Math.round((end + Math.min(tail, after) - from) * fps) / fps
      return [
        id,
        {
          from: seconds(from),
          length: seconds(length),
          start: seconds(start - from),
          end: seconds(end - from),
          words: own.map((word) => ({
            text: word.text,
            start: seconds(word.start - from),
            end: seconds(word.end - from)
          }))
        }
      ]
    })
  )
}
