# Floating layers

The header, its mega menu, the product page's buy bar, drawers and dropdown menus float above the page. Each must
paint above everything that scrolls under it.

## The rule

A floating layer's `z-index` only counts inside the nearest stacking context around it. So:

- Render a fixed or floating element outside any `position: sticky` ancestor. Sticky always makes a stacking context,
  even with `z-index: auto`, and anything positioned later on the page then paints over what's inside it. The buy bar
  renders as a direct child of `<product-page>`, outside the sticky buy box, for this reason.
- Keep it out of ancestors with `transform`, `filter`, `opacity` below 1, `isolation: isolate`, `contain` or
  `will-change`. Each one makes a stacking context too.
- Give the element that sets the `z-index` a position at all times. The header's section wrapper is
  `position: relative` when it isn't pinned, so its `z-index` always applies.

Layers that float over every page and start closed, such as the cart drawer, are sections of the Overlays group
(`sections/overlay-group.json`). The layout renders the group last, after the footer group, so nothing positioned later
on the page paints over them.

Review apps and other embeds add positioned content of their own, so a layer that breaks the rule shows up under
them first.

## The checks

Stories render sections inside Shopify's section wrapper, so Storybook stacks them the way a store does. Two page
stories check the layers:

- Pages/Product page, Menu over page: an open mega menu covers the photos and buy box.
- Pages/Product page, Buy bar above page: the buy bar covers positioned content scrolled under it.

Add a check like these for a new floating layer.
