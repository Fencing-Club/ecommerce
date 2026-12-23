import { AbsoluteFill, Html5Audio, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion"
import { ramp } from "./motion"
import { Overlay } from "./screen/overlay"
import { cues, fps } from "./timeline"
import { isLine, voiceover } from "./voiceover"
import takes from "./voiceover-takes.json"
import { World } from "./world/world"

// The film plays `footage`, the picture Blender shot, from public/. Without any it draws a draft of the picture itself,
// each frame the average of `samples`.
export type FilmProps = { samples: number; footage?: string }

const lines = Object.keys(voiceover).filter(isLine)

// The score dips under the voice, and only a little under the last line, so the ending stays full.
const spoken = lines.map((id) => ({ id, from: cues[id] + takes.lines[id].start, to: cues[id] + takes.lines[id].end }))
const musicVolume = (t: number) => {
  const under = Math.max(
    0,
    ...spoken.map(
      ({ id, from, to }) => (id === "end" ? 0.6 : 1) * Math.min(ramp(t, from - 0.2, from), 1 - ramp(t, to, to + 0.3))
    )
  )
  return 0.54 - 0.37 * under
}

// The voiceover alone, each line of the read on its cue. `pnpm --filter video audio` renders it into one track,
// public/audio/voiceover.wav, for the film to play. A line started partway through playback gets skipped ahead whenever
// the preview falls behind, cutting off its first words; one track playing from the start never does.
export const Voiceover = () => (
  <AbsoluteFill>
    {lines.map((id) => {
      const { from, length } = takes.lines[id]
      return (
        <Sequence key={id} from={Math.round(cues[id] * fps)} durationInFrames={Math.round(length * fps)} layout="none">
          <Html5Audio
            src={staticFile("voiceover.mp3")}
            trimBefore={Math.round(from * fps)}
            trimAfter={Math.round((from + length) * fps)}
          />
        </Sequence>
      )
    })}
  </AbsoluteFill>
)

// The film's sound: the voiceover, the score and the sound effects, each one track from start to end.
export const Sound = () => (
  <>
    <Html5Audio src={staticFile("audio/voiceover.wav")} volume={1.3} pauseWhenBuffering />
    <Html5Audio src={staticFile("audio/score.wav")} volume={(frame) => musicVolume(frame / fps)} pauseWhenBuffering />
    <Html5Audio src={staticFile("audio/sfx.wav")} volume={0.85} pauseWhenBuffering />
  </>
)

// The words alone, with nothing behind them, to check them over a frame of the picture.
export const Words = () => <Overlay t={useCurrentFrame() / fps} />

// The film: the 3D picture, the words and cards over it, and the sound.
export const Film = ({ samples, footage }: FilmProps) => {
  const t = useCurrentFrame() / fps
  return (
    <AbsoluteFill>
      {footage ? <OffthreadVideo src={staticFile(footage)} muted /> : <World t={t} samples={samples} />}
      <Overlay t={t} />
      <Sound />
    </AbsoluteFill>
  )
}
