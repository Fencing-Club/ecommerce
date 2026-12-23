# Video

`apps/video` holds Copacker's motion work, built with [Remotion](https://www.remotion.dev): React components rendered
frame by frame to stills and MP4. It's excluded from the Docker and Railway builds.

- `pnpm --filter video audio` cuts the score and places the sound effects into `public/audio/`, and renders the
  voiceover, each line on its cue, into one track there (Git ignores them). Run it before rendering, and again after
  changing the timeline or recording the voice.
- `pnpm --filter video dev` opens Remotion Studio at http://localhost:3100.
- `node scripts/shoot.ts`, from `apps/video`, shoots the film's 3D picture in [Blender](https://www.blender.org) into
  `public/footage.mp4`, which Git ignores. It needs Blender 5.2 and an NVIDIA card. As it stands it's a smaller cut for
  review, at half the frames; `--every=1 --scale=100` shoots the one to publish, which takes hours. `--keep` picks up where
  it was stopped, `--from` and `--to` reshoot one stretch, and the top of the script says what else it takes.
- `pnpm --filter video exec remotion render Copacker out/copacker.mp4 --props='{"samples":1,"footage":"footage.mp4"}'` puts
  the words and the sound over the footage. Renders land in `apps/video/out/`, which Git ignores.
- `pnpm --filter video subtitles` writes the film's SRT subtitles to `out/copacker.srt`.

