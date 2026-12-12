# Storybook

The theme's component library lives in Storybook 10 (`@storybook/html-vite`). Each story renders a real theme snippet
through liquidjs in the browser, with the theme's CSS, scripts and settings, so a change to a snippet shows up in its
story. Storybook is where components get built and reviewed before they go into sections, and its stories are the
stable entries for visual regression testing.

```bash
pnpm --filter @repo/fc-theme-base storybook
```

It runs at `http://localhost:6107`.

## How a story renders Liquid

- `stories/liquid.js` builds a liquidjs engine over every file in `snippets/` and `sections/`, and exports
  `renderLiquid(name, variables)`, `snippet(name)`, `block(type)` and `section(name)`. `snippet(name)` makes a story's
  args the snippet's variables, as `{% render name, ... %}` would. `block(type, { blocks })` makes them a theme block's
  settings and renders it as a section's `{% content_for 'blocks' %}` would, with `blocks` nested inside it.
  `section(name, { blocks, staticBlocks, variables })` makes them a section's settings, with its theme blocks, the
  static blocks its `{% content_for 'block' %}` tags render, and extra globals such as `blogs`. As on a store, the
  snippets a section renders can read `section`, and `section.blocks` gives each theme block's id but not its
  settings. `id` sets `section.id`, so a page of sections gives each its own. A section renders inside the wrapper Shopify adds, with its schema's tag and class, and `group` adds a
  section group's class (`header-group` for the header), so position and stacking set on the wrapper work as on the
  store. Every render gets the theme settings from `config/settings_data.json`, a sample `shop` with the store's
  address, email, phone and payment methods and Merchant Kit's trust signals (`stories/merchant-kit.json`), and a
  `localization` with two markets and two languages.
  `snippet(name, { globals })` replaces any of these, or adds others such as `customer` or `linklists`, for every
  snippet the render reaches; as a function it gets the story's args, so each story can give the reward progress its
  own cart total.
- `tests/helpers/shopify-liquid.mjs` holds the stand-ins for Shopify's own tags and filters (`t`, `money`,
  `image_url`, `asset_url`, `form` and the rest). The unit tests and the component lab register the same ones.
- The same file makes liquidjs read templates as Shopify does (`shopifyParsing`). When `{%-` or `{{-` trims a run of
  text that's only whitespace, Shopify keeps its first character, so a snippet that starts with `{% enddoc %}` and a
  line break before `{%- liquid` puts that line break before its output: strip a captured snippet before comparing
  it. And Shopify ends `{{` at its first `}`, even inside quotes, so a template with a brace in an output tag fails to
  render.
- `.storybook/preview.js` writes the CSS variables `layout/theme.liquid` writes: the color schemes from
  `config/settings_data.json` and `snippets/theme-tokens.liquid`. `.storybook/preview-head.html` loads the CSS and
  scripts the layout loads on every page. A story passes `stylesheets` to `snippet()` for the CSS its section adds.
- Theme assets are served at `/theme-assets/`, and `asset_url` points there. They can't use `/assets/`, because Vite
  serves the SVGs that stories inline from that path.
- `globals=pen:capture` in a story's URL renders it inside the capture marker storybook-to-pen reads, 1440px wide with
  images loading at once, so the compiler can draw a page, such as Pages/Product page, as native layers in the Pen.

- `{% content_for 'blocks' %}` renders the theme blocks of the section or block it sits in, each from
  `blocks/<type>.liquid` with `block` set and its settings filled from the block's schema defaults, inside the
  `shopify-block` wrapper Shopify adds. `{% content_for 'block', type: 'x', id: 'y' %}` renders one static block from
  the section's `static_blocks`. As on a store, `section.blocks` leaves the static blocks out.

## Stories from the store's templates

A section's first story shows it as the store has it, so Storybook can't drift from what the theme editor saved.
`stories/templates.js` reads `templates/*.json`, `templates/metaobject/*.json` and the `sections/*-group.json` section
groups:

- `templateSection(template, key)` renders one section of a template or group with every block, static block and
  setting saved there, in order. `key` is the section's key in the file, or its type when only one section has it.
  Its args replace settings, so a state story can start from the store's setup. `variables` adds the page's objects,
  such as `product` or `collection`.
