// Shoots the film's 3D picture in Blender, into public/footage.mp4, which the film then plays under its words. The `Take`
// still hands each frame's shapes, prints and places over to this script, and scripts/blender/shoot.py stands the same
// picture up in Blender and shoots it.
//
//   node scripts/shoot.ts [--from=<seconds>] [--to=<seconds>] [--every=2] [--samples=32] [--scale=67] [--keep]
//
// It shoots one film frame out of `every`, at `scale` percent of 1920x1080. `from` and `to` reshoot one stretch and leave
// the rest of the footage as it was. `keep` skips frames that are already shot, to pick up where it was stopped. It needs
// Blender 5.2 and an NVIDIA card; set BLENDER to the program when it's installed somewhere else.
import { spawn } from "node:child_process"
import { once } from "node:events"
import { createWriteStream } from "node:fs"
import { access, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import { dirname, join } from "node:path"
import { pipeline } from "node:stream/promises"
import { setTimeout } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"
import { fps, seconds, sectionAt } from "../src/timeline.ts"

const { values } = parseArgs({
  options: {
    from: { type: "string", default: "0" },
    to: { type: "string", default: String(seconds) },
    every: { type: "string", default: "2" },
    samples: { type: "string", default: "32" },
    scale: { type: "string", default: "67" },
    keep: { type: "boolean", default: false }
  }
})
const every = Number(values.every)
const blender = process.env.BLENDER ?? "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe"
const remotion = fileURLToPath(new URL("./remotion-cli.js", import.meta.resolve("@remotion/cli/package.json")))
const work = "out/shoot"
const pictures = `out/footage-${values.scale}`
// The most frames handed over at a time, and how many stretches are on the go at once: while Blender shoots one, the next
// is handed over.
const stretch = 250
const atOnce = 2

const run = async (program: string, args: string[]) => {
  const child = spawn(program, args, { stdio: ["ignore", "ignore", "pipe"] })
  let said = ""
  child.stderr.on("data", (part) => (said += part))
  const [code] = await once(child, "close")
  if (code !== 0) {
    throw new Error(`${program} stopped with ${code}\n${said.slice(-2000)}`)
  }
}

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false
  )
const picture = (frame: number) => join(pictures, `${String(frame).padStart(5, "0")}.jpg`)

// Whatever the still sends goes to a file of the same name, in the folder of its stretch.
const endings: Record<string, string> = { shape: "shape", print: "png", frame: "frame" }
const server = createServer((request, response) => {
  response.setHeader("Access-Control-Allow-Origin", "*")
  response.setHeader("Access-Control-Allow-Headers", "*")
  const [, part, kind, name] = (request.url ?? "").split("/")
  if (request.method !== "POST" || !part || !kind || !name || !(kind in endings)) {
    response.end()
    return
  }
  pipeline(request, createWriteStream(join(work, part, kind, `${name}.${endings[kind]}`))).then(
    () => response.end(),
    () => response.writeHead(500).end()
  )
})

// Blender shoots one stretch at a time. The card often drives the screen too, and several Blenders at full size can hang
// the graphics driver, and the whole computer with it.
let card: Promise<unknown> = Promise.resolve()
const onCard = (work: () => Promise<void>) => {
  const turn = card.then(work, work)
  card = turn
  return turn
}

const shoot = async (to: string, frames: number[]) => {
  const part = String(frames[0])
  const folder = join(work, part)
  await Promise.all(Object.keys(endings).map((kind) => mkdir(join(folder, kind), { recursive: true })))
  const props = join(folder, "props.json")
  await writeFile(props, JSON.stringify({ to: `${to}/${part}`, frames }))
  const still = ["still", join(work, "bundle"), "Take", join(folder, "done.png"), `--props=${props}`]
  await run(process.execPath, [remotion, ...still, "--timeout=600000", "--log=error"])
  const script = ["-b", "--python-exit-code", "1", "-P", "scripts/blender/shoot.py", "--"]
  await onCard(() => run(blender, [...script, folder, pictures, values.samples, values.scale, ...frames.map(String)]))
  await rm(folder, { recursive: true })
  process.stdout.write(`${(frames[0] ?? 0) / fps}s: ${frames.length} frames\n`)
}

