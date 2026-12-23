// The film's voice, from ElevenLabs. `voices` lists the voices the key can use; `audition <voice id>...` reads the whole
// voiceover in each voice into out/auditions/, for choosing one; `record <voice id> [seed]` records the film's, and
// `check` transcribes it and lists any words it skipped. The key comes from ELEVENLABS_API_KEY in .env.
import { execFile } from "node:child_process"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { promisify } from "node:util"
import { z } from "zod"
import { type Line, voiceover } from "../src/voiceover.ts"
import { request } from "./audio/request.ts"
import { Alignment, cut, type Takes } from "./takes.ts"

const Voice = z.object({
  voice_id: z.string(),
  name: z.string(),
  labels: z.record(z.string(), z.string()).optional()
})

const listVoices = async () => {
  const { voices } = z
    .object({ voices: z.array(Voice) })
    .parse(await (await request("/v2/voices?page_size=100")).json())
  for (const voice of voices) {
    process.stdout.write(`${voice.voice_id}  ${voice.name}  (${Object.values(voice.labels ?? {}).join(", ")})\n`)
  }
}

// The script as it's read: a paragraph for each part of the story, so the voice runs on within one and breathes between.
const paragraphs: readonly (readonly Line[])[] = [
  ["bestSeller", "sells", "gone"],
  ["restock", "late"],
  ["hundreds"],
  ["told", "connect"],
  ["forecast", "lost", "holidays"],
  ["order"],
  ["amazon", "checks", "awd", "gwd", "limits"],
  ["packing", "checked", "labels", "split"],
  ["voyage"],
  ["sold", "profit"],
  ["agents", "asked", "does"],
  ["stocked", "end"]
]
const script = paragraphs.map((ids) => ids.map((id) => voiceover[id].spoken).join(" ")).join("\n\n")
// Eleven v3 takes direction in brackets, which it doesn't read out, and rests between lines set apart. Without either it
// runs its sentences together. The pace still changes from seed to seed, so record a few and keep one of about 3.3 words
// a second, which `quicken` then brings up to the film's pace.
const directed = paragraphs.map((ids) => `[slowly] ${ids.map((id) => voiceover[id].spoken).join("\n\n")}`).join("\n\n")

