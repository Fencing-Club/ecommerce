# Product page

The product page's top is `sections/main-product.liquid`: the photos beside the buy box from tablets up, stacked with a
photo carousel on phones. `templates/product.json` puts **Page breadcrumbs** above it and **Product details** and
related products (**You might also like**) below, all on the page's white. You might also like shows
Shopify's related products, or with Recommendation type set to Complementary, the ones paired with the product in the
Search & Discovery app. The cards in You might also like share rows, so a name that wraps to two lines moves every price in the row down with it. Where the row swipes
sideways on a touch screen, a swipe on a card's photo moves the row, so each card keeps its first photo and has no
progress bar. In the theme editor, before the products load and when Shopify has none, a placeholder under the
heading says what shows there. Recently viewed isn't on
the product page, which keeps the page to this product and one row of alternatives; collection pages show it, and
the product page still adds the product to it.
[Product specs](shopify-product-specs.md) lists where each part's data lives.

## Blocks

The Product section is built on [theme blocks](theme-blocks.md), private to it and named `_buy-*`. The photos are the
static `_buy-gallery` block, so they stay beside the buy box. The buy box is the section's blocks, which merchants add,
remove and reorder: Heading (`_buy-head`, holding Brand, Title, Subtitle and Rating, spaced closer than the rest),
Price, Variant picker, Add to your order, Bundle and save, Buy buttons, Rewards progress and Complete the kit. Between
them merchants can add app blocks and the shared Text, Link, Button, Notice, Trust line, Feature and Group blocks, such
as a note or a link under Add to cart.

Buy buttons holds the static `_buy-list`: the Stock line, Shipping estimate, Pickup and Trust signals blocks under the
buttons, one line each, where Trust line blocks can join them. A ul can't hold the wrappers Shopify puts around blocks, so the list role
goes on the list and the listitem role on each wrapper.

A section can't pass its variables to its blocks or read their types, so each block works out what it shows from the
product and `section.id`: the chosen variant, the product form's id (`ProductForm-` and the section's id), and the
size the stock line, back-in-stock form and Complete the kit name (`snippets/product-chosen-size.liquid`). A block
with nothing to show, such as a module the product doesn't use or an empty subtitle, renders nothing, and
`assets/section-main-product.css` hides its empty wrapper so the buy box keeps its spacing.

## Parts

- The heading: Shop all for the brand, the name, the subtitle from `custom.subtitle`, and the rating, whose review
  count links to Reviews. A variant with a unit price, such as wire sold by the foot, shows it under the price, small
  and muted ($1.00/ft). Shopify gives one only when the variant has Show unit price on in the admin, with its
  measurement. Under that, Shopify's `payment_terms` draws the Shop Pay Installments line, with the installment price
  and the Shop Pay logo, only on stores that offer Shop Pay Installments. Elsewhere it draws nothing. Under it,
  Shipping calculated at checkout links Shipping to the store's Shipping policy page, or to Shopify's shipping policy
  when there's no such page.
- `snippets/product-gallery.liquid`: the first photo large over a grid of two on desktop, showing five, with
  View all photos when there are more. Phones get a carousel that peeks at the next photo, with dots. The badges sit
  over the gallery and the zoom icon on whichever photo is first. As on product cards, the protection badge is top
  left and, while the chosen variant is on sale and in stock, its percent off is top right. Videos show a play icon,
  and 3D models a turn icon of the same size.
  A variant link (`?variant=`) whose variant has its own photo opens with that photo first, loading as the first
  photo does; each photo keeps its place in the viewer. Every photo shows whole on the muted tile, multiplied so white backdrops take its color, so a tall blade or a wide
  shot isn't cut off. The buy bar's photo, Complete the kit's pieces, quick view and recently viewed do the same.
  A product without photos gets one muted square with an image icon in the gallery's place
  (`snippets/ui-product-placeholder.liquid`). Product cards, quick view, cart lines, the buy bar and Complete the kit
  show the same tile at their own size.
