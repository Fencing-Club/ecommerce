# Video

`apps/video` holds Copacker's motion work, built with [Remotion](https://www.remotion.dev): React components rendered
frame by frame to stills and MP4. It's excluded from the Docker and Railway builds.

- `pnpm --filter video audio` cuts the score and places the sound effects into `public/audio/`, and renders the
  voiceover, each line on its cue, into one track there (Git ignores them). Run it before rendering, and again after
  changing the timeline or recording the voice.
- `pnpm --filter video dev` opens Remotion Studio at http://localhost:3100.
- `pnpm --filter video exec remotion render Copacker out/copacker.mp4` renders the film. Renders land in
  `apps/video/out/`, which Git ignores.
- `pnpm --filter video subtitles` writes the film's SRT subtitles to `out/copacker.srt`.

Remotion is free for individuals and companies of up to three employees. A larger company needs a
[company license](https://www.remotion.pro/license).

## The film

96 seconds, 16:9 at 60 fps, on a 120 BPM grid (a beat every half second, a bar every 2). It follows one product, a
seller's best-seller, from selling out to never running out again. Every feature is something that happens to it, told
to the seller in the second person, in 3D sets that show it on the app's own pages. Each chapter has its light: sea
green for stock and shipments, deep blue for the numbers, orange for Copacker, and red when it runs out.

| Time      | Section  | What it shows                                                                                |
| --------- | -------- | -------------------------------------------------------------------------------------------- |
| 0:00–0:02 | Seller   | The best-seller                                                                              |
| 0:02–0:05 | Listings | A day's sales, on the seller's own store and on Amazon                                       |
| 0:05–0:07 | Selling  | All of its stock, selling down to nothing                                                    |
| 0:07–0:14 | Sold out | The 60 days it takes to restock, a factory and a ship to scale with 18 days of stock          |
| 0:14–0:18 | Reveal   | Copacker's logo lands and the shelves refill                                                 |
| 0:18–0:24 | Connect  | Amazon, Shopify and eBay, and every order running in from them to the Sales page             |
| 0:24–0:36 | Forecast | The day it runs out, the day to reorder, the Restock page's lost sales, and the order in time |
| 0:36–0:42 | Reorder  | One click writes the purchase order, and one more sends it                                   |
| 0:42–0:46 | Packing  | The supplier packs a case and fills in the packing list                                      |
| 0:46–0:54 | Labels   | The labels coming off the supplier's page, then the whole order as a wall of cartons         |
| 0:54–0:58 | Split    | FBA, AWD and GWD in China                                                                    |
| 0:58–1:08 | Voyage   | The container at sea, with every update from the supplier, forwarder and warehouse           |
| 1:08–1:14 | Profit   | Sales as stacks of coins, each cost taking its share, and what's kept                        |
| 1:14–1:26 | Agents   | An agent asked to restock over MCP, then plan, order and ship, each back in its own set      |
| 1:26–1:30 | Stocked  | The same shelves, selling and refilling                                                      |
| 1:30–1:36 | End card | "Restocking, handled." and the call to action                                                |

`src/timeline.ts` holds the sections, the voiceover cues and every moment something happens; the sets, the words, the
score and the sound effects all read their timing from it. `src/film.tsx` puts the picture, the words and the sound
together.

- `src/world/` is the 3D picture, in three.js. Each set (`field`, `listings`, `journey`, `stores`, `forecast`, `reorder`,
  `case`, `voyage`, `profit`, `agents`) is a function of the film's time, so any frame renders on its own and the agents can
  return to other sets. `kit.ts` has the materials and the things they share, `set.ts` the geometry helpers, `light.ts` each
  set's light and `camera.ts` the camera's keyframed moves. `warehouse.ts` is the building most sets stand in, with its
  racks, lamps, belts, robots and dust, and `ship.ts` the forwarder's ship, for the sets it sails through.
- `cinema.ts` draws each frame as the average of many, moving the camera across its aperture, the light across its
  width and time across the shutter. That's what makes the depth of field, soft shadows and motion blur. The
  composition's `samples` prop is how many: 32 or more for a final render, and 6 to 12 for quick stills
  (`remotion still Copacker --props='{"samples":8}'`).
- The app's pages are real: `scripts/screens.ts` photographs them from Copacker's Storybook with the film's numbers in
  place of the stories', along with a mock store page and Amazon listing (`scripts/pages/`), into `public/screens/`,
  and notes where each button is in `src/screens.json`. `src/world/screens.ts` stands a page in a set as a window, and
  `src/screen/shots.tsx` lays pieces of one over the picture. Photograph them again when those pages change, with
  Storybook running: `node scripts/screens.ts http://127.0.0.1:<port> [name…]`. The bottle and mug on them are the
  film's own, rendered by the `Bottle` and `Mug` stills.
- `src/screen/` is everything written over the picture. Headlines are large enough to read in a small player, `pin.tsx`
  holds a label to a place in the 3D world, `axes.tsx` writes the forecast graph's axes, and `captions.tsx` lights each
  word as it's spoken, except where a headline already spells the line out.
- `src/data.ts` holds the demo business, the same brand, partners and products as the landing page's pictures of the
  app. Its numbers all agree with each other, so change them together.
- No JSX may run while a module loads (in a top-level constant, say): with TypeScript 7 the bundler compiles JSX to
  `React.createElement`, and React is only global once the composition renders. Keep JSX inside components.
- Rendering draws on the graphics card through ANGLE (`remotion.config.ts`), and a final render takes about half an
  hour. Render pieces with `--frames=<from>-<to> --muted` to redo one section on its own.

## Voice and music

- The voiceover is ElevenLabs' Brian (`nPczCjzI2devNBz1zQrb`) on Eleven v3. `src/voiceover.ts` holds each line's
  caption and the spelling the voice reads ("Co-packer", "sixty days"), with the same number of words so captions can
  follow the voice word by word.
- It's one read of the whole script, so the voice carries from line to line; lines recorded on their own each start
  over, and sound odd together. `pnpm --filter video record <voice id> [seed]` records it into `public/voiceover.mp3`,
  and where each line and word falls into `src/voiceover-takes.json`; `voices` and `audition <voice id>...` list and
  compare voices. They read `ELEVENLABS_API_KEY` from `apps/video/.env`. A new read has its own pace, so move the
  timeline's cues and moments onto its words.
- Eleven v3 now and then drops a word. `record` checks the read with ElevenLabs' speech to text and does it again if a
  word is missing, and `pnpm --filter video check:takes` does the same check on the read as it is.
- The film plays the voiceover as one continuous track, like the score, not a clip per line. When the Studio preview
  falls behind, it jumps a clip that starts late forward to catch up, cutting off its first words; a track that's
  already playing doesn't get cut. Judge the final sound from a render all the same.
- The score is one take from ElevenLabs Music (`scripts/compose.ts`), kept as `public/music/score.mp3` and cut to the
  story by `scripts/score.ts`: it falls to its quiet bass when the last bottle sells, drops with the logo, thins out under the lost sales
  and drops again when the stock is back. Both run at 120 BPM, so every cut falls on a bar.
- The sound effects are recordings from ElevenLabs too (`scripts/effects.ts`), kept in `public/sfx/`, and
  `scripts/sfx.ts` places them on the timeline's moments.
- Check that the ElevenLabs plan licenses what it made before the film is released. A free plan licenses nothing for
  commercial use, and music has terms of its own, by plan and company size.
- The `Sound` composition is the finished mix without the picture, for checking levels in seconds:
  `pnpm --filter video exec remotion render Sound out/sound.wav --codec=wav`.

## Delivery

- `node scripts/loudness.ts out/sound-48k.wav out/mix.wav` measures a mix's integrated loudness (BS.1770,
  gated) and sample peak, and writes it at the web's -14 LUFS with its peaks held down. Bring the `Sound` render to 48 kHz first:
  `pnpm --filter video exec remotion ffmpeg -i out/sound.wav -ar 48000 out/sound-48k.wav`. US broadcast wants -24 LKFS
  (ATSC A/85).
- The landing page plays the -14 LUFS web mix, made smaller and served from R2, as [Landing page](../../copacker/docs/landing-page.md#assets)
  says.
- Every figure on screen is demo data, so any customer proof added later must be real. A vertical 9:16 version would need
  its own layout.
