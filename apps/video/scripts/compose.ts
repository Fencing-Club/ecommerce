// Records a take of the film's music with ElevenLabs, into public/music/score.mp3. scripts/score.ts cuts it to the film.
// No two takes are alike, so after recording one, check where its parts fall and set the cuts in score.ts again:
//
//   node --env-file=.env scripts/compose.ts
import { mkdir, writeFile } from "node:fs/promises"
import { request } from "./audio/request.ts"

const sound = [
  "modern instrumental funk and soul",
  "live breakbeat drums with crisp hi-hats and cracking snare",
  "electric bass",
  "clavinet and Rhodes",
  "tight brass section stabs",
  "hand claps and finger snaps",
  "120 BPM",
  "bright punchy modern mix",
  "confident, witty, stylish commercial film score",
  "great production quality"
]
// How many seconds each part lasts, what plays in it, and how it feels.
const parts: [number, string, string[]][] = [
  [
    7,
    "[Intro] {finger snaps and a plucked bass riff, light and dry, hi-hats and shaker join halfway and it gets busier}",
    ["sparse", "cool", "building momentum", "no snare yet"]
  ],
  [
    5,
    "[Stop] {the band stops dead. Only a single soft Rhodes note ringing out in silence, then a loud drum fill in the last second}",
    ["almost silent", "empty", "no drums", "no bass", "lonely"]
  ],
  [
    10,
    "[Drop] {the whole band slams in on beat one, loud brass fanfare hook over a driving funk groove}",
    ["explosive", "loudest moment", "joyful", "full energy", "catchy brass hook", "crash cymbal"]
  ],
  [
    12,
    "[Groove] {tight drums, bass and clavinet, no brass melody, space for a narrator}",
    ["tight pocket", "minimal melody", "steady"]
  ],
  [10, "[Lift] {short brass stabs answer the clavinet, tambourine}", ["uplifting", "propulsive", "playful"]],
  [12, "[Hook] {brass hook returns with hand claps and percussion}", ["swagger", "punchy hits", "bright"]],
  [
    10,
    "[Voyage] {half-time drums, soaring strings and warm French horns, wide open, cinematic soul}",
    ["majestic", "expansive", "sweeping", "emotional"]
  ],
  [
    6,
    "[Coins] {pizzicato strings, bass and snaps, light and clever}",
    ["playful", "tight", "staccato", "stripped back"]
  ],
  [8, "[Curious] {muted Rhodes, ticking hi-hat, low bass pulse}", ["mysterious", "minimal", "quiet", "slowly rising"]],
  [4, "[Build] {snare roll, rising brass, big drum fill}", ["build up", "anticipation", "crescendo"]],
  [
    7,
    "[Finale] {full band with strings and the brass hook, loud and triumphant}",
    ["triumphant", "euphoric", "loudest moment", "crash cymbal"]
  ],
  [3, "[End] {one final tight band hit, then it rings out to silence}", ["definitive ending", "final stinger"]]
]

const audio = await request("/v1/music?output_format=auto", {
  model_id: "music_v2_5",
  composition_plan: {
    chunks: parts.map(([seconds, text, feel], i) => ({
      text,
      duration_ms: seconds * 1000,
      positive_styles: i ? [...feel, ...sound.slice(0, 4)] : [...sound, ...feel],
      negative_styles: ["vocals", "singing", "EDM", "house music", "synth supersaw", "lo-fi", "low quality"]
    }))
  }
})
await mkdir("public/music", { recursive: true })
await writeFile("public/music/score.mp3", Buffer.from(await audio.arrayBuffer()))
process.stdout.write("public/music/score.mp3\n")