- `templatePage(template)` renders a whole page as its layout does: the header group, the template's sections in
  `<main>`, then the footer group, or the password layout's own header and footer. Every template has a page story in
  `stories/pages/`.
- Settings that point at store resources read as the store's resources. `stories/store.js` builds the menus, pages,
  collections and Journal from the content pack in `content/`, and `shopify://` links become paths. Products and
  photos come from `stories/store-catalog.json`, a snapshot of the contosocamp store: its products, its collections'
  and articles' photos, and the images the templates and settings name. Photos load from Shopify's CDN at the width
  the theme asks for, so stories need a network connection to show them. A collection without its own photo shows its
  first product's, as on Shopify. A product the snapshot doesn't have shows the theme's placeholder instead of a photo. Refresh the snapshot with `stories/capture-store.mjs`; its header has the commands.
- App blocks, such as Judge.me's, render from the app's own code on the store, so stories leave them out.

`tests/stories.test.js` fails when a section has no story, when a section a template uses has no story set up from a
template, or when a template has no page story.

The stand-ins only approximate Shopify. `{% form %}` renders nothing, `{% paginate %}` shows only the first page, the
theme's own images ignore their sizes, and there are no section rendering or store requests. `divided_by` rounds down
only when the template writes the divisor as a whole number, such as `200`, since liquidjs reads `100.0` as `100`.
liquidjs reads a variable named `size` that nothing set as the number of globals, where Shopify reads nil, so the
globals set `size` to nothing; without that, `ui-icon`'s `size | default: 16` drew 5px icons. The shop's Brand entries
are the ones the content pack installs, from `content/brands-source.json` and its logos, keyed by the vendor's handle
as on the store, so product cards show the logos of the store catalog's vendors.
Check sections on the contosocamp store before release.

## Writing stories

- Stories live in `stories/`, grouped as `foundations/` (the design tokens and the
  [page gutter](shopify-page-layout.md#the-checks)), `elements/`, `inputs/`, `components/`, `blocks/` (the
  [theme blocks](theme-blocks.md)) and `sections/`, which has a folder per page (`sections/home/`). They can't sit beside
  the Liquid, because Shopify only accepts Liquid and JSON in the theme's folders.
- Name the story file after the component (`button.stories.js` for `ui-button.liquid`) and title it by group
  (`Elements/Button`). Give each state its own story.
- A section a template uses opens with a story from that template (`templateSection`). Further stories show states
  the template doesn't, such as no results or a sold-out product, and start from the template's setup where they can.
- Every story has a `play` function that checks behavior, text, roles and attributes, never colors. Each story's
  accessibility check runs too, and a violation fails the test.
- Shared fixtures (products, carts, reviews, articles) live in `stories/fixtures.js`. Their products are the store's
  own, from the snapshot, with names and prices to match. The theme shows product photos whole on square tiles, so
  fixtures use only a product's square photos, which `squarePhotos(handle)` in `stories/store.js` gives. Other
  pictures, such as an article's, use the theme's own sample images. The cart lab in `tests/component-library/` uses
  the same store products.
- Storybook runs the `<script>` tags in a story's markup, but without waiting for them, so a play test can start
  first. A story whose test needs a script loads it before rendering with `loaders: [loadScript('file.js')]`, or
  `loadModule` for a script the theme loads as a module. A snippet rendered alone, without the section that adds its
  script tag, gets its script the same way. A classic script that declares top-level names fails when it runs twice,
  so don't also load one the story's markup already loads, such as `policy-page.js`. Loaders run together, so a
  script that needs another one first loads both in one loader.
- Stories find snippets and sections by name in one list, so a snippet can't share a section's name. That's why
  quick view's dialog is `quick-view-dialog` and its product is `product-quick-view`.
- A component that talks to Shopify gets a stand-in from a loader: the cookie banner a fake Customer Privacy API, and
  predictive search a `fetch` that answers its suggest requests with the `predictive-search` section rendered from a
  fixture.
- Foundations stories paint with the live CSS variables, so a token change shows there too.

## Tests

Vitest runs every story's play function and accessibility check in Chromium:

```bash
pnpm --filter @repo/fc-theme-base exec vitest run --project storybook
```

`pnpm test` and `pnpm verify` run only the unit tests, which include the story coverage check. CI's `theme-stories` job runs the stories whenever the theme
changes.
