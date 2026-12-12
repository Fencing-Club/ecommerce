# Theme editor

How the theme works in Shopify's theme editor: the preview follows what the merchant selects in the sidebar,
components hold still while they edit, and parts that show nothing without data show a placeholder.

## The editor script

`assets/theme-editor.js` is the theme's only editor code. `layout/theme.liquid` loads it only when
`request.design_mode` is true, so shoppers never download it. It listens for Shopify's
[editor events](https://shopify.dev/docs/storefronts/themes/best-practices/editor/integrate-sections-and-blocks),
which bubble to the document from the section's or block's element:

| Event | Fired on | Detail | When |
| --- | --- | --- | --- |
| `shopify:section:load` | The section | `sectionId` | The editor adds the section, or renders it again after a change |
| `shopify:section:unload` | The section | `sectionId` | The editor is about to remove the section or render it again |
| `shopify:section:select` | The section | `sectionId`, `load` | The merchant selects the section |
| `shopify:section:deselect` | The section | `sectionId` | The merchant moves on from it |
| `shopify:block:select` | The block | `blockId`, `sectionId`, `load` | The merchant selects the block |
| `shopify:block:deselect` | The block | `blockId`, `sectionId` | The merchant moves on from it |

A block's element is the one that carries `{{ block.shopify_attributes }}`, so every block's root element needs them.
`load` is true when the event comes from the editor rendering the section again rather than from the merchant.

What it does:

- **Carousels** (`fc-carousel`: the announcement bar, the home hero and testimonials) don't autoplay in the editor,
  from the first load and in every section the editor adds or renders again, so slides don't change under the
  merchant. Selecting a slide, or a block on one, shows that slide; on the testimonials rail, the page it's on.
- **Product details** on a phone-width preview: selecting a part opens it in the sheet, as tapping its row does, and
  moving on closes it. Overview, and every part from 750px, is already on the page, and the editor scrolls to it.
- **Cart drawer** (in the Overlays group): selecting its section or one of its blocks opens the drawer, and moving on
  closes it. The editor deselects a block before it selects the next, so the close waits a moment and a select in the
  drawer cancels it; moving between its blocks keeps it open. Before the editor renders the section again, the drawer
  closes, so the page isn't left locked. Trust lines show only while the preview's cart has items, and popular
  collections only while it's empty.
- **Mega menu** (`header-menu`) on a desktop-width preview: selecting a Mega menu block, or a Card, Panel or Feature
  block in one, opens that menu item's panel, and moving on closes it. Selecting a block in another item's panel
  switches to it, as hovering the next item does.
- **Search** (`details-modal`): selecting the header's Search block opens the search on the suggestions a shopper
  sees before typing, and moving on closes it.

## Hooking a component in

Components hold no editor code. The script drives them through their public methods, so a component that should
react to the editor gets a method that does the job for shoppers too, such as `show()` or `open()`, and an entry in
the script's `components` list:

- `element`: the component's custom element name. Every hook waits until it's defined.
- `ready(element)`: runs for each one on the page when the editor opens it, and in each section the editor adds or
  renders again.
- `unload(element)`: runs for each one in a section the editor is about to remove or render again, to undo anything
  the component did outside itself.
- `sectionSelect(element)` and `sectionDeselect(element)`: run for each one in the section the merchant selects or
  moves on from.
- `blockSelect(element, block)` and `blockDeselect(element, block)`: run for the one around the block the merchant
  selects or moves on from, with the block's element.

The mega menu's entry is the smallest example: a `blockSelect` that calls the menu's `open()` and a `blockDeselect`
that calls its `close()`. A cookie banner section in the Overlays group would add a `sectionSelect` that shows the
banner, as the cart drawer's does.

The editor moves a section's element when the merchant reorders sections, and replaces it when a setting changes.
A component sets itself up in `connectedCallback` and undoes it in `disconnectedCallback`, so both leave it working.
`fc-carousel` adds its listeners with one `AbortController` and aborts it on disconnect, so a moved carousel doesn't
step twice per arrow.

## Placeholders

A section or block that renders nothing without its data can't be seen or clicked in the preview, so the merchant
can't tell it's there. In the theme editor (`request.design_mode`) it renders a placeholder instead: the same shell
and heading shoppers would get, with a `ui-notice` saying what shows there and, where the merchant can fix it, where
to add the data. Shoppers never get a placeholder; outside the editor these render exactly as before.

- **Product card** (`blocks/product-card.liquid`) without a product: an empty card that asks for one.
- **Recently viewed**: while the shopper's list is hidden, its heading over a note. The editor's own browser history
  fills the real list when it has some, and the placeholder steps aside.
- **Related products**: before Shopify's recommendations load, and when there are none, the section's heading over a
  note.
- **Product details parts** (`blocks/_product-*`): a part the preview product has no data for shows its heading over
  a note naming the fields to fill in, through `snippets/product-details-placeholder.liquid`. It's left out of the
  section's links and the buy bar's, as it would be for shoppers. On phones it's a row like the others.

Placeholder text is a translation key like any other. Shopify escapes a translation and `ui-notice` escapes its text
again, so a straight apostrophe would show as `&#39;`; write curly apostrophes (’) in it.

## Stories

`Components/Theme editor` (`stories/components/theme-editor.stories.js`) fires the same events, with the detail
Shopify sends, on the same elements: the hero holds still, shows the slide or block selected, and keeps working after
the editor renders it again or moves it; testimonials move to a selected quote; product details opens and closes a
part's sheet on a phone and leaves the page alone from 750px; the cart drawer opens and closes as the merchant moves
through it; the mega menu opens the panel of the block selected and closes it after; the header's search opens on
its suggestions while its Search block is selected.

A story sees the editor's placeholders by setting `request.design_mode` in its globals:
`templateSection(template, key, { globals: { request: { page_type, design_mode: true } } })`, as the Recently viewed,
Related products and Product details stories do.
