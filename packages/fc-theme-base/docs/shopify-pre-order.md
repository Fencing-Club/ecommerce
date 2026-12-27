# Pre-order

A variant is on pre-order when Shopify tracks its stock, none is left, and it keeps selling. In the admin that's the
variant's **Track quantity** with **Continue selling when out of stock** on and an available quantity of 0 or less.
`snippets/product-preorder.liquid` holds that rule and the words for when it ships; everything below goes by it.

## Ship date

The variant's **Ships by** field (`custom.ships_by`, a date) says when it ships: Ships by Jan 15. With no date, or
one that has passed, it says Ships when it's back in stock instead. Update the date when the delivery moves.

## What shoppers see

The Pen draws this in the product page's Buy box states, as Pre-order size picked.

- The stock line reads Available to pre-order beside a grey dot.
- The buy row's and buy bar's button reads Pre-order instead of Add to cart.
- The ships row says when it ships and that we'll email when it's on its way, in place of the cutoff countdown and
  arrival dates.
- The line gets a Pre-order property with when it ships, so the cart, checkout and order show Pre-order: Ships by
  Jan 15. Kit pieces and add-ons added with it go on their own lines without it.
- Structured data marks the offer as PreOrder (see [Structured data](shopify-structured-data.md)).