const unshot = async (frames: number[]) => {
  const shot = await Promise.all(frames.map((frame) => exists(picture(frame))))
  return frames.filter((_, i) => !shot[i])
}

// The graphics driver can still give up now and then, and the fonts come over the network, so a stretch that stops is
// taken up again a minute later where it got to.
const finish = async (to: string, frames: number[], tries = 5) => {
  try {
    await shoot(to, frames)
  } catch (error) {
    if (tries === 0) {
      throw error
    }
    const left = await unshot(frames)
    process.stdout.write(`${(frames[0] ?? 0) / fps}s: stopped with ${left.length} frames left, trying again\n`)
    if (left.length > 0) {
      await setTimeout(60_000)
      await finish(to, left, tries - 1)
    }
  }
}

// The frames in stretches of a similar length, each within one scene.
const split = (frames: number[]) => {
  const scenes: number[][] = []
  let last = ""
  for (const frame of frames) {
    const section = sectionAt(frame / fps)
    if (section !== last) {
      scenes.push([])
      last = section
    }
    scenes.at(-1)?.push(frame)
  }
  return scenes.flatMap((its) => {
    const parts = Math.ceil(its.length / stretch)
    return Array.from({ length: parts }, (_, i) =>
      its.slice(Math.round((i * its.length) / parts), Math.round(((i + 1) * its.length) / parts))
    )
  })
}

const first = Math.ceil((Number(values.from) * fps) / every) * every
const all = Array.from({ length: Math.ceil((Number(values.to) * fps - first) / every) }, (_, i) => first + i * every)
const left = values.keep ? await unshot(all) : all

if (left.length > 0) {
  await mkdir(work, { recursive: true })
  await mkdir(dirname(picture(0)), { recursive: true })
  await run(process.execPath, [remotion, "bundle", "src/index.ts", `--out-dir=${join(work, "bundle")}`, "--log=error"])
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  if (!address || typeof address === "string") {
    throw new Error("The server has no port")
  }
  const to = `http://127.0.0.1:${address.port}`
  const stretches = split(left)
  const next = async () => {
    for (let frames = stretches.shift(); frames; frames = stretches.shift()) {
      await finish(to, frames)
    }
  }
  await Promise.all(Array.from({ length: atOnce }, next))
  server.close()
}

// Every frame that's been shot, one after another.
const reel = (await readdir(pictures)).filter((name) => Number.parseInt(name, 10) % every === 0).toSorted()
const missing = Math.ceil((seconds * fps) / every) - reel.length
if (missing > 0) {
  process.stdout.write(`${missing} frames are still to shoot, so there's no footage yet.\n`)
} else {
  const size = ["-f", "image2pipe", "-framerate", String(fps / every), "-c:v", "mjpeg", "-i", "-"]
  const encode = ["-c:v", "libx264", "-preset", "medium", "-crf", "14", "-pix_fmt", "yuv420p", "public/footage.mp4"]
  const ffmpeg = spawn(process.execPath, [remotion, "ffmpeg", "-y", "-loglevel", "error", ...size, ...encode], {
    stdio: ["pipe", "inherit", "inherit"]
  })
  for (const name of reel) {
    if (!ffmpeg.stdin.write(await readFile(join(pictures, name)))) {
      await once(ffmpeg.stdin, "drain")
    }
  }
  ffmpeg.stdin.end()
  const [code] = await once(ffmpeg, "close")
  if (code !== 0) {
    throw new Error("Couldn't put the footage together")
  }
  process.stdout.write("public/footage.mp4\n")
}
