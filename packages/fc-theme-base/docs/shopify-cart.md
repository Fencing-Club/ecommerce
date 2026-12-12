# Shopify Cart

The cart flyout (`sections/cart-drawer.liquid`) and the cart page (`sections/main-cart-items.liquid`) are built from
the same snippets and follow the Cart flyout and Cart page lanes in `FencingClubWebsite.pen`. The flyout is a 520px
drawer on tablet and desktop and fills the screen on phones. Its "Your cart" title links to the cart page. The order summary is the footer at every width: it
sticks to the bottom of the flyout and, on phones, of the cart page. All cart styles live in `cart-experience.css`; the
Dawn cart stylesheets are gone. The flyout is the first section of the Overlays group, which the layout renders last on
the page. It renders nothing on the cart page, which already shows the cart. The flyout loads its stylesheets without holding up the page's first paint, with the rule that
hides the closed flyout inline beside them, and brings the cart scripts. The cart page loads the same files itself, its
stylesheets normally. The theme's cart type setting chooses the flyout or the cart page; Dawn's cart
notification popup is gone too.

## Parts

- `cart-lines` and `cart-line-item`: product rows with price, `ui-quantity-stepper` at its default size and
  remove. The flyout and the cart page draw rows the same way: beside the photo, the row's summary (name, price,
  detail lines, the unit price when the line has one, and quantity) is as tall as the photo, with the stepper on its
  bottom edge. A row's contents, quantity rules and message line run under the summary, so opening them never moves
  the stepper. The message line shows stock limits and failed changes for that row only. Other line properties show
  as detail lines, except a gift card's recipient, which shows as who gets it and when
  ([Gift card recipient](shopify-gift-card-recipient.md)).
- `cart-item-contents`: a row's contents in a `ui-accordion` under its stepper: a kit's items (`item_components`) or a
  custom weapon's parts. The gift line's Change gift panel opens the same way, under its description.
