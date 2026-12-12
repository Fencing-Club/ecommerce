# Theme blocks

The theme is moving its sections onto [Shopify theme blocks](https://shopify.dev/docs/storefronts/themes/architecture/blocks/theme-blocks).
Shared blocks live in `blocks/`. A section lists the blocks it accepts in its schema and renders them with
`{% content_for 'blocks' %}`, so merchants can add, reorder and nest them in the theme editor.

## The shared blocks

- **Heading** (`heading.liquid`): the heading text, its level (`h1` to `h4`, `h2` by default), a size from small to
  extra large, its alignment and an optional link, which makes its text a link. Level sets the document outline and
  size sets the look, so pick them separately. Large and extra large take the type scale's tighter line height, as
  the Pen sets display headings.
- **Text** (`text.liquid`): rich text in one of five styles: body, lead (larger and muted, for intros and story
  paragraphs), subtle (smaller, muted, for supporting detail), eyebrow (the small uppercase label above a heading) or
  quote (a pull quote, larger with a rule beside it), its alignment and a width limit (narrow, medium or wide). Lead
  text keeps the wide limit unless another is set; centered or right-aligned text with a limit sits in the middle or at
  the end of the space. Merchants type eyebrows in normal case; the style makes them uppercase.
- **Button** (`button.liquid`): a label, a link, a style (primary, secondary or outline), a size, an optional
  trailing arrow and Open in a new tab. It renders through `ui-button`. Without a link it shows disabled, so it stays
  visible in the editor. A button that opens a new tab says so to screen readers through the layout's new window
  message.
- **Image** (`image.liquid`): an image, shown at its own shape or cropped to square, portrait, landscape or wide, with
  an optional phone image for screens narrower than 750px and an optional link. Its alt text comes from the image in
  Shopify's files and names the link. Each image keeps its own focal point. With no image, Shopify's placeholder
  illustration shows.
- **Group** (`group.liquid`): a column or a row of any theme blocks, with a spacing step and alignment on both
  axes. Rows wrap when they run out of room. Groups nest, so a section header is a column group holding a text
  eyebrow, a heading and a row group of buttons. Homepage section headers use the small spacing step, so the eyebrow sits close to its heading. Width is fill (the space the parent gives it), fit (its blocks' width)
  or narrow (a readable line length); the parent's alignment places a fit or narrow group. A background (muted, card
  or dark), padding and corner radius from the tokens turn it into a panel. Dark swaps the color roles as the About
  page's dark panels do, so blocks inside need no dark variants. A new group has none of these, so it only arranges its
  blocks.

- **Link** (`link.liquid`): a text link, such as "View all", with an optional trailing arrow. It renders through
  `ui-link`.
- **Feature** (`feature.liquid`): a short selling point: an icon, a label, a line of detail and an optional link.
- **Product card** (`product-card.liquid`): one chosen product, shown through `ui-product-card`, with an optional
  badge and add button.
- **Phase heading** (`phase-heading.liquid`): opens an About page chapter with a referee's call. The call style puts
  its English meaning on one line, the call in very large type under it, then a rule. The eyebrow style, for the
  hero, is a short rule and the call in small capitals, with the meaning beside it on phones. The call is a level 2
  or 3 heading, or a paragraph when a level 1 heading follows it.
- **Notice** (`notice.liquid`): a message and optional details in a tinted box, through `ui-notice`, with an info or
  alert icon. It's part of the page, so screen readers don't announce it as an update.
- **Breadcrumbs** (`breadcrumbs.liquid`): the trail for the page it's on, through `ui-breadcrumbs`, for a hero that
  shows its own breadcrumbs instead of the Breadcrumbs section. Products and collections follow the main menu
  (`collection-category-tree`), an article reads its blog and first tag, a blog the tag it's filtered by, and a page
  its optional parent page. The trail writes the page's BreadcrumbList structured data, so a page has one trail: this
  block or the Breadcrumbs section. The collection banner renders it as a static block.
- **Trust line** (`trust-line.liquid`): an icon and a short sentence with an optional detail, or the free shipping
  line that reads the cart's minimum, through `ui-trust-line`. See [trust line](shopify-trust-line.md).
- **Support band** (`support-band.liquid`): the dark band asking shoppers to get in touch, through
  `ui-support-band`, with a heading, text and up to two buttons. The 404, FAQ and search pages render it as a static
  block, and the Support band section holds one for any other page. See [support band](shopify-support-band.md).

## Section shells

A section built on blocks is a thin shell. It puts its content on the page gutter, lays out its blocks and holds
only settings that belong to the whole section, such as a carousel's timing. Everything a merchant reads is a block.

- A fixed part of the layout, like the header above a grid, is a static block:
  `{% content_for 'block', type: 'group', id: 'header' %}`. Merchants edit what's inside it but can't remove it.
  The section's preset and template list it with `"static": true`.
- The repeating items render with `{% content_for 'blocks' %}`. An item only that section uses is a private block,
  such as `_category-card` in Category grid or `_hero-slide` in Hero.
- Every section has a preset whose blocks show the design, so a merchant who adds it starts from the real layout.
- Each preset names a category, which Add section groups it under: Home, About, Products, Collections, Content or
  Forms. Public blocks do the same in Add block: Basic, Layout, Products or Forms. The names are `t:` keys under
  `categories` in `locales/en.default.schema.json`. Sections that only ever sit alone in their group, such as the
  header, and private blocks need none.
- A section that belongs to one kind of page says so with `enabled_on` (`"templates": ["product"]`), so Add section
  only offers it there. A page section that suits any template instead sets
  `"disabled_on": { "groups": ["header", "footer", "custom.overlays"] }`, so it isn't offered in the header, the
  footer or Overlays, the group of layers that float over every page, such as the cart drawer
  (see [cart](shopify-cart.md)). Apps is the only section left open everywhere, since it's how app blocks reach the
  groups.
- A section that makes sense once per page, such as a hero, the product details or the buying guide, sets
  `"limit": 1`.
- Every homepage and About shell but the two heroes has three settings of its own: Background (none, muted or dark),
  Space above and below (compact, default or loose) and Anchor. The `section-shell-attributes` snippet turns them
  into the root's classes and id. Spacing and anchor rules are in `assets/section-shell.css`, which each shell links
  beside its page's file, so a new general section can use them too. The muted and dark surfaces are in `base.css`, shared
  with the Group block's background and the About page's dark panels. Dark swaps the color roles to light ones inside it, so blocks
  need no dark variants. Space scales the shell's own block padding (`--section-space`): compact halves it, loose adds
  half again. The anchor becomes a handle and the root's id, and a link ending in it stops below the header. The
  heroes are photos at a fixed height, dark by design, so they have neither.
- Shopify wraps each block in its own `<div class="shopify-block">`. Layout CSS targets the section's direct children
  (`.picks-grid > :nth-child(3)`), not the block's own root element. A `<table>` can't hold the wrapper, so blocks that
  are table rows, like the buying guide's Protection level blocks, render elements with table roles, and the wrappers
  take `display: contents` so the rows still lay out as a table's.
- In a section, `section.blocks` lists only its theme blocks, without the static ones. Each one's `type` reads as
  `@theme` and its `settings` are empty, so a section can count its blocks with `section.blocks.size` but can't read
  them. What it needs from them comes from their rendered output.
- A block can't read the variables its section assigns, and only a static block takes arguments
  (`{% content_for 'block', type: '_buy-gallery', id: 'gallery', viewer_id: viewer_id %}`). A block works out what it
  needs from `product`, `section.id`, `section.settings` and other global objects, or from a snippet both share. The
  stories' Liquid passes section variables to blocks, so check this on the store.
- A section's `{% stylesheet %}` goes into the `styles.css` bundle that every page loads, ahead of the CSS files
  sections link. CSS that only one page uses stays out of it: the homepage sections and their private blocks keep
  theirs in `assets/section-home.css`, and the About sections and theirs in `assets/section-about.css`. Each of those
  sections links its page's file, and the general sections built on the homepage's shell link `section-home.css` too.
  In both files the section and block rules come before the shared shell, so a rule that overrides a shell class
  repeats that class in its selector (`.home-section.media-content`).

The homepage sections are built this way: Hero, Featured picks, Category grid, Best sellers, Why us, Testimonials,
Brand logos and Journal highlights. Their shared shell and carousel dots are in `assets/section-home.css`. Only the
Hero's first slide can hold the page's level 1 heading; a later slide's level 1 heading renders as level 2. Each
slide can take a phone image with its own focal point, set its copy left, centered or right, darken the photo in three
steps of Overlay (the fade follows the copy's side, and covers evenly behind centered copy) and link the whole photo.
The slide link stays out of the tab order and the accessibility tree, so the slide's own buttons carry the link for
keyboard and screen reader users; over the photo, only those take clicks. Category
grid's `_category-card` blocks render through `ui-category-tile` in its card layout, and the testimonials' stars through
`ui-rating`, as on the product page. Journal highlights can show a product's linked articles in place of a blog's
latest posts, as the [gift card page](shopify-gift-card-page.md) does. In the theme editor, a category card without a
collection and Journal highlights without posts show a placeholder, as the Product card block does without a product;
on the store they're left out.
Why us puts its photo left or right of the copy (Image position), and Show first on phones and tablets picks whether
the photo or the copy leads when the two stack below 990px. Its root is the `media-content-shell` snippet, which Media
with content shares. Best sellers shows either the Product card blocks the merchant adds or a collection's first
products, with Number of products and the add button as section settings, and Products per row sets the columns on
wide screens; tablets always show two and phones one. A collection source with no collection shows empty cards in the
theme editor and only the heading on the store. Its root is the `product-list-shell` snippet, which Product list
shares.

So are the announcement bar and header in the header group, and the newsletter band and footer in the footer group.
The header's utility row links are `_utility-link` blocks, and each top-level menu item's mega menu panel is a
`_mega-menu` block, with `_mega-card`, `_mega-panel` and `_mega-feature` blocks in it
([header menu](shopify-header-menu.md#mega-menu-panels)). The search's suggestions are the static `_header-search`
block ([header menu](shopify-header-menu.md#search-and-localization)). The header's logo, main menu, selectors and
icons come from the theme's logo, the section's menu and the store. Where it floats over a hero photo, on a page that opens with a hero whose Header over this
section setting is on ([header over a hero](shopify-header-menu.md#header-over-a-hero)), it shows Theme settings >
Logo > Light logo instead, or the theme's own light mark when that's empty. The footer's
brand and contact columns are the static `_footer-brand` and `_footer-contact` blocks, and its menu columns are
`_footer-menu` blocks between them. Brand reads the logo and tagline from the theme's brand settings, and contact reads
Shopify's store details. The bottom row is the static `_footer-legal` block: the copyright line, with its own name or
the store's, and the payment method icons Shopify's payment settings list.

The 404, FAQ, Contact, Size charts and Collections pages open with a static header group, as the homepage sections
and the Journal do: an eyebrow, heading and intro where the page has them, as Text and Heading blocks merchants edit,
remove or add to. Each page's CSS sets the group's Extra large heading and Lead and Eyebrow text to the page's own
sizes, and phones set the 404 page's centered heading and text flush left, as the rest of that page.

The FAQ page's topics and questions are [Question entries](shopify-questions.md) the page links, shown through
`ui-faq-item`. The contact band under the questions is a static Support band block. The breadcrumbs above it are
the shared Breadcrumbs section, the template's first section.

The About page (`templates/page.about.json`) follows the About Us board in the Pen. Five of its sections are
chapters named after the calls of a bout, each opening with a static Phase heading: About hero (En garde), Principles
(Prêts), Timeline (Allez), Stats (Touché) and Closing (La belle). Our story, Clubs and Programs sit between them, and
Brand logos is the homepage section in its boxed layout. The hero is a full-bleed photo (a section setting) with the
header floating over it on wide screens while its Header over this section setting is on, as on the homepage. Its breadcrumbs are a static Breadcrumbs block at the
top, so the template has no Breadcrumbs section. Under its copy, the static `_bout-nav` holds a `_bout-link` per chapter; each links to its
section's anchor. Each chapter's Anchor setting defaults to the id the page has always used (`#our-story`,
`#what-we-stand-for`, `#how-far-weve-come`, `#the-numbers`, `#work-with-us`).

Clubs are `_club` blocks, with the static `_clubs-callout` band under them; program cards are `_program` blocks,
timeline steps `_milestone` blocks and figures `_stat` blocks. A program card leads with its offer (prefix, figure and
detail); one with a badge, such as Coming soon, leads with its title on the muted fill. Principles are Feature blocks,
which the section stands icon over text, then how we operate: a static row group holding the warehouse photo and a
column group of copy. The fixed parts of the other chapters are static groups too: Timeline's statement and footnote,
Stats' summary and Closing's actions. A static group keeps its place in the layout, and merchants move, remove and add
the ordinary blocks inside it. The story's photo is a section setting, so it can use the full width under the text; Photo position can also set it
beside the text, left or right, in a taller crop, and Show first on phones and tablets works as on Why us. The template sets Principles' and Brand logos' Background to muted and
Stats' to dark; the hero, the clubs callout and the closing panel use the same dark surface in their markup. The
page's shell in `assets/section-about.css` sets its larger heading scale (Large for chapter headings, Medium beside a
photo or in a panel) and the `about-lead` statement under a phase heading.

The Contact page has two sets of blocks in different places, so each sits in a static block that renders its own
children: `_contact-topics` holds the `_contact-topic` cards above the form, shown through `ui-contact-intent-card`,
and `_contact-answers` shows the page's [Question entries](shopify-questions.md) below it as quick answers, through
`ui-contact-quick-answer`, with its heading and the link to the FAQ page. The form and the direct contact column stay
section settings, and its breadcrumbs are the Breadcrumbs section too. The form always asks for a name, email and
message; Show phone field, on by default, adds a phone field.

The Product section's buy box is private `_buy-*` blocks with the static photos beside them, and takes app blocks and
the shared Text, Link, Button, Notice, Trust line, Feature and Group blocks between them. Its stock and trust lines
are children of the static `_buy-list` inside Buy buttons. See [product page](shopify-product-page.md#blocks).

## Building a new page

Some sections belong to no one page, so a merchant can build a new page in the theme editor: create a page template,
then add these sections to it.

- **Content**: any blocks in a column, at page width or narrow.
- **Media with content**: an image beside a group of blocks.
- **Product list**: chosen products, or a collection's first products, under a header.
- **Page links**: a row of cards that link to other pages.
- **Category links**: a grid of links to collections.
- **Support band**: the dark band asking shoppers to get in touch. See [support band](shopify-support-band.md).
- **FAQ**: [Question entries](shopify-questions.md), grouped by topic.

Content, Media with content and Product list are built on the homepage's shell. They link `assets/section-home.css`
and `assets/section-shell.css`, and have its Background, Space above and below and Anchor settings.

- Content holds any blocks, spaced as a homepage section spaces its header and items. Width Narrow centers them in
  the reading column of the page and article templates. Its preset starts with a heading group, as the homepage
  sections do.
- Media with content is the general form of Why us and Our story's side-by-side layout: a static Image block, which
  takes a phone image and keeps each image's focal point, beside a static content group that holds any blocks. Image
  position and Show first on phones and tablets work as on Why us, and the two share their root, `media-content-shell`.
- Product list is the general form of Best sellers: the same settings over a static header group, through the same
  root, `product-list-shell`. Its products come from a collection unless Products is set to Choose each one.

Page links and Category links are each a static header group over their blocks, with their CSS in their own
`{% stylesheet %}`:

- **Page links**: a row of `_page-link` cards, each a title, a line of description and a link, through
  `ui-page-link-card`.
- **Category links**: a grid of `_category-link` blocks, each a collection's name linking to it, through
  `ui-category-link-card`.

Their links sit in a `nav` whose name for screen readers is a section setting. A card without a link or collection is
left out, and shows only in the theme editor, asking for one. Page links right before Category links reads as one band.
The Journal article uses both; see [Journal](shopify-journal.md) for that page's sections.

## Rules

- Keep each block small: one element and the settings real sections need. Reach for a group before adding layout
  settings to another block.
- A block a single parent uses is private: its file name starts with `_` and only that parent lists it.
- A block renders through the shared `ui-*` snippet for its element when one exists, and styles only with the
  [design tokens](design-tokens.md). Its CSS sits in its own `{% stylesheet %}`, which Shopify bundles once, unless
  only one page's sections use it. Then it goes in that page's CSS file, as above.
- The root element carries `{{ block.shopify_attributes }}`, so the theme editor can select the block.
- The schema's name, labels, options and default text are `t:` keys in `locales/en.default.schema.json`, under
  `blocks`. Labels shared across blocks, like size and alignment, sit under `blocks.all`. Every block has a preset.
  Sections and theme settings follow the same rule, under `sections` and `settings_schema`.
- A setting that only matters when another is on, such as a carousel's speed under Autoplay, sets `visible_if`, so
  the editor hides it until it applies.
- A block or section whose content comes from the product or page in admin, not from its settings, says where in a
  paragraph setting, so the editor doesn't look empty.
- A block a section renders as a static block starts with a `{% doc %}` header, which Theme Check expects.
- Blocks add no page gutter. The section around them puts its content on the gutter, as described in
  [page layout](shopify-page-layout.md).
- A block or section that hides content until a shopper acts, such as a carousel slide, a drawer or a closed panel,
  shows it when the merchant selects it in the theme editor. See [theme editor](theme-editor.md).

## Stories

Each public block has stories in `stories/blocks/`, titled `Blocks/<name>`, and each section in a folder for its page
under `stories/sections/`, titled `Sections/<page>/<name>` (`Sections/Home/Hero`), which covers its private blocks. `block(type, { blocks })` and
`section(name, { blocks, staticBlocks })` from `stories/liquid.js` are their `render` functions. See
[Storybook](storybook.md).
