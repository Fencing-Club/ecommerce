# Buy box modules

The product page shows one module with its buttons at most. The product's `custom.buy_box_module` picks Complete the
kit for uniform pieces or Add to your order for weapons and masks, each listing the products in `custom.sold_with`.
Without one, Bundle and save shows when a bundle offer covers the product. They follow the Pen's Buy box modules board
and its Variants board. All three hide while the chosen variant is sold out.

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

`snippets/product-kit.liquid`: a card under the rewards with this product, then the matching
pieces, ticked, each in the size picked here when it has it. Its outline button adds this product and the ticked
pieces, and says how many. On phones the card is tighter, as in the Pen's phone board, so a piece's dropdowns fit on
one line.

## Add to your order

`snippets/product-add-ons.liquid`, above Add to cart: a card per extra, to tick. An option the
extra shares with this product by name, such as blade size on a foil, follows this product's choice and gets no
dropdown, as long as the extra offers that value. An extra with nothing in stock for that choice is left out.

An extra with other options gets a row of dropdowns once ticked, one row per item. Add another adds a row copying the
last, each row gets a remove button once there are two, and unticking clears them. The card's price is what its rows
add up to. An extra with one variant has no rows and adds one. Add to cart keeps its plain label.

## Bundle and save

`snippets/product-bundle.liquid`, in place of the quantity: packs to pick, Buy 1 first, each with its price per item,
its total and the saving on the bigger ones. The pack sets the quantity of the chosen variant. Each pack's total takes
its saving off each cart line's total, to the cent, as Shopify does; the price per item is that total shared out. A
pack bigger than the chosen variant's stock can't be picked.

Mix and match, for a product with options when its offer counts the product's variants together, gives the chosen pack a row of dropdowns per item, each starting on the
chosen variant, so one pack can hold several colors or lengths. A bigger pack adds rows copying the last, and a smaller
one drops rows from the end. The rows then go to the cart in place of the product's own line, and the pack's total
comes from their own prices. With Mix and match on, a pack can draw on every variant's stock.

### Bundle offers

Each offer is an automatic discount from the bundle discount app, set up under Discounts: its packs, each a quantity,
a percentage off and an optional label such as Most popular, the pack to start on, how it counts, and the products it
covers. It counts each variant on its own, a product's variants together, or everything in the offer together; the
last two allow Mix and match. It covers the products and
collections it includes, less the products and collections it excludes, so one offer can take a whole collection
but one product, or one collection less another. The app's discount function applies it in the cart, taking the
biggest pack the cart quantity reaches off all of it, counted per variant, per product or across the offer.

Liquid can't read a discount's settings, so the app also copies every offer into the shop's `custom.bundle_offers`,
a JSON list the content pack defines. Each entry has its `packs` (`quantity`, `percent`, `label`, empty when unset),
`count` (`variant`, `product` or `offer`), `defaultQuantity` (the pack to start on, or null), `startsAt` and `endsAt`, and `include` and `exclude`, each with `collections` and `products` as numeric ids in text. The product
page takes the first entry that covers the product today and lists its packs smallest first. It reads the product's
collections from `product.collections`, which holds only collections on the Online Store, so an offer's collections
must be published there to show on the page; the cart discount works either way.