- `ui-reward-progress`: free shipping and gift tier progress above the lines (see [Rewards](#rewards)).
  `cart-free-shipping` prints the minimum it uses; `cart-gift-tiers` prints the gift tiers.
- `cart-gifts`: a gift choice panel for each reached tier without a choice.
  `cart-gift-options` draws one tier's gift radios; `cart-gift-lines` draws chosen gifts as free lines after the
  products, with Change gift.
- `cart-summary`: discount code and order note buttons (`cart-extras`), summary rows (`cart-breakdown`), the total
  with the checkout note under it on the left and the savings on the right, checkout (`cart-checkout`) with the
  [express checkout](#express-checkout) buttons under it, and the view's Trust lines block, small: the signals set to
  Cart in Merchant Kit ([trust signals](shopify-trust-signals.md)) and any [trust lines](shopify-trust-line.md). The
  items subtotal shows only when it differs from the total, and the Shipping row only when shipping is free.
  The checkout note says shipping and taxes are calculated at checkout, or only taxes once shipping is free.
- `cart-message`: the empty cart and the load failed message, each a `ui-message` (an icon in a circle, a heading, a
  line of text and buttons), which quick view also uses when a product doesn't load. `cart-popular` shows the first three
  [popular collections](shopify-popular-collections.md) under the empty message. `cart-skeleton` draws the loading state.

## Editing

The flyout's section is Cart drawer, under Overlays in the theme editor (`sections/overlay-group.json`). The cart
page's Cart section (`templates/cart.json`) has the same two static blocks:

- **Trust lines** (`_cart-trust`): the lines under checkout, [Trust line](shopify-trust-line.md) blocks merchants add,
  remove and reorder, each with its own icon and text, or the free shipping line. They take the cart's small print
  size and hide while checkout is unavailable. The store ships Free 30-day returns and Secure checkout.
- **Popular collections** (`_popular-collections`): its heading over the first three
  [popular collections](shopify-popular-collections.md), under the empty message. Hiding the block hides them; the
  collections themselves are chosen in Theme settings > Popular collections. In the theme editor a blank list shows
  the heading over a note saying where to choose them.

Trust lines show only while the cart has items, and popular collections only while it's empty. The cart page also
takes app blocks, under the order summary. In the theme editor, selecting the drawer's section or one of its blocks
opens the drawer (see [theme editor](theme-editor.md)).

The Overlays group holds the layers that float over every page and start closed. The cookie banner joins it as its own
section when it ships (see [cookie banner](shopify-cookie-banner.md)).

## Behavior

- Each view marks the parts that change with `data-cart-region`. After a cart request the view renders its section
  again and swaps only those regions, so an open editor, an unsaved note, open kit contents and scroll position stay.
  The trust lines and popular collections are outside the regions, so they stay as the page rendered them.
- The Section Rendering API names a section group's section by its group section id (`sections--…__cart-drawer`), not
  its file name, and only that id renders the drawer's blocks. The drawer carries it in `data-section-id`, and
  `CartDrawer.sectionId` gives it to product forms, cart changes and refreshes. The cart page uses its template section
  id the same way.
- The cart page renders its section at the cart URL. The drawer renders at the store's root (`routes.root_url`)
  instead, because at `/cart` the page is the cart page and the drawer renders nothing there.
- Every cart request goes through one queue (`CartItems.mutate`). Checkout waits while a request or the quantity
  debounce is pending, and the total shows a placeholder until it is current.
- Checkout says why it is unavailable under the button and the express checkout row: an unsaved note (info tone) or
  unavailable items (error tone). When Shopify sends the shopper back from a checkout that did not open, the button says so and stays
  usable.
- Quantity changes use `/cart/change.js` with the line key. A refused quantity above the stock becomes a stock limit
  message; other failures say the change failed and put the quantity back.
- Rows never jump. Whenever a render adds or removes a row, product or gift line, the shared row motion
  (`RowMotion`, see shopify-interaction-states.md) opens or closes it: an added product, a gift reached or lost, a
  removal. `CartItems.lineRows` tells it how to find and match cart rows.
- After a removal the live region says what was removed, and focus moves to the row that took its place, the row
  above, or the cart. There is no undo.
- A quantity change waits 300ms for more clicks before it is sent. The row's price shows its placeholder from the
  first click (`data-pending`), not just once the request goes, and the stepper stays usable.
- Remove stays usable while a row saves; only the price shows a placeholder. It sends a quantity change still waiting
  on the debounce first.
- The order note saves only with Save note. The editor stays open until the note is saved or the shopper closes it,
  which puts back the saved note. An unsaved note blocks checkout. There is no saved indicator. A saved note shows
  as a card with an edit button.
- Discount codes keep the other applied codes. A code Shopify does not accept is named in the message and stays in
  the field. Applied codes show as removable chips on the Discount row, right under the code field in the footer;
  codes with no amount in the cart, such as shipping codes, show on the Shipping row, which reads Free. Automatic
  discounts show without a remove button.
- A failed refresh shows the load failed message, never an empty cart. Try again is the retry; the message does not
  repeat what is already visible.
- The flyout refreshes when it opens after a failure or after the shopper returns with the back button.
- Opening the flyout moves focus to Close, and Tab stays inside it. Escape, Close or the backdrop closes it and focus
  returns to the cart icon. The panel shows as soon as it opens, so focus can move in, and hides after the slide out.

## Express checkout

- Shopify draws the express checkout buttons, such as Shop Pay, Apple Pay and Google Pay, from
  `content_for_additional_checkout_buttons`: the ones the store's payment settings and the shopper's device support.
  They sit in a row under Check out in the flyout and on the cart page. A store that offers none shows no row
  (`additional_checkout_buttons`).
- The buttons draw in a closed shadow root, so the theme styles them only through Shopify's accelerated checkout
  custom properties on `shopify-accelerated-checkout-cart`: 44px buttons with Check out's corners. Shopify spaces the
  row, and stacks the buttons full width when it's too narrow, 8px apart.
- The row is inert, and dimmed, whenever Check out is disabled: while the cart waits for totals, while checkout opens,
  and while a note is unsaved or an item is unavailable. It stays usable after a checkout that didn't open.
- The row sits in the checkout region, so after every cart change the Section Rendering API renders it again, as
  Shopify's docs describe for cart drawers.
- The loading skeleton shows three placeholders in its place when the store offers express checkout.
- Stories and the component lab show plain stand-ins (`expressCheckoutGlobals` in `tests/helpers/shopify-liquid.mjs`).

## Rewards

- One component, `snippets/ui-reward-progress.liquid`, shows the rewards wherever they appear: a band under the
  flyout's header, a box above the cart page's lines and a box in the product page's buy box. It follows the Pen's
  Reward progress states.
- Free shipping and the gift tiers share one track, each marker at its share of the highest amount: a gift or a
  truck, filled once the total reaches it, with its amount under it.
- Hovering a marker names its reward in the theme's [tooltip](shopify-tooltip.md): a gift tier's one gift by name,
  two or three as a choice (Club Socks or Point Tape), and from four on how many there are (Choice of 4 gifts).
  `cart-gift-tier-name` words the tooltip and the message. Touch shows no tooltip. Names stay off the track, so they
  never crowd each other.
- Screen readers skip the track and read a hidden sentence instead, as in Point Protectors at $175, Journal at $275,
  Free US shipping at $375.
- The message names the next reward, so phones name it too: Add $86 to unlock a free Journal, free Point Protectors
  for a gift of more than one item, a free gift: Club Socks or Point Tape, a choice of 4 free gifts, or free US
  shipping, then Every reward unlocked. Gift names show as typed, mid-sentence too, so name gifts the way product
  titles read (Point Protectors, not Point protectors). A long name wraps with the icon on the first line. A whole
  dollar amount drops the cents.
- The fill moves to its new width after each cart change.
- Progress counts the cart total after discounts, as the Reward progress states in the Pen say. Amounts are in the
  store currency and aren't converted, so a cart in another currency shows no rewards.
- Gift cards earn no free gifts, since gifts are physical and ship with the order. The gift tiers, the gift markers
  and the fill count the cart without its gift card lines (`cart-gift-total`); a track with no gifts fills to the cart
  total. Gift cards still count toward free shipping, so its marker and the Shipping row count the whole cart. A cart
  of only gift cards ships nothing and shows no progress, and a gift card's buy box shows none. What a shopper buys
  with a gift card counts toward everything, since the card pays at checkout.

### Free shipping

- The Free US shipping minimum theme setting (Cart, Rewards) turns on the free shipping marker and the Shipping row
  that reads Free once the cart reaches it. Leaving it blank turns both off.
- Free shipping is US only, and the copy says so ("free US shipping"). Shoppers whose country isn't the US see no
  free shipping marker or row, only the gifts. No item is excluded.
- The announcement bar's free shipping announcement, the free shipping [trust line](shopify-trust-line.md) and quick
  view read the same minimum through `cart-free-shipping`, so they show only to shoppers the cart gives free shipping.
- Trust signals take their minimum from Merchant Kit's Rewards instead ([trust signals](shopify-trust-signals.md)).
- Reward amounts only appear where the theme reads them from the settings and gift entries: the progress and the gift
  panels. Fixed copy, such as the empty message, never names an amount.
- The theme only shows free shipping. Shopify gives it at checkout through an automatic discount the merchant
  creates in Shopify admin, under Discounts:
  - Type: Free shipping. Method: Automatic.
  - Minimum purchase requirement: a minimum purchase amount equal to the theme setting.
  - Countries: United States only.
  - Combinations: product discounts and order discounts, so a code like WELCOME10 keeps free shipping.
  - Nothing links the discount to the theme setting. Change both together.
- Gift cards in the cart count toward the minimum, as they do for Shopify's free shipping discount
  ([free shipping help](https://help.shopify.com/en/manual/discounts/discount-types/free-shipping)).

### Free gifts

- Gifts aren't products. Each gift is a Cart gift metaobject entry, so it never shows in the catalog, search or
  collections, and has no inventory.
- Each gift's minimum total is its tier, and gifts with the same minimum share a tier. A tier needs at least one
  available gift, so switching off every gift at an amount removes that tier. With no entries, gifts are off.
- A tier with one gift needs no choice: when the cart reaches it, the gift shows as a free line after the products
  and the theme saves it as a cart attribute named for the tier, such as `Free gift at $175`, with the gift's name as
  the value.
- A tier with two or more gifts shows a panel above the lines with that tier's gifts, unavailable ones included. A
  pick saves right away as the tier's cart attribute, and the gift then shows as a free line with Change gift.
- When the cart drops under a chosen tier, the theme clears that tier's attribute without a notice; the reward
  progress shows how far the cart is from it again. It also clears a choice that no longer matches an available gift,
  such as after a gift is renamed or switched off, so the shopper chooses again.
- The order shows the gift under Additional details, for example `Free gift at $175: Harut point protectors`.
  Whoever packs the order adds the gift.
- Nothing at checkout enforces a gift. A shopper can check out without choosing one, and the gift doesn't show in
  Shopify's checkout summary. The theme clears a choice only when a cart view renders, so check the order total
  before packing a gift.

#### Admin setup

The merchant sets this up in Shopify admin; the theme creates nothing on the store.

1. Settings, Custom data, Metaobject definitions: add a definition named Cart gift with the type `cart_gift` and
   these fields:

   | Key             | Type                    | Use                                                                 |
   | --------------- | ----------------------- | ------------------------------------------------------------------- |
   | `name`          | Single line text        | The gift's name, shown as typed. Make it required.                  |
   | `image`         | File, images only       | The photo in the choices and on the gift line.                      |
   | `description`   | Single line text        | A short line on what the gift is, such as what's in a set.          |
   | `value`         | Money                   | Shown struck through beside Free.                                   |
   | `minimum_total` | Decimal                 | The cart total, in the store currency, that earns it. Required.     |
   | `available`     | True or false           | False shows the gift as Unavailable. Blank counts as available.     |
   | `item_count`    | Integer                 | Items in the gift, such as 3 for a set. Blank counts as 1.          |

   Turn on Storefronts access, since the theme reads the entries in Liquid (`shop.metaobjects.cart_gift`).
2. Content, Metaobjects, Cart gift: add one entry per gift. Give gifts that should be a choice the same minimum
   total.

## Boundaries

- Shipping prices and taxes are confirmed at checkout. The cart never invents a shipping price.
- A custom weapon reaches the cart as one line with the hidden property `_build`. Each of its other properties is a
  part: the property name is the part (Blade, Grip) and the value is the choice. The line's price covers the parts.

## Component lab

`/lab/cart` in the component lab (`pnpm --filter @repo/fc-theme-base lab`) renders every cart state with the
production sections, with the blocks the Overlays group and the cart template give them, snippets and controllers in frames at tablet, phone and desktop widths. Each frame opens on its
own at `/lab/cart/frame?view=flyout|page&state=<id>`. States are listed in `tests/component-library/cart-states.mjs`;
`cart-states.js` applies the ones that only exist in the browser. Reads come from the fixture and every cart change
fails, so a click on a cart control in the lab shows that control's failure state.

## Verification

Run the theme Vitest suite, then `pnpm verify`. Check each state in the lab, then the live flows on the development
store: adding from a product page, quantity changes, removal, a real discount code, note saving, checkout,
express checkout on a store that offers it, and the back button from checkout. Gifts can only be checked live once the store has the Cart gift definition and
entries from the admin setup above.
