# Shopify Header Menu

The header renders the main menu twice: the mega menu (`snippets/header-mega-menu.liquid`) for wide screens and the
drawer (`snippets/header-drawer.liquid`) for phones and tablets. CSS shows one or the other.

The mega menu is always on the page, so its links are the ones search engines follow. The drawer keeps its copy of
the menu, with its language and country pickers, inside a `<template>` until a shopper first opens it. `HeaderDrawer`
in `assets/global.js` then builds the menu and wires its submenus. This keeps several hundred elements off every page.

Anything that reads the drawer's menu has to wait for it to open, or call `renderContent()` on the `header-drawer`
first.

## Search and localization

The header renders one search panel, beside the account and cart icons. A second copy beside the menu button only
renders without a menu or customer accounts, the layouts where the header CSS shows it.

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

The Sections/Header/Header stories scroll a page under each mode and check where the header is and which logo shows.
