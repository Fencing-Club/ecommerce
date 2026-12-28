// Measures a 48 kHz stereo WAV's integrated loudness (ITU-R BS.1770: K-weighted, gated, in LUFS) and its sample peak.
// Given somewhere to write to, it writes the mix there at the loudness the web plays, with its highest peaks held down.
// Usage: node scripts/loudness.ts <file.wav> [levelled.wav]
import { readFile } from "node:fs/promises"
import { writeWav } from "./audio/dsp.ts"

const [path, levelled] = process.argv.slice(2)
if (!path) {
  throw new Error("Usage: node scripts/loudness.ts <file.wav> [levelled.wav]")
}
// In LUFS and dBFS.
const target = -14
const ceiling = -1.5

// The channels of a PCM or float WAV, as numbers from -1 to 1.
const decode = (file: Buffer) => {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  let format = { encoding: 0, channels: 0, rate: 0, bits: 0 }
  for (let at = 12; at + 8 <= file.length;) {
    const id = file.toString("ascii", at, at + 4)
    const size = view.getUint32(at + 4, true)
    if (id === "fmt ") {
      format = {
        encoding: view.getUint16(at + 8, true),
        channels: view.getUint16(at + 10, true),
        rate: view.getUint32(at + 12, true),
        bits: view.getUint16(at + 22, true)
      }
    }
    if (id === "data") {
      const bytes = format.bits / 8
      const frames = Math.floor(Math.min(size, file.length - at - 8) / (bytes * format.channels))
      const channels = Array.from({ length: format.channels }, () => new Float32Array(frames))
      for (let frame = 0; frame < frames; frame++) {
        for (let channel = 0; channel < format.channels; channel++) {
          const offset = at + 8 + (frame * format.channels + channel) * bytes
          channels[channel]![frame] =
            format.encoding === 3 ? view.getFloat32(offset, true) : view.getInt16(offset, true) / 32768
        }
      }
      return { rate: format.rate, channels }
    }
    at += 8 + size + (size % 2)
  }
  throw new Error(`${path} has no audio data`)
}

// The two-stage K-weighting filter at 48 kHz: a high shelf for the head, then a high-pass.
const weighted = (input: Float32Array) => {
  const stages = [
    { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] },
    { b: [1, -2, 1], a: [-1.99004745483398, 0.99007225036621] }
  ]
  let signal = input
  for (const { b, a } of stages) {
    const out = new Float32Array(signal.length)
    let [x1, x2, y1, y2] = [0, 0, 0, 0]
    for (let i = 0; i < signal.length; i++) {
      const x = signal[i]!
      const y = b[0]! * x + b[1]! * x1 + b[2]! * x2 - a[0]! * y1 - a[1]! * y2
      ;[x2, x1, y2, y1] = [x1, x, y1, y]
      out[i] = y
    }
    signal = out
  }
  return signal
}

const { rate, channels } = decode(await readFile(path))
if (rate !== 48000) {
  throw new Error(`${path} is ${rate} Hz; decode it at 48 kHz`)
}

const loudness = (power: number) => -0.691 + 10 * Math.log10(power)
const mean = (powers: readonly number[]) => powers.reduce((sum, power) => sum + power, 0) / Math.max(1, powers.length)

// The loudness of a mix: its mean square in 400 ms blocks overlapping by 75%, summed over the channels, without the
// quiet ones.
const integrated = (mix: readonly Float32Array[]) => {
  const filtered = mix.map(weighted)
  const length = filtered[0]?.length ?? 0
  const block = 0.4 * rate
  const blocks: number[] = []
  for (let start = 0; start + block <= length; start += block / 4) {
    let power = 0
    for (const channel of filtered) {
      let sum = 0
      for (let i = start; i < start + block; i++) {
        sum += channel[i]! ** 2
      }
      power += sum / block
    }
    blocks.push(power)
  }
  const audible = blocks.filter((power) => loudness(power) > -70)
  return loudness(mean(audible.filter((power) => loudness(power) > loudness(mean(audible)) - 10)))
}

const report = (name: string, mix: readonly Float32Array[]) => {
  const peak = Math.max(...mix.map((channel) => channel.reduce((most, x) => Math.max(most, Math.abs(x)), 0)))
  process.stdout.write(
    `${name}: ${integrated(mix).toFixed(1)} LUFS, sample peak ${(20 * Math.log10(peak)).toFixed(1)} dBFS\n`
  )
}

// Turns a mix up or down, easing the gain down just before a peak that would pass the ceiling, and back up after it.
const limited = (mix: readonly Float32Array[], gain: number) => {
  const most = 10 ** (ceiling / 20)
  const ahead = Math.round(0.004 * rate)
  const back = Math.exp(-1 / (0.09 * rate))
  const length = mix[0]?.length ?? 0
  const needed = Float32Array.from({ length }, (_, i) => {
    const high = Math.max(...mix.map((channel) => Math.abs(channel[i]!))) * gain
    return high > most ? most / high : 1
  })
  const out = mix.map(() => new Float32Array(length))
  let held = 1
  let sum = ahead
  const recent = new Float32Array(ahead).fill(1)
  for (let i = 0; i < length + ahead; i++) {
    // The least gain any sample in the window ahead needs, let go of slowly, then averaged over that same window.
    let least = 1
    for (let j = Math.max(0, i - ahead); j <= Math.min(length - 1, i); j++) {
      least = Math.min(least, needed[j]!)
    }
    held = Math.min(least, 1 - (1 - held) * back)
    sum += held - recent[i % ahead]!
    recent[i % ahead] = held
    if (i >= ahead) {
      for (const [n, channel] of out.entries()) {
        channel[i - ahead] = Math.max(-most, Math.min(most, mix[n]![i - ahead]! * gain * (sum / ahead)))
      }
    }
  }
  return out
}

report(path, channels)
if (levelled) {
  // Holding the peaks down takes a little loudness with it, so the gain is set twice.
  let gain = 10 ** ((target - integrated(channels)) / 20)
  gain *= 10 ** ((target - integrated(limited(channels, gain))) / 20)
  const mix = limited(channels, gain)
  report(levelled, mix)
  const [left, right] = mix
  if (!left || !right) {
    throw new Error(`${path} isn't in stereo`)
  }
  await writeWav(levelled, { left, right }, rate)
}