const audition = async (voiceIds: readonly string[]) => {
  await mkdir("out/auditions", { recursive: true })
  for (const voiceId of voiceIds) {
    const voice = Voice.parse(await (await request(`/v1/voices/${voiceId}`)).json())
    const audio = await request(`/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
      text: directed,
      model_id: "eleven_v3"
    })
    const file = `out/auditions/${voice.name.split(" ")[0].toLowerCase()}.mp3`
    await writeFile(file, Buffer.from(await audio.arrayBuffer()))
    process.stdout.write(`${file}\n`)
  }
}

// What a take actually says, from ElevenLabs' speech to text.
const transcribe = async (audio: Buffer) => {
  const form = new FormData()
  form.append("model_id", "scribe_v1")
  form.append("language_code", "en")
  form.append("tag_audio_events", "false")
  form.append("file", new Blob([new Uint8Array(audio)], { type: "audio/mpeg" }), "take.mp3")
  return z
    .object({ text: z.string() })
    .parse(await (await request("/v1/speech-to-text", form)).json())
    .text.trim()
}

// A text's letters and digits, each with the index of its word, so spellings like "Co-packer" and "F.B.A." compare
// equal to "Copacker" and "FBA".
const lettersOf = (text: string) =>
  text
    .split(/\s+/)
    .flatMap((word, index) => [...word.toLowerCase()].filter((c) => /[a-z0-9]/.test(c)).map((c) => ({ c, index })))

// The words of `said` that `heard` mostly lacks: its letters lined up with the longest common subsequence, and a word
// counted as skipped when fewer than half of its letters were heard.
const unheard = (said: string, heard: string) => {
  const a = lettersOf(said)
  const b = lettersOf(heard)
  const lengths = Array.from({ length: a.length + 1 }, () => Array.from({ length: b.length + 1 }, () => 0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i]![j] =
        a[i]!.c === b[j]!.c ? lengths[i + 1]![j + 1]! + 1 : Math.max(lengths[i + 1]![j]!, lengths[i]![j + 1]!)
    }
  }
  const matched = new Set<number>()
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i]!.c === b[j]!.c) {
      matched.add(i)
      i++
      j++
    } else if (lengths[i + 1]![j]! >= lengths[i]![j + 1]!) {
      i++
    } else {
      j++
    }
  }
  return said.split(/\s+/).filter((word, index) => {
    const own = a.map((letter, i) => ({ ...letter, i })).filter((letter) => letter.index === index)
    return own.length > 0 && own.filter(({ i }) => matched.has(i)).length < own.length / 2
  })
}

const read = "public/voiceover.mp3"
// How much faster the film plays the read than it was spoken, at the same pitch.
const quicken = 1.12
const quickened = async (audio: Buffer) => {
  const cli = join(dirname(createRequire(import.meta.url).resolve("@remotion/cli/package.json")), "remotion-cli.js")
  const spoken = "out/spoken.mp3"
  await mkdir("out", { recursive: true })
  await writeFile(spoken, audio)
  const faster = ["-af", `atempo=${quicken}`, "-b:a", "192k"]
  await promisify(execFile)(process.execPath, [cli, "ffmpeg", "-y", "-i", spoken, ...faster, read])
  return readFile(read)
}

const captions = Object.values(voiceover)
  .map(({ caption }) => caption)
  .join(" ")

// Transcribes a read and lists the words it skipped, and any it added.
const compare = async (audio: Buffer) => {
  const transcript = await transcribe(audio)
  return { skipped: unheard(captions, transcript), added: unheard(transcript, captions) }
}

// Where each word of the script is heard in a read. The timings that come with a read count the pause before a line as
// part of its first word, which would bring every line in late.
const align = async (audio: Buffer) => {
  const form = new FormData()
  form.append("text", script)
  form.append("file", new Blob([new Uint8Array(audio)], { type: "audio/mpeg" }), "read.mp3")
  return Alignment.parse(await (await request("/v1/forced-alignment", form)).json())
}

const check = async () => {
  const { skipped, added } = await compare(await readFile(read))
  process.stdout.write(`skipped [${skipped.join(" ")}] added [${added.join(" ")}]\n`)
}

// Records the whole script in one read, so the voice carries from line to line, into public/voiceover.mp3, and where
// each line falls in it into src/voiceover-takes.json. Eleven v3 now and then drops a word, so a read that skips any is
// done again. The same voice and seed give much the same read. Afterwards, `pnpm --filter video audio` rebuilds the
// voiceover track the film plays.
const record = async (voiceId: string, seed: number) => {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await request(`/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
      text: directed,
      model_id: "eleven_v3",
      seed: seed + attempt,
      voice_settings: { stability: 0.5, speed: 0.7 }
    })
    const audio = Buffer.from(await response.arrayBuffer())
    const { skipped } = await compare(audio)
    if (skipped.length === 0) {
      const takes: Takes = { voiceId, lines: cut(await align(await quickened(audio)), voiceover) }
      await writeFile("src/voiceover-takes.json", `${JSON.stringify(takes, null, 2)}\n`)
      return
    }
    process.stdout.write(`Seed ${seed + attempt} skipped [${skipped.join(" ")}]\n`)
  }
  throw new Error("Every read skipped a word")
}

const [command, ...args] = process.argv.slice(2)
if (command === "voices") {
  await listVoices()
} else if (command === "audition" && args.length > 0) {
  await audition(args)
} else if (command === "record" && args[0]) {
  await record(args[0], Number(args[1] ?? 1))
} else if (command === "check") {
  await check()
} else {
  throw new Error("Usage: elevenlabs.ts voices | audition <voice id>... | record <voice id> [seed] | check")
}