- `snippets/product-photo-viewer.liquid`: the product's photos and videos in the shared photo viewer
  (`snippets/photo-viewer.liquid`), full size on a dark dialog with the count, arrows and thumbnails. Arrow keys,
  swipes and arrows move between photos, and a thumbnail shows its photo straight away. Close or Escape returns focus to the photo that opened it.
  Reviews opens the same viewer for review photos.
- 3D models: Shopify's `model_viewer_tag` puts each model in the viewer on the muted tile, named by its alt text. It
  turns as it's dragged and zooms with the scroll wheel or a pinch, and a hint says so until the first drag, with
  pinch on phones. Left and right still move between photos when the model has focus. Shopify loads its model viewer
  by itself; the theme leaves out Shopify's model viewer UI, whose zoom and full screen buttons aren't in the design.
  On phones that can show the model in AR, View in your space sits under the dots and opens the phone's AR viewer on
  the model shown, or the first one. Shopify XR decides where AR works: the button starts hidden and Shopify XR shows
  it. Desktop never shows it.
- `snippets/product-option-pickers.liquid`: the same pickers quick view uses, in the order the product lists its
  options in Shopify, as Dawn does. List Hand before Size in Shopify admin, as the Pen shows them. As in Dawn, every
  option starts on the first variant in stock, so Add to cart always has a variant. Size guide opens the size chart
  drawer (`snippets/size-chart-flyout.liquid`) and is a link to the chart page without JavaScript.
  On phones Right and Left share the row in halves. Color swatches name their color in a
  [tooltip](shopify-tooltip.md). An option with only one value has no picker;
  Specifications shows it instead.
- `snippets/product-stock-line.liquid`: a dot and the stock, with how many are left at five or fewer, first in the
  list under the buttons, with the ships row and the trust lines (the trust signals set to Product pages by default),
  so one group says whether it's in stock, when it arrives and how returns work. Stock is in Woodinville when the
  variant is available at our own location, the one in the city the Shipping setting **Our location's city** names
  (`snippets/product-local-stock.liquid`). Stock at any other location, such as the partner warehouse, reads as the
  partner warehouse.
- `snippets/product-ships-line.liquid`: the ships row, under the stock line. Woodinville stock
  counts down to the day's cutoff and ships that business day. Partner warehouse stock ships a set number of business
  days later. US shoppers see the arrival range first, then the countdown or the day Woodinville stock ships; partner
  stock's arrival range stands alone. The theme's Shipping settings hold the cutoff hour and the day ranges.
- [Pickup and local delivery](shopify-pickup.md): after the ships row, where the chosen variant can be picked up, with
  Store details, and local delivery's radius and timing, which the block sets.
- A variant on [pre-order](shopify-pre-order.md) changes the stock line, the ships row and the buttons' label, and
  puts when it ships on the cart line.
- `snippets/product-sticky-bar.liquid`: the buy bar, shown once the page's Add to cart scrolls away. The section's
  **Show buy bar on scroll** setting, on by default, leaves it out. Desktop has it
  across the top with the photo, name, choice, price and Add to cart, taking turns with the header there: scrolling
  back up brings the header back and the bar slides away until the header hides again. Phones have it along the
  bottom with the price, choice and Add to cart, and it steps aside while the shopper types in a field, so it doesn't
  ride on the keyboard. On sale, the regular price sits struck through above the price, as on cart lines and in
  Complete the kit.
  Sections further down join its links by carrying `data-product-section` with their name and an `id`.
- The buy row, `snippets/product-buy-row.liquid`, which quick view shares: quantity and Add to cart. Adding keeps the
  cart closed and shows the Added to cart toast, or opens the cart when the theme settings say so
  ([toast](shopify-toast.md)). While the chosen
  variant is in stock, Shopify's express checkout button follows. It buys only this product, so it hides while the
  buy box holds extras it would leave out: ticked add-ons, or Bundle and save's Mix and match rows.
  Shopify draws Buy with Shop Pay. Where Shop Pay is off, its plain Buy it now takes the primary button's look
  (UI/Express checkout in `assets/component-ui.css`). The stock line, the ships row and the trust lines follow:
  the signals set to Product pages in Merchant Kit ([trust signals](shopify-trust-signals.md)) and any Trust line blocks.
