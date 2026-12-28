# Landing page

Anyone signed out sees the sellers' page at `/` (`src/app/page.tsx`). Signed in, `/` still goes straight to their home.
Suppliers have their own page at `/suppliers` (`src/app/suppliers/page.tsx`), open to anyone. Most visitors sell, so
the sellers' page says nothing to suppliers; the bar's switch leads to theirs. The contact page at `/contact`
(`src/app/contact/page.tsx`) shares the bar, and the privacy policy, terms and unsubscribe page share the whole frame.
Their parts live in `src/components/marketing/`:

| File | What it is |
| --- | --- |
| `site.tsx`, `site-styles.ts` | The frame the pages share, which sets their colors, gutters and easings, and the type and buttons they use. |
| `nav.tsx`, `site-links.tsx` | The bar with its Sellers and Suppliers switch and the phone's menu, and links to a page's sections from any page. |
| `landing.tsx`, `suppliers.tsx` | The two pages, section by section. |
| `hero.tsx`, `headline.tsx` | The top of each page. The sellers' headline takes turns saying what Copacker does. |
| `tour.tsx` | What Copacker does, each job linked to its section, with screens of the app to look through. |
| `purchase-orders.tsx`, `labels.tsx`, `barcode.tsx` | The paperwork behind an order: the packet, the labels, the packing check and Amazon's programs. |
| `journey.tsx` and `journey-*.ts` | One purchase order's trip from the factory to Amazon, as a 3D diorama the page's scroll plays. |
| `split-shipments.tsx`, `split-motion.ts` | One order splitting between four warehouses. |
| `stock-sync.tsx`, `stock-motion.ts`, `store-marks.tsx` | Orders from every store moving one stock count, and the stores' marks. |
| `restock-plan.tsx` | The reorder date, on a chart of the stock running down. |
| `profit.tsx`, `profit-data.ts` | A sample month's profit by store, with every cost Copacker counts. |
| `catalog.tsx` | A supplier's catalog, as a buyer sees it. |
| `agents.tsx`, `talk-motion.ts` | Your agent and your partners' agents working on one order over MCP. |
| `connect.tsx`, `setups.ts`, `copy-button.tsx` | Each agent's setup to copy, and the CLI's commands. |
| `faq.tsx` | The questions. |
| `waitlist.tsx`, `waitlist-scene.tsx`, `waitlist-pallet.ts` | The waitlist (`#join`), which posts to `/api/mailing-list`, beside a pallet whose last carton is addressed to whoever is typing. |
| `footer.tsx`, `footer-name.tsx`, `footer-letters.ts`, `letter-physics.ts` | The links, above Copacker's name in solid letters to throw about and pack into a carton. |
| `contact.tsx`, `contact-form.tsx`, `contact-label.tsx` | The contact page, its form, which posts to `/api/contact`, and the carton label that fills in with it. |
| `film.tsx`, `film-dialog.tsx` | The button that plays the ad, and its dialog, loaded once the page is idle or on the first click. |
| `cookie-banner.tsx` | Asks before Google Analytics sets cookies. "Cookie settings" in the footer opens it again. On a legal page it takes the other corner, clear of the contents. |
| `legal.tsx`, `unsubscribe.tsx` | The privacy policy's and terms' document, and the unsubscribe page. |
| `demo.ts`, `prep-files.ts`, `parts.tsx`, `packed.ts` | The sample order every section follows, its files, the small pieces the sections share and the logo. |

## What the pages say

- The sample data tells one story: order PO-1048, the same bottles, companies, dates and counts in every section, from
  `demo.ts`. Change them there. Names and numbers are made up, and the profit figures are a sample month.
- Amazon's programs are spelled out where they appear, with Amazon's own page about each. The packing check and the
  packet's notes follow Amazon's rules. The one warning the pages show is the suffocation warning, in yellow, which
  Amazon requires on polybags. Choking hazard labels are only for toys with small parts, so leave them out.
- Every cost named in `profit-data.ts` is one Copacker reads or lets a team enter. Add a cost there only once the app
  counts it.
- The screens in the tour are pictures of the real app with demo data, `public/marketing/screen-*.webp`. They're in
  English in every language. Take them again when those pages change.
- The stores' marks in `store-marks.tsx` are drawn to stand in for the stores' own logos.

## Pictures that move

- Each picture is laid out as it ends, so it's complete before any script runs, with reduced motion, and in print. A
  `*-motion.ts` file then plays it from the start with the Web Animations API, through `useMotion` (`motion.ts`): it
  starts once enough of the picture is on screen, rests while it's out of sight, and has a button to pause it.
