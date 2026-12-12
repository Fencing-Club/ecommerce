# Buy box modules

The product page shows one module at most. The product's `custom.buy_box_module` picks Complete the kit for uniform
pieces or Add to your order for weapons and masks, each listing the products in `custom.sold_with`. Without one, Bundle
and save shows when a bundle offer covers the product. They follow the Pen's Buy box modules board and its Variants
board. All three hide while the chosen variant is sold out.

## Blocks

Each module is a theme block in the Product section's buy box (`sections/main-product.liquid`, see
[product page](shopify-product-page.md#blocks)): `_buy-kit`, `_buy-add-ons` and `_buy-bundle`, which merchants add,
remove and reorder with the buy box's other blocks. Each module's block checks the rule above for itself: the kit and
add-ons blocks show only for their `custom.buy_box_module` value, and Bundle and save only without one, so one module
shows at most however many blocks the template has. Removing a block hides its module everywhere.

A module's fields sit outside the product form, which the Buy buttons block holds, and join it through their `form`
attribute, so a module works above or below the buttons.

`assets/product-modules.js` runs them, and `assets/product-form.js` sends what they add in the same cart add as the
product: the form's fields marked `data-extra`, each holding a variant's id. Rows on the same variant go as one line.
Picking another variant above reloads the buy box; Add to your order and Bundle and save keep their ticks, rows and
pack through it (`data-keep-state`, read by `assets/product-options.js`). Shopify's Buy it now buys only the product
and its quantity, so it hides while add-ons are ticked or Mix and match is on, and stays for a pack of one variant,
whose count the quantity carries.

## Dropdowns

Each module picks variants with the same small dropdowns (`snippets/product-option-selects.liquid`): one per option,
in the order the store lists them, each showing the option's name before its value. A value can't be picked when no
variant in stock has it, given the options before it and what the module's other rows already take. After a pick, a
later option moves to a value in stock if its current one has run out. `snippets/product-variants-json.liquid` gives
the script each variant's price, options and stock, where the store stops selling at zero.

## Complete the kit

`snippets/product-kit.liquid`: a card under the rewards with the matching pieces, none ticked. A ticked piece shows its
dropdowns, starting in the size picked here when it has it. Its outline button adds the ticked pieces alone, without
this product, and says how many; with nothing ticked it's off. On phones the card is tighter, as in the Pen's phone
board, so a piece's dropdowns fit on one line.

## Add to your order

`snippets/product-add-ons.liquid`, above Add to cart: a card per extra, to tick. An option the
extra shares with this product by name, such as blade size on a foil, follows this product's choice and gets no
dropdown, as long as the extra offers that value. An extra with nothing in stock for that choice is left out.

An extra with other options gets a row of dropdowns once ticked, one row per item. Add another adds a row copying the
last, each row gets a remove button once there are two, and unticking clears them. The card's price is what its rows
add up to. An extra with one variant has no rows and adds one. Add to cart keeps its plain label.

## Bundle and save

`snippets/product-bundle.liquid`: packs to pick, Buy 1 first, each with its price per item, its total and the saving on
the bigger ones. The quantity stays beside Add to cart, and any count can go to the cart: picking a pack sets the
quantity, and changing the quantity picks the biggest pack it reaches, as the discount does. That pack's row then shows
the count, so 2 reads Buy 2 at full price and 6 reads Buy 6 with the five-pack's saving. Prices follow Shopify's: the
saving comes off each item, a percentage rounded down to the cent, so a pack's total is its price per item times its
count. A pack bigger than the chosen variant's stock can't be picked. The offer's Most popular pack wears a filled
Most popular pill on its top edge, at the right; the words come from the theme's locale, not the offer.

A percentage pack takes that share off. A fixed-amount pack takes its amount off each item, in the store's currency, up
to the line's total. Liquid can't convert currency, so an offer of fixed amounts hides while the shopper pays in
another currency; the cart discount still applies.

An offer set not to combine with order discounts hides while the cart has an order discount, such as a code, that saves
at least as much at the chosen variant's price, since checkout then gives the shopper the order discount instead. A
percentage is weighed against the pack that saves most on each item, and a fixed amount off the order against the pack
that saves most in all. Liquid sees an order discount only once it takes something off the cart, so a code saved on an
empty cart doesn't hide the offer, and nor does a code limited to some products, which is a product discount.

Mix and match, for a product with options when its offer counts the product's variants together, gives the count a row
of dropdowns per item, each starting on the chosen variant, so one pack can hold several colors or lengths. A bigger
count adds rows copying the last, and a smaller one drops rows from the end. The rows then go to the cart in place of
the product's own line, and the pack's total comes from their own prices. With Mix and match on, a pack can draw on
every variant's stock.

### Bundle offers

Each offer is an automatic discount from the bundle discount app, set up under Discounts: its packs, each a quantity,
a percentage off or a fixed amount off each item, the pack to start on, the pack to mark Most popular, how it counts,
and the products it covers. Packs have no names. It counts each variant on its own, a product's variants together, or everything in the offer together; the
last two allow Mix and match. It covers the products and
collections it includes, less the products and collections it excludes, so one offer can take a whole collection
but one product, or one collection less another. The app's discount function applies it in the cart, taking the
biggest pack the cart quantity reaches off all of it, counted per variant, per product or across the offer.

Liquid can't read a discount's settings, so the app also copies every offer into the shop's `custom.bundle_offers`,
a JSON list the content pack defines. Each entry has its `packs` (`quantity`, and `percent` or `amount` in the store's currency),
`count` (`variant`, `product` or `offer`), `defaultQuantity` (the pack to start on, or null), `popularQuantity` (the
pack marked Most popular, or null), `combinesWithOrderDiscounts` (the offer's Combinations setting for order discounts),
`startsAt` and `endsAt`, and `include` and `exclude`, each with `collections` and `products` as numeric ids in text. The product
page takes the first entry that covers the product today and lists its packs smallest first. It reads the product's
collections from `product.collections`, which holds only collections on the Online Store, so an offer's collections
must be published there to show on the page; the cart discount works either way.
