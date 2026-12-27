# Pickup and local delivery

The product page's **Pickup and delivery** block (`blocks/_buy-pickup.liquid`, which renders
`snippets/product-pickup.liquid`) sits in the list under the buy buttons, after the ships row.

## What shoppers see

- **Pickup row:** when a store that offers pickup has the chosen variant, the row reads Pick up in and the store's
  name, then Shopify's ready time, such as Usually ready in 1 hour, and a Store details button at the end.
- **Store details** opens the shared [drawer](shopify-drawers.md): the product's photo, name and size, then each
  pickup store with its status and Shopify's ready time on separate lines, and its address. Get directions opens the
  address in Google Maps in a new window. With one store it's the drawer's footer button; with several, each store
  has its own link.
- **Local delivery row:** with local delivery on, US shoppers see Local delivery within the radius, and the timing,
  when our own location has the chosen variant. It shows with or without pickup.
- **No pickup:** when the product is picked up somewhere but not in the chosen variant, one muted line replaces the
  rows, such as No pickup in size 52, or No pickup or local delivery in size 52 with local delivery on.
- Nothing shows for a sold out or pre-order variant, or when there's neither pickup nor local delivery to show.

Fencing Club doesn't offer pickup, so it's off for every location and shoppers see only the local delivery row.

## Setting it up

- **Pickup:** in Shopify admin, Settings > Shipping and delivery > Pickup in store. Turn pickup on for a location and
  set its ready time. The store's name and address come from Settings > Locations. The theme needs no settings.
- **Local delivery:** Settings > Shipping and delivery > Local delivery decides who can choose it at checkout.
  Shopify doesn't share local delivery with themes, so the block's **Show local delivery**, **Delivery radius in
  miles** and **Delivery time** repeat it. Keep them matched by hand.

## How it reads stock

Shopify lists the locations that stock a variant, whether or not they offer pickup. Our own location is the one in the
city named by the theme's Shipping setting **Our location's city**, Woodinville by default
(`snippets/product-local-stock.liquid`). Local delivery needs the variant there, and the stock line and ships row use it
to say the stock is in Woodinville and ships the same day (see [Product page](shopify-product-page.md)). Stock anywhere
else, such as the partner warehouse, reads as the partner warehouse's.

The pickup row keeps only the locations that offer pickup. A location that never stocked the chosen size isn't in that
size's list at all, so the product's first available variant says whether the product is picked up anywhere.

Stories: Components/Product pickup has each state, and the main product's Store details story opens the drawer.
