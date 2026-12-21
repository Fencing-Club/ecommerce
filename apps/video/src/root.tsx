import { Composition, Still } from "remotion"
import { Film, Sound, Voiceover } from "./film"
import { Photo, photo } from "./photo"
import { fps, seconds } from "./timeline"

const shared = { durationInFrames: seconds * fps, fps, width: 1920, height: 1080 }

// The film; the voiceover alone, which the audio script renders into the film's voice track; and the whole mix without
// the picture, to check its sound quickly. Then the products' photographs, for the pages the film shows them on.
export const Root = () => (
  <>
    <Composition id="Copacker" component={Film} defaultProps={{ samples: 48 }} {...shared} />
    <Composition id="Voiceover" component={Voiceover} {...shared} />
    <Composition id="Sound" component={Sound} {...shared} />
    <Still id="Bottle" component={Photo} defaultProps={{ what: "bottle" }} {...photo} />
    <Still id="Mug" component={Photo} defaultProps={{ what: "mug" }} {...photo} />
  </>
)
