# Shopify Header Menu

The header renders the main menu twice: the mega menu (`snippets/header-mega-menu.liquid`) for wide screens and the
drawer (`snippets/header-drawer.liquid`) for phones and tablets. CSS shows one or the other.

The mega menu is always on the page, so its links are the ones search engines follow. The drawer keeps its copy of
the menu inside a `<template>`, as a plain list of the same `<a href>` links, with one copy of the caret icon.
`HeaderDrawer` in `assets/global.js` builds that list into the drawer's submenus and wires them once the page is idle
on phones and tablets, where the drawer is the menu, so the first tap only slides it in. Desktops build it only if the
drawer opens. The drawer's language and country pickers are copies of the utility row's, made at the same time, with
ids that start `Drawer` where the row's start `Utility`. Either way the parsed page skips several hundred elements.

Anything that reads the drawer's menu has to wait for it to be built, or call `renderContent()` on the `header-drawer`
first.

Opening the drawer measures the header's bottom edge and sets it on the `header-drawer` as `--header-bottom-position`,
so only the drawer restyles; its height is the rest of the screen, in `dvh`. The header's promo and utility rows,
which phones hide while the drawer is open, come back as soon as it starts closing, so the page moves with the tap or
key press and browsers don't count it as a layout shift. The drawer is pinned where it opened (`menu-closing`) until it
has slid away, so it doesn't jump.

## Mega menu panels

Each top-level item with links under it opens a panel with the item's title, Shop all and a body. The body comes from
the header's **Mega menu** block (`_mega-menu`) whose Menu item matches the item's title, so renaming an item in the
store's menu means renaming its block too. Its Layout lays out the item's links:

- **Cards**: a photo card for each link. A **Card** block (`_mega-card`) whose title matches a link gives that card its
  image, or one of the theme's photos, and its line of copy. Without one, the card shows the linked collection's image
  and the start of its description.
- **Columns**: each link as a heading over the links under it.
- **Panels**: a **Panel** block (`_mega-panel`) for each outlined panel, each with its title and copy over the item's
  links.

A **Feature** block (`_mega-feature`) adds a card after the links: Photo, like Clothing's sizing guide, or Tool, the
dark card with a button, like the weapon and kit builders. Its link is the menu item's unless it sets one. An item
without a Mega menu block shows its links as columns when they have links of their own, and as cards when they don't.
The mega menu card and panel are components (`ui-mega-card`, `ui-mega-panel`); `assets/component-mega-menu.css` styles
the menu.

A section can't place its blocks one by one, and a block can't take arguments. So the header captures its blocks'
output once, and each Mega menu block wraps its body in a marker named for its item (`<!--fc-slot:weapons-->`).
`snippets/mega-menu-slot.liquid` picks a body out by name for its item's panel, and gives the utility row everything
outside the markers. Card blocks fill their card's slot the same way, and Panel and Feature blocks leave markers for
the item's links and address, which the Mega menu block fills in. Each block names its variables for itself, since the
stories' Liquid shares variables between blocks where the store doesn't.

The Sections/Header/Header stories open each layout, and one with no Mega menu blocks.

## Search and localization

The header renders one search panel, beside the account and cart icons. A second copy beside the menu button only
renders without a menu or customer accounts, the layouts where the header CSS shows it.

Opening the search puts focus in its field, and Escape or closing it returns focus to Search. The panel shows at once
when it opens and only waits when it closes, so it can fade out: while it's still hidden, the field can't take focus.

What the panel shows when a shopper opens it, before they type, is the header's static Search block
(`blocks/_header-search.liquid`): recent searches beside the collections chosen in Theme settings > Popular
collections, each of which can be turned off, with the collections' heading and how many show. The header renders the
block in each copy of its search while predictive search is on, passing that copy's field id, and the block renders
`snippets/predictive-search-idle.liquid` with its settings. The search page and the 404 page render that snippet with
its defaults, which match the block's. With popular collections off, the search opens on its field alone until the
shopper has searched; with both off there's no panel. Results come from the `predictive-search` section through
Section Rendering, so they follow Theme settings > Search, not the block. Selecting the block in the theme editor opens
the search on its suggestions ([theme editor](theme-editor.md)). Storybook: `Components/Predictive search`, the Header
stories.

The country picker lists every market, so `country-localization` keeps the list in a `<template>` until the picker
first opens, when `assets/localization-form.js` puts it in. The flags only show in that list, so the template also
holds the `country-flags.css` link and the sprite loads on first open. `section-header.css` sizes the flag box, so the
list doesn't shift when the sprite arrives.

## Sticky header

The header's Sticky header setting says how it follows the page. `assets/sticky-header.js` reads it from
`data-sticky-type` on `sticky-header` and sets classes on the header's section, which `section-header.css` and
`base.css` style:

- **On scroll up** (the default): the header scrolls away as the shopper scrolls down and slides back in when they
  scroll up (`shopify-section-header-hidden`, `shopify-section-header-sticky`).
- **Always**: the header stays at the top of the screen. The section is `position: sticky` with `top: 0`; where it
  floats over a hero, the script fixes it (`shopify-section-header-pinned`) once the announcement bar has scrolled
  away.
- **Off**: the header stays at the top of the page and scrolls away with it. The script only measures its height.

Once the shopper has scrolled past it, a pinned header is compact (the logo folds away) and solid. Where the header
floats over a hero photo it's see-through only at the top of the page, in every mode: Off never pins it, so it stays
see-through as it scrolls away.

## Header over a hero

Home hero and About hero have a Header over this section setting, on by default. When it's on, the hero marks its root
with `data-header-overlay`. If that hero is the page's first section, the header floats over its photo from 990px and
is see-through, with the light logo. Turning the setting off, or putting another section first, gives the normal header
above the page. Any page can open this way, such as a landing page that starts with a hero.

The header can't see the page's sections, so it always carries `header-wrapper--translucent` and the light logo, which
loads lazily so pages that never show it don't fetch it. `section-header.css` applies the floating and see-through
rules only on a page whose `main` opens on the marker, with `:has()`; the scope sits in `:where()`, so it adds no
specificity. The sticky script takes the class off while the header is pinned in every mode, which only shows over a
hero. Below 990px the header stays solid in the page flow.

The Sections/Header/Header stories scroll a page under each mode and check where the header is and which logo shows.
The Pages/Home page stories check that the header floats over the hero with the setting on and sits above it with the
setting off.
