# Product card

`snippets/ui-product-card.liquid` is the one product card. The homepage, collection grid, search results and the
product page's recommendations all render it, and its stories render the same snippet.

## What it shows

- **Photo.** Square, on the muted tile, with photos multiplied onto it so white backdrops blend in. A photo that isn't
  square fits whole inside the tile instead of being cut off, as every product photo does (see
  [the product page](shopify-product-page.md)). All of the product's images; the ones after the first wait until the
  shopper reaches for them (see [Photo loading](#photo-loading)). On pointer screens hovering shows arrows and a
  progress bar; touch screens swipe and the bar follows, except in a row that itself swipes sideways, such as You might
  also like, where the card keeps its first photo. `assets/product-card-gallery.js` runs the arrows
  and the bar.
- **Protection level**, top left, from `custom.protection_rating` and `custom.fie_status` through
  `snippets/ui-protection-badge.liquid`. Non-FIE adds nothing to the rating.
- **Sale or Sold out**, top right. A sale shows the percentage off the compare price. A sold-out card fades its photo
  and drops the sale.
- **Brand logo**, bottom left, for other brands only. On pointer screens it sits in the corner as far in as the badges,
  and makes way when hovering or keyboard focus on the photo shows the progress bar; touch screens, which always show
  the bar, put it above. It comes from the Brand entry (Content > Metaobjects > Brand)
  whose handle is the vendor's handle: Fence With Fun (FWF) is `fence-with-fun-fwf`. Our own brand has no entry, so it
  shows none, and a brand without an entry shows none either. Give every other vendor an entry with its logo; the
  content pack makes them from `content/brands-source.json` ([content pack](../content/README.md)).
- **Name**, up to two lines. Its hover underline runs under both lines.
- **Price row**: the price, the struck compare price, then up to three color swatches and how many more there are.
  Card prices drop trailing zeros. When the variant at the card's price has a unit price, it shows under the price,
  small and muted, as on the [product page](shopify-product-page.md); the predictive search row leaves it out. A color
  with its own photo is a button. Pointing at it, or tabbing onto it, shows that photo for as long as the pointer or
  focus stays; moving on puts the photo back. Clicking it, or Enter or Space, chooses it: the photo stays, the swatch
  gets the dark ring and the card's links point at that color. A color under the pointer gets a grey ring. Touch
  screens choose on tap. Colors without their own photo are plain swatches.

## Hover

On pointer screens, hovering a grid card clears the way to its photo, in steps:

- It waits 60ms first, so a pointer sweeping across the grid doesn't set off every card it crosses.
- The badges and the brand logo fade and slide 4px away over 200ms, while the photo grows to 104% over 600ms. The grey
  tile stays behind it.
- Over the photo, the arrows slide in from the sides and Quick view and the progress bar rise into place, starting at
  160ms. They show only while the pointer is on the photo.
- Leaving is quicker: the controls go in 100ms, the photo settles over 300ms and the badges come back last.
- A new color's photo fades in over 200ms, a swatch's ring fades in, and the name's underline draws in from the left.
- With reduced motion, things only fade; nothing moves or grows.

The Pen's Product card row draws the Hover and Color hover states, with the timing laid out in its Hover motion panel.
`assets/component-ui.css` holds the timing.

## Photo loading

A card's first photo loads when it nears the screen. The collection grid and search results load the first row of
their first page right away, and the first card's photo at high priority and preloaded (`image_fetchpriority: 'high'`,
`image_preload: true`), since it is the largest image on screen when the page opens.

The card renders only its first photo. The others come as data, a `<script type="application/json" data-card-photos>`
with each photo's address and alt text, so a page of cards stays small. Until they're built, the track keeps room for
them (`--photos`), so a swipe can start on the first touch.

Pointing at the photos, touching them or tabbing in builds the others without their sources and gives the next one its
source; an arrow, a swipe or a color among them gives the rest theirs, still lazy, so only the ones near the photo in
view download. Lazy loading alone isn't enough: the browser loads lazy photos beside the one in view in a scroller, so
every card on screen would download several photos at once.

## Quick add and quick view

With `show_add`, touch screens get a round add button over the photo. A product with one variant goes straight into
the cart; anything with options links to the product page. Pointer screens hide it.

With `quick_view`, pointer screens get an eye button there on hover, and touch screens' add button opens
[quick view](shopify-quick-view.md) for products with options instead of the product page. The photo arrows and the
eye button darken on hover.

The card has no category line, wishlist, rating or SKU.
