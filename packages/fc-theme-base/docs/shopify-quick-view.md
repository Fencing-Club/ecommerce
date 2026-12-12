# Quick view

Quick view opens a product in a dialog over the collection page, so shoppers can pick a size and add to cart without
leaving the grid. On pointer screens a card's eye button, shown on hover, opens it. On touch screens the card's add
button opens it for products with options.

## Parts

- `snippets/quick-view-dialog.liquid` is the dialog the collection grid renders once. It holds the close button, the
  loading skeleton and the error message.
- `sections/product-quick-view.liquid` is the product inside it. `assets/quick-view.js` fetches it through the section
  rendering API (`?section_id=product-quick-view`) when a card's button is pressed.
- The options, stock line and buy row are the [product page](shopify-product-page.md)'s, drawn the same way:
  `snippets/product-option-pickers.liquid` on `ui-variant-picker`, `snippets/product-stock-line.liquid` and
  `snippets/product-buy-row.liquid`. `assets/product-options.js` loads the chosen variant in both.

## What it shows

- On desktop and tablets, the square photo with arrows, and five square thumbnails across under it, each photo whole
  on its tile; more scroll
  sideways. A thumbnail shows its photo straight away. Past the last photo, Next slides the first in from the right as if it came next, and Previous does the
  same the other way. Quick clicks count from the photo a slide is headed to, so two clicks go on two photos. Phones get a sheet from the bottom with a small photo instead.
- The product page's head: Shop all for the brand, the name and the rating (when the product has `reviews.rating`),
  whose review count links to the reviews on the product page. Then the price, with the unit price under it when the
  variant has one, and a short summary. Both prices follow the variant picked.
- Every option starts on the first variant in stock, as on the [product page](shopify-product-page.md).
- The stock line above Add to cart and, for US shoppers, free shipping from the cart's minimum under it (see
  [cart](shopify-cart.md)). Phones hide the quantity.
- Size guide goes to the product's size chart page. A product with no ready chart shows no Size guide.
- View full details links to the product page.

## Loading and errors

The dialog opens straight away at its final size, with skeletons in quick view's own layout, so nothing jumps when the
product arrives. A request that fails shows a message (`snippets/ui-message.liquid`, as the cart uses) with Try again
and View full details. The dialog takes its name from the message, and focus returns to Try again if it fails again.

Adding to cart closes quick view and shows the Added to cart toast, or opens the cart when the theme settings say so ([toast](shopify-toast.md)). Focus returns to the card's button.