- Quantity rules, for a B2B buyer whose catalog sets them: the quantity starts at the minimum and steps by the
  increment, and `snippets/product-quantity-rules.liquid` puts one line under the buy row with the rules that apply,
  such as Minimum of 10, increments of 5, maximum of 100, then Volume pricing with a row per price break. Other
  shoppers see neither.
- Gift cards: a Send as a gift checkbox above the buy row opens the recipient fields Shopify emails the card with,
  and the cart line names the recipient. See [Gift card recipient](shopify-gift-card-recipient.md). Their own
  template shows a card preview in place of photos; see [Gift card page](shopify-gift-card-page.md).
- Back in stock: while the chosen variant is sold out, `snippets/product-restock.liquid` shows the Pen's back-in-stock
  form under the buy row: a heading naming the size, one line on what we send, then the email field and Notify me.
  `assets/product-restock.js` signs the email up with Merchant Kit through its app proxy, `/apps/merchant-kit/restock`
  on the store's own domain. It includes the selected storefront country so Merchant Kit can check stock at the
  assigned location before sending an alert. The section's **Show the
  back-in-stock form** setting turns it on. The section declares the setting and buy block with
  `data-mk-restock-native-section`. The rendered form marks its own product with `data-mk-restock-native`
  to suppress duplicate app blocks for that product. Set **App proxy path** if the shop changes it.
  See [signup checks](../../../apps/merchant-kit/docs/restock-storefront.md) for the no-send test.
- One module with the buttons at most, chosen by the product's `custom.buy_box_module`: Complete the kit for uniform
  pieces, Add to your order for weapons and masks, or else Bundle and save for small parts. See
  [Buy box modules](shopify-buy-box-modules.md).