Remotion is free for individuals and companies of up to three employees. A larger company needs a
[company license](https://www.remotion.pro/license).

## The film

About two and a half minutes, 16:9 at 60 fps, on a 120 BPM grid (a beat every half second, a bar every 2). It's told to the seller in
the second person. It opens on their best-seller running out, then pulls back to everything else they sell, since
Copacker helps most with hundreds of products. From there one supplier's order, of several products, goes all the way
through. A few rules hold throughout:

- Nothing is shown before the voice names it, and every number and page agrees.
- A scene stays until its line has been said, and changes within about a second and a half of it. No line runs over a
  cut, and no scene waits in silence.
- There's one thing to read at a time, and it stays up long enough to read twice. The film doesn't burn in
  captions, since they'd compete with it; `pnpm --filter video subtitles` writes them for a player to switch on.

| Section  | What it shows                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------------ |
| Seller   | The best-seller on the seller's desk                                                                         |
| Listings | A day's sales on the desk's screen: the seller's own store and Amazon, side by side                          |
| Selling  | All of its stock, selling down to nothing                                                                    |
| Sold out | The days it takes to restock, a factory and a ship to scale with the days of stock left                      |
| Hundreds | A wall of everything the seller sells, each product running out on its own date                              |
| Reveal   | Copacker's logo lands on its orange tile, the shelves fill, and what's due to be reordered lights up                            |
| Connect  | Amazon, Shopify and eBay connected at the desk, then the units left going down                             |
| Forecast | The day a product runs out, the day to reorder, how many, the sales lost by ordering late, and the holidays  |
| Reorder  | One click writes a purchase order for everything due from a supplier, and one more sends it                  |
| Shipment | The order becomes a shipment for each Amazon network                                                         |
| Rules    | The first check, at Amazon's dock doors: AWD's one SKU per carton, GWD's no oversize items, and the limits all three set         |
| Packing  | The second check: the supplier fills in the packing list, and a carton packed too heavy is refused           |
| Split    | The port: a container each for FBA, AWD and GWD, and the first lifted aboard                                 |
| Voyage   | The container at sea, with every update from the supplier and forwarder                                      |
| Doorstep | A customer's order arrives                                                                                   |
| Profit   | Amazon's warehouse: sales as stacks of coins, each cost taking its share, and what's left                    |
| Agents   | The desk at night: an agent is asked to restock, and plans, sends and ships the order                        |
| Stocked  | The wall of shelves again, all of it in stock                                                                |
| End card | The logo's tile, "Restocking, handled." and the call to action                                                                |

`src/timeline.ts` holds the sections, the voiceover cues and every moment something happens; the sets, the words, the
score and the sound effects all read their timing from it. `src/film.tsx` puts the picture, the words and the sound
together.

- `src/world/` is the 3D picture, in three.js. Each set is a function of the film's time, so any frame renders on its
  own: `office` (the desk, and the scenes at it: `listings`, `stores`, `reorder`, `agents`), `field`, `journey`,
  `shelves`, `forecast`, `docks`, `factory`, `voyage` (the port and the sea, around one ship), `doorstep` and `profit`.
  `goods.ts` has everything the seller sells, `kit.ts` the materials and the things the sets share, `cartons.ts` the
  supplier's cartons, `warehouse.ts` what the warehouses and the factory stand in, and `camera.ts` the camera's
  keyframed moves.
- Blender shoots the picture. The `Take` still (`src/take.tsx`) hands over every shape, print, place, light and camera
  move, and `scripts/blender/shoot.py` stands the same thing up there. `scripts/blender/finishes.py` says what each
  material is made of, by its name in `kit.ts`, so give a new material a name it knows.
- Without footage, the film draws a draft of the picture itself (`cinema.ts`), which is what Studio shows. Work on a
  scene's layout and timing there, but judge its look from Blender's frames: their light and materials are different.
  The composition's `samples` prop is how many draws the draft averages, 6 to 12 for a quick still
  (`remotion still Copacker --props='{"samples":8}'`).
- The app's pages are real: `scripts/screens.ts` photographs them from Copacker's Storybook with the film's numbers in
  place of the stories', along with mock pages for a store, an Amazon listing and an AI agent (`scripts/pages/`), into
  `public/screens/`, and notes where each button is in `src/screens.json`. `src/world/screens.ts` stands a page in a
  set as a window, and `src/screen/shots.tsx` lays pieces of one over the picture. Photograph them again when those
  pages change, with Storybook running: `node scripts/screens.ts http://127.0.0.1:<port> [name…]`.
- `src/screen/` is everything written over the picture. Headlines are large enough to read in a small player, `pin.tsx`
  holds a label to a place in the 3D world, `axes.tsx` writes the forecast graph's axes, and `type.tsx` sets the headlines.
- `src/logo.ts` holds Copacker's logo: the name packed into a square, in white on the orange tile that lands in the
  reveal and on the end card, and the C alone for small marks. The app still shows an icon in its place, so `scripts/screens.ts`
  puts the C there as it photographs a page.
- `src/data.ts` holds the demo business, the same brand, partners and products as the landing page's pictures of the
  app. Its numbers all agree with each other, so change them together.
- No JSX may run while a module loads (in a top-level constant, say): with TypeScript 7 the bundler compiles JSX to
  `React.createElement`, and React is only global once the composition renders. Keep JSX inside components.
- Remotion draws on the graphics card through ANGLE (`remotion.config.ts`).

## Voice and music

- The voiceover is Mark (`1SM7GgM6IMuvQlz2BwM3`), from ElevenLabs' voice library, on Eleven v3. `src/voiceover.ts` holds each line's
  caption and the spelling the voice reads ("Co-packer", "sixty days"), with the same number of words so subtitles can
  follow the voice.
- It's one read of the whole script, so the voice carries from line to line; lines recorded on their own each start
  over, and sound odd together. `pnpm --filter video record <voice id> [seed]` records it into `public/voiceover.mp3`,
  and where each line and word falls into `src/voiceover-takes.json`; `voices` and `audition <voice id>...` list and
  compare voices. They read `ELEVENLABS_API_KEY` from `apps/video/.env`. A new read has its own pace, so move the
  timeline's cues and moments onto its words.
- Left alone, Eleven v3 runs the script's sentences together, and its speed setting hardly changes that. Asking for a slow
  read, with each line set apart, gives each one its own shape, but drags. So `record` asks for the slow read and plays
  it back faster at the same pitch (`quicken` in `scripts/elevenlabs.ts`). The pace still differs from seed to seed, so
  record a few and keep a calm one.
- The script talks to a seller in whole sentences: each one says what happens, why it matters or what to do next, so it
  makes sense without the picture.
- Eleven v3 now and then drops a word. `record` checks the read with ElevenLabs' speech to text and does it again if a
  word is missing, and `pnpm --filter video check:takes` does the same check on the read as it is.
- The film plays the voiceover as one continuous track, like the score, not a clip per line. When the Studio preview
  falls behind, it jumps a clip that starts late forward to catch up, cutting off its first words; a track that's
  already playing doesn't get cut. Judge the final sound from a render all the same.
- The score is one take from ElevenLabs Music (`scripts/compose.ts`), kept as `public/music/score.mp3` and cut to the
  story by `scripts/score.ts`: it falls to its quiet bass when the last bottle sells, drops with the logo, goes quiet for the agents and
  drops again when everything is back in stock. Both run at 120 BPM, so every cut falls on a bar.
- The sound effects come from two places. Real places, machines, cardboard and paper are cut from a licensed sound
  library by `scripts/library.ts`, which says which recording and which seconds. The license covers the finished film but
  not handing out the recordings, so they never go in this repository. Set `SOUND_LIBRARY` to the library's folder to build
  the effects. The designed ones, such as hits and chimes, are recorded with ElevenLabs by `scripts/effects.ts` and kept in
  `public/sfx/`. `scripts/sfx.ts` places both on the timeline's moments. They stay soft and sit under the voice: the sound of each
  place, and one for each thing that lands. The bottles make none.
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
