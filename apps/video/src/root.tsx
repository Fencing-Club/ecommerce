import { Composition, Still } from "remotion"
import { Film, Sound, Voiceover, Words } from "./film"
import { Take } from "./take"
import { fps, seconds } from "./timeline"

const shared = { durationInFrames: seconds * fps, fps, width: 1920, height: 1080 }

// The film; the voiceover alone, which the audio script renders into the film's voice track; and the whole mix without
// the picture, to check its sound quickly.
export const Root = () => (
  <>
    <Composition id="Copacker" component={Film} defaultProps={{ samples: 48 }} {...shared} />
    <Composition id="Voiceover" component={Voiceover} {...shared} />
    <Composition id="Sound" component={Sound} {...shared} />
    <Composition id="Words" component={Words} {...shared} />
    <Still id="Take" component={Take} defaultProps={{ to: "", frames: [], products: false }} width={16} height={16} />
  </>
)