- Rewards progress: under the trust lines, the cart's rewards bar (`snippets/ui-reward-progress.liquid`, described
  in [Cart rewards](shopify-cart.md#rewards)) counts the cart as it would be with this variant added, unless it's in
  the cart already. Gift cards in the cart count toward free shipping but not the gifts, and nor do products the
  Rewards copy leaves out of the gift tiers, this one included, which show the bar's note. A gift card's own buy box
  leaves it out, as it does when the store has no rewards.

## Product details

`sections/product-details.liquid` holds the parts under the buy box, each a private block that renders only when the
product has its data: Overview, Specifications, Care, Reviews (once the product has a review, see [Reviews](shopify-reviews.md)),
Questions, Related guides and Disclosures. With none of them, the section renders nothing. `snippets/product-details-part.liquid`
draws each one: its name as its heading, then its content. Each part's **Heading** setting holds its name, which
starts as the theme's (Overview, Specifications and so on); Reviews adds its count to it in the links. The heading matches the part's link and its phone
row, so Overview doesn't repeat the product title, and no part has an eyebrow. In the theme editor, a part the
product has no data for shows instead, through `snippets/product-details-placeholder.liquid`: its heading over a note
saying what the product is missing and where to add it, left out of the links. Shoppers never see these.

- From 750px the parts stack, one under another with space between, under a row of links to each part but Related
  guides. On phones Overview shows, and the others are rows under it, each with its name and a chevron (Reviews adds
  its stars, rating and count). A row opens the part's content in a bottom sheet under the part's heading. Links to a
  part, such as the rating's review count, open its sheet on phones.
- Overview is the description, then the features. Features show their photos only when every feature has one;
  otherwise they're all text.
- Specifications is a table with every other row shaded, in the order [product specs](shopify-product-specs.md)
  gives, and What the ratings mean beside Protection. It opens the protection ratings popover the collection page
  uses (`snippets/protection-levels-help.liquid`).
- Questions ends with an Ask box: its title and text are block settings, and Ask a question goes to the contact page.
- **Custom part** (`_product-custom`) is one of the merchant's own, such as Returns: a heading and rich text, either of
  which can connect to a product metafield through the theme editor's dynamic sources, so each product can have its
  own. It draws as the other parts do, with its own link and phone row, and its anchor is `product-custom-` and the
  block's id. Without text it's left out, or shows the placeholder in the theme editor.
- Related guides is a row for each Journal article the product links in `custom.articles`: photo, title, excerpt and
  date.
- Disclosures (`_product-disclosures`) shows the product's required safety and regulatory warnings: Shopify's product
  disclosures (`shopify.disclosure`) set to show on the product page, through `snippets/product-disclosures.liquid`, in
  one [accordion](shopify-accordion.md). Closed, its summary names each disclosure beside its symbol, if it has one.
  Open, the summary keeps the first name over that one's text, and each other one follows under its own symbol and
  name. **Open by default** starts it open. It's left out of the links.
- A part carries its label and anchor in `data-product-section` and `id`, so the section's links and the buy bar's
  find it. Related guides and Disclosures carry no label, so they have no link. The links scroll smoothly, unless the shopper asks for less motion, and on
  desktop bring the part's top to the buy bar's bottom edge. A buy bar link to a part further up keeps the header from
  sliding back over the bar.
- Questions shows every question, with the first open.
- Care symbols are `snippets/ui-care-symbol.liquid`, matching the Pen's Icon/Care set.

## Scripts

- `assets/product-options.js` loads the section again for each variant through the section rendering API, so price,
  stock and buttons come from Liquid. On the product page it also puts `?variant=` in the address. Resting the pointer
  on an option, focusing it or touching it starts that variant's fetch before the pick, and each variant is fetched
  once per page. A cart change clears the kept sections, since stock and buttons depend on the cart, and an answer
  for an option the shopper has since moved on from is dropped.
- `assets/product-page.js` defines `<product-page>`. It opens the viewer, through `<photo-viewer>`
  (`assets/photo-viewer.js`), and Size guide's drawer, brings a picked
  variant's photo to the front, shows the buy bar and works out the ships line. Shopify's express checkout button is
  drawn again after each variant loads.
- `assets/product-details.js` defines `<product-details>`. On phones a part's row moves the part's content into the
  section's one sheet (a modal `<dialog>`) and moves it back on close, so what was picked inside, such as a Reviews
  filter, stays. Widening past 750px closes the sheet. In the theme editor, selecting a part on a phone-width preview
  opens it the same way ([Theme editor](theme-editor.md)).
- `assets/recently-viewed.js` defines `<recently-viewed-product>`, which the main product section renders to put the
  product at the front of this browser's Recently viewed list.
- `assets/product-model.js` loads only for a product with a 3D model. It defines `<product-model>`, which holds a
  model in the viewer, and `<product-ar>`, which holds View in your space and sets up Shopify XR through
  `Shopify.loadFeatures`.
- `assets/photo-gallery.js` scrolls the gallery, the viewer and quick view's photos; its arrows go round, sliding the
  first photo in after the last as if it came next. `assets/photo-viewer.js` opens and closes the viewer, moves between photos with the
  arrow keys and pauses videos. The viewer's photos and thumbnails wait in templates until it first opens, so the
  page doesn't build a second gallery at load.

## Stories

`stories/sections/product/main-product.stories.js` covers picking a size, low stock, partner stock, sold out, the
modules, blocks in another order, a merchant's link and trust line, the photo viewer, a 3D model with and without AR
on a phone, Size guide, the buy bar and a page without it. `product-details.stories.js` covers every part, What the ratings mean,
features without photos, the phone rows and sheet, a product with only a description, one with nothing to show, Show
more questions, the Reviews states, the theme editor's placeholders, Disclosures, a custom part and renamed parts. `stories/pages/product-page.stories.js` stacks the whole page.