- The 3D scenes are the journey, the waitlist's pallet and the footer's letters, all with three.js. `use-scene.ts`
  fetches a scene's code only as it comes near, and `scene-kit.ts` keeps its drawing buffer within what a phone can hold.
  When a browser can't draw a scene, the page shows a picture of it from `public/marketing/`. When a phone drops a
  scene's context, the scene is built again once the browser gives it back.
- The journey's world is posed for a point on the trip, 0 to 1, so scrolling plays it both ways. `journey-trip.ts` turns
  the page's scroll into that point, and `journey-steps.ts` holds the six steps' words and documents. The world's own
  timing is in `journey-world.ts`, so change them together. Remake `public/marketing/journey/` when the world changes:
  one picture per step, with the words and cards hidden.
- With reduced motion the journey lists its steps one after another, over a still world. The headline stays on its first
  phrase and the letters stand where they land.
- `letter-physics.ts` moves the letters in small steps, ten to a frame, which keep a stack from toppling.

## Performance

- The pages load none of the app's providers (AuthKit, the data cache, tooltips, the theme) and only the messages their
  components use, so a visitor's HTML and JavaScript carry none of the app. The app's layouts bring those themselves
  (`AppProviders`).
- What every page downloads is the entry chunk: React, the router and whatever `router.tsx`, `__root.tsx` and the route
  files import outside `component` and `errorComponent`, which load with their page. Keep those imports to functions and
  schemas: one component imported there reaches every visitor. The [search params](routes.md#search-params) use Zod Mini
  for the same reason.
- The chunk groups in `vite.config.ts` (`codeSplitting`) only join small files, so a page doesn't ask for a hundred of
  them: the entry's modules, the ones the marketing pages use, and the portal's shell. A group also takes everything its
  modules import, so one that gathers npm packages by name puts the app's libraries on these pages.
- `e2e/public/landing.spec.ts` fails when a public page's scripts grow past its limit. Find what joined them before
  raising it.
- Each section below the first view goes in `Below` (`parts.tsx`). React starts it apart from the others, so no one task
  holds the page up, and the browser lays it out and draws it only as it comes near the screen. Give it about the height
  it has on a phone and on a wide screen, which keeps the scrollbar steady and links to later sections on target. The
  journey sets its own height, so it does the same without it. A section's words and formatting belong in its own
  component, not the page's, or they all run in the page's first task.
- Chrome closes the last page's drawing a second after a visit begins, and the page stops until its graphics are free.
  The first view has to be drawn by then, so keep what's slow for a graphics card out of it: masks, and photos rounded
  with CSS. `stage-phone.webp` has its fade in the file, `ridge.webp` its rounded corners, and the headline's mask waits
  for the first turn.
- The hero's cards slide in together and are solid from the first frame. A card that fades in, or comes in later, leaves
  the first view unfinished for as long as it takes.
- Work the first view doesn't need waits until the page has loaded and is idle (`use-page-idle.ts`). The contact form's
  schema uses Zod Mini.
- Animations move only transform and opacity where they can, so the compositor runs them off the main thread.

## How it works

- To see the signed-out page while signed in, open the same Portless URL in a separate browser context,
  where the session cookie isn't set.
- There are no paid plans, so the page asks only for a sign-up, and says it's free.
- The contact form emails each message through Resend to `CONTACT_EMAIL`, with replies going to the person who wrote
  (`src/server/contact.ts`). Like the waitlist, its endpoint takes anyone, turns away bots that fill in a hidden
  field, and slows down more than five messages from one address in ten minutes (`src/server/rate-limit.ts`).
- Every setup in `setups.ts` adds the hosted server, `https://copacker.ai/mcp`, which isn't built yet, and signs in with
  OAuth; each follows the client's own docs as of September 2026. For those sign-ins to work unaided, the server's OAuth needs dynamic
  client registration or client metadata documents, `iss` in its authorization response, loopback redirects on any
  port, and refresh tokens (`offline_access`), or ChatGPT signs people out when the first token expires.
- Copacker lets teams in a few at a time, so the pages link to neither sign-in nor sign-up: the bar's and hero's
  buttons go to the waitlist. `/login` and `/signup` still work for anyone with the link.
- The waitlist is WorkOS's (`src/server/mailing-list.ts`): each signup is an entry on the environment's default
  waitlist, which the Waitlist feature (Authentication, Features) created. Its additional fields are whether the person
  sells or supplies, the page's language, and the site it came from, since local, staging and production share the
  WorkOS environment. Approving an entry (Users, Waitlist) sends WorkOS's invitation; its link, the application's User invitation URL, opens `/signup` with
  `invitation_token`, where the form keeps to the invited address and signing up accepts the invitation, which
  confirms the address without a code. The endpoint takes anyone signed out, so it checks the address, turns away bots
  that fill in a hidden field, and slows down more than five signups from one address in ten minutes. WorkOS returns an
  address's existing entry unchanged, so an entry created in the last minute counts as new; someone new gets one
  welcome email (`waitlist-welcome` in `packages/copacker-emails`) through Resend, about selling or supplying, in
  the language the page was shown in, with replies going to `CONTACT_EMAIL`, and `CONTACT_EMAIL` gets a plain-text notice with the address, whether they
  sell or supply, and the language, whose replies reach the person who joined. WorkOS's own waitlist confirmation email isn't asked for. The welcome
  carries a signed link to `/unsubscribe`, which asks before leaving since mail scanners open links, and a
  one-click `List-Unsubscribe` header that posts to `/api/mailing-list/unsubscribe`; leaving deletes the entry, so
  joining again is new. The signature is keyed on `TOKEN_ENCRYPTION_KEY`, so the links need no storage.
- Google Analytics counts visits to these pages on `https://copacker.ai`, in the "Copacker" property, once a visitor
  accepts its cookies. Before that nothing loads from Google. `src/lib/analytics.ts` lists the pages and has the
  measurement ID. The app, sign-in, `/unsubscribe`, staging and local copies are never counted. Because some of their
  addresses carry tokens, each page view is sent with an address the code sets, and "Page changes based on browser
  history events" stays off in the property's web stream.
- The privacy policy and terms are written from what the code does: the stores Copacker reads (and that it keeps no
  customer's name, email address, phone number or address), the providers that run it, its cookies and its AI import.
  Amazon's, Amazon Ads' and eBay's developer programs read the policy's marketplace data section. When a data flow
  changes, such as a new provider, store, cookie or AI feature, change the text and its date with it. The terms leave out
  the company's legal name, address and governing law until they're settled.
- `/robots.txt` and `/sitemap.xml` come from `src/app/robots.ts` and `src/app/sitemap.ts`, at `APP_URL`. The sitemap
  lists the marketing pages; add a new one there. Robots.txt closes the API, the portal's pages (the sidebar's `areas`
  in `src/lib/access.ts`, and Settings) and the sign-in steps whose links carry tokens. `tests/robots.test.ts` fails if
  a page under `(portal)` isn't closed.

## Assets

`stage-phone.webp` is the right side of `stage.webp` with its top faded out, and is what phones show. When the picture
changes, make it again from `apps/copacker/public/marketing`:

```sh
ffmpeg -y -i stage.webp -vf "crop=1567:1536:257:0,format=yuva420p,geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='255*min(1,(Y+0.5)/(0.3*H))'" -c:v libwebp -quality 80 -compression_level 6 stage-phone.webp
```

The film, at 1080p and 60 fps with its sound at -14 LUFS, is in the `copacker-media` R2 bucket, named for the first 8
characters of its SHA-256 (`film-8d8a1b1d.mp4`), and `film-dialog.tsx` plays it from `https://media.copacker.ai/`.
`apps/copacker/public/marketing/` holds its poster and the social image, both from the film's end card. After rendering
the film to `out/copacker.mp4` and its levelled mix to `out/mix.wav` (see [Video](../../video/docs/README.md#delivery)),
export them again from `apps/video`:

```sh
pnpm exec remotion ffmpeg -y -i out/copacker.mp4 -i out/mix.wav -map 0:v -map 1:a -c:v libx264 -preset slow -crf 25 -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart out/film.mp4
pnpm exec remotion ffmpeg -y -ss 142 -i out/copacker.mp4 -frames:v 1 -vf scale=1280:-2 -q:v 3 ../copacker/public/marketing/film.jpg
pnpm exec remotion ffmpeg -y -ss 142 -i out/copacker.mp4 -frames:v 1 -vf crop=1920:1008:0:36,scale=1200:630 -q:v 3 ../copacker/public/marketing/og.jpg
```

Then upload the new cut under its own hash and point `film-dialog.tsx` at it. A new name means no cache holds an old
cut, so there's nothing to purge. The bucket answers range requests, which Safari needs to play and seek it.

```sh
npx wrangler r2 object put copacker-media/film-<hash>.mp4 --file=out/film.mp4 --content-type=video/mp4 --cache-control="public, max-age=31536000, immutable" --remote
```
