# Product page

The product page's top is `sections/main-product.liquid`: the photos beside the buy box from tablets up, stacked with a
photo carousel on phones. `templates/product.json` puts **Page breadcrumbs** above it and the disclosures, related
products (**You might also like**), **From the Journal** and **Recently viewed** below, with **Product details** between them. From the
Journal is the Journal highlights section set to show the first three articles the product links in `custom.articles`,
and is left out without them. Recently viewed leaves out the product being viewed.
[Product specs](shopify-product-specs.md) lists where each part's data lives.

## Parts

- The head: Shop all for the brand, the name, the subtitle from `custom.subtitle`, and the rating, whose review count
  links to Reviews. Under the price, Shopify's `payment_terms` draws the Shop Pay Installments line, with the
  installment price and the Shop Pay logo, only on stores that offer Shop Pay Installments. Elsewhere it draws
  nothing.
- `snippets/product-gallery.liquid`: the first photo large over a grid of two on desktop, showing five, with
  View all photos when there are more. Phones get a carousel that peeks at the next photo, with dots. The protection
  badge sits over the gallery and the zoom icon on whichever photo is first. Videos show a play icon.
- `snippets/product-photo-viewer.liquid`: the product's photos and videos in the shared photo viewer
  (`snippets/photo-viewer.liquid`), full size on a dark dialog with the count, arrows and thumbnails. Arrow keys,
  swipes, arrows and thumbnails move between photos. Close or Escape returns focus to the photo that opened it.
  Reviews opens the same viewer for review photos.
- `snippets/product-option-pickers.liquid`: the same pickers quick view uses. Size starts unpicked
  (`snippets/product-size-unpicked.liquid`), so Add to cart asks for a size first. Size guide opens the size chart
  drawer (`snippets/size-chart-flyout.liquid`) and is a link to the chart page without JavaScript.
- `snippets/product-stock-line.liquid`, detailed: a dot and the stock, with how many are left at five or fewer, above
  Add to cart.
- `snippets/product-ships-line.liquid`: the ships row, first among the trust notes under the buttons. Woodinville stock
  counts down to the day's cutoff and ships that business day. Partner warehouse stock ships a set number of business
  days later. US shoppers see the arrival range first, then the countdown or the day Woodinville stock ships; partner
  stock's arrival range stands alone. The section's Shipping settings hold the cutoff hour and the day ranges.
- `snippets/product-sticky-bar.liquid`: the buy bar, shown once the page's Add to cart scrolls away. Desktop has it
  across the top with the photo, name, choice, price and Add to cart, taking turns with the header there: scrolling
  back up brings the header back and the bar slides away until the header hides again. Phones have it along the
  bottom with the price, choice and Add to cart. Before a size is picked its button reads Choose a size and goes back to the sizes.
  Sections further down join its links by carrying `data-product-section` with their name and an `id`.
- The buy row: quantity, Add to cart and, once a size is picked and in stock, Shopify's express checkout button.
  Shopify draws Buy with Shop Pay. Where Shop Pay is off, its plain Buy it now takes the primary button's look
  (UI/Express checkout in `assets/component-ui.css`). App blocks sit under it, then the trust notes, one line each:
  the ships row, then the section's **Trust note** blocks (Free returns by default).
- Back in stock: while the chosen variant is sold out, `snippets/product-restock.liquid` shows the Pen's Notify me
  form under the buy row. `assets/product-restock.js` sends the email to the store's STOQ app through STOQ's signup
  endpoint, named by the shop's domain, so signups and restock emails stay in STOQ. The section's **Show the
  back-in-stock form** setting turns it on. Keep STOQ's own app embed off on this theme, or its button shows as well.
- One module with the buttons, chosen by the product's fields. Complete the kit (`snippets/product-kit.liquid`, from
  `custom.kit`) is a card under the rewards: this product, then the matching pieces, ticked, in the size picked here
  when they have it, with an outline button that adds this product and the ticked pieces, showing how many and the total. Without a kit, Add to
  your order (`snippets/product-add-ons.liquid`, from `custom.add_ons`) sits above Add to cart: extras to tick, each
  adding its first available variant, and Add to cart shows the total once one is ticked. Both hide while the chosen
  variant is sold out. `assets/product-modules.js` keeps the totals current, and `assets/product-form.js` sends the
  ticked extras in the same add as this product. Bundle and save, for small parts, is designed, not built.
- Rewards progress: under the trust notes, on a green box, the cart's rewards bar (`snippets/cart-reward-progress.liquid`) counts the
  cart as it would be with this variant added, unless it's in the cart already. It's left out without rewards. Here
  it uses the Pen's wording, set by its `named` option: the message names the next reward, as in Add $86 more for free
  point protectors, and under the track each stop's amount sits over its reward's name. Each name's box is as wide as
  its stretch of the track, so a long name wraps instead of running into the next. Gift names come from the store's
  Cart gift entries.

## Product details

`sections/product-details.liquid` holds the parts under the buy box, each a private block that renders only when the
product has its data: Overview (the description, the second photo and feature cards), Specs, Care, Reviews (once the
product has a review, see [Reviews](shopify-reviews.md)) and Questions. With none of them, the section renders nothing.

- On phones each part is a row that opens in place, with Overview open. From 750px they all show open, each with its
  label as the eyebrow over its heading, under a row of links to each part. Overview's eyebrow and heading sit over the
  description, beside the photo. `snippets/product-details-part.liquid` draws each one.
- A part carries its label and anchor in `data-product-section` and `id`, so the section's links and the buy bar's
  find it.
- Questions shows the first five, with the first open, and Show more questions reveals the rest. The rest are on the
  page from the start, hidden until found, so search engines and find in page reach them.
- Care symbols are `snippets/ui-care-symbol.liquid`, matching the Pen's Icon/Care set.

## Scripts

- `assets/product-options.js` loads the section again for each variant through the section rendering API, so price,
  stock and buttons come from Liquid. On the product page it also puts `?variant=` in the address.
- `assets/product-page.js` defines `<product-page>`. It opens the viewer, through `<photo-viewer>`
  (`assets/photo-viewer.js`), and Size guide's drawer, brings a picked
  variant's photo to the front, shows the buy bar and works out the ships line. Shopify's express checkout button is
  drawn again after each variant loads.
- `assets/product-details.js` defines `<product-details>`. From 750px it keeps every part open and takes the parts'
  headings out of the tab order. It runs Show more questions.
- `assets/photo-gallery.js` scrolls the gallery and the viewer. `assets/photo-viewer.js` opens and closes the viewer,
  moves between photos with the arrow keys and pauses videos.

## Stories

`stories/sections/product/main-product.stories.js` covers picking a size, low stock, partner stock, sold out, the
photo viewer, Size guide and the buy bar. `product-details.stories.js` covers every part, a product with only a
description, one with nothing to show, Show more questions and the Reviews states.
