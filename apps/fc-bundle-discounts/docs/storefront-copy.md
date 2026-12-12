# The storefront copy

Product pages can't read discounts, so the app keeps a copy of every offer in the shop metafield
`custom.bundle_offers`. The Fencing Club theme reads it to show Bundle and save; see its
[buy box modules](../../../packages/fc-theme-base/docs/shopify-buy-box-modules.md). The theme's content pack defines the
metafield as JSON with storefront access.

```json
[
  {
    "id": "gid://shopify/DiscountAutomaticNode/1",
    "title": "Small parts",
    "startsAt": "2026-12-12T08:00:00Z",
    "endsAt": null,
    "packs": [
      { "quantity": 3, "percent": 10 },
      { "quantity": 5, "percent": 15 },
      { "quantity": 10, "percent": 20 }
    ],
    "count": "product",
    "defaultQuantity": 5,
    "popularQuantity": 5,
    "combinesWithOrderDiscounts": false,
    "include": { "collections": ["123"], "products": ["456"] },
    "exclude": { "collections": [], "products": ["789"] }
  }
]
```

- The list holds active and scheduled offers, newest first. The theme checks each offer's dates itself and shows the
  first one that covers the product.
- `id` is the discount's ID. Collection and product IDs are numeric strings, as Liquid has them.
- `count` is `variant`, `product` or `offer`; see [how items count](offers.md#how-items-count-toward-a-pack). 
  `defaultQuantity` is the preselected pack's quantity and `popularQuantity` the Most popular pack's, each `null` for
  none.
- `combinesWithOrderDiscounts` is the offer's Combinations setting for order discounts. When it's `false`, checkout
  gives the shopper whichever is bigger, so the theme hides the offer while a bigger order discount, such as a code,
  is in the cart.
- Each pack has `percent`, a whole number off each item's price, or `amount`, an amount off each item in the store's
  currency, such as `{ "quantity": 5, "amount": 2.5 }`. All of an offer's packs have the same one.
- An offer with an invalid config is left out, since checkout takes nothing off for it.

## When it updates

The app rebuilds the whole list from the discounts themselves, and writes it when it changed:

- when anyone opens [the Offers page](app-home.md), and after each action there;
- when anyone opens a Bundle and save discount;
- after a save in the settings panel, once Shopify has the saved offer. The panel checks for up to half a minute.

A change made elsewhere, such as deleting, deactivating or rescheduling an offer from the Discounts list, reaches
product pages the next time anyone opens the Offers page or a Bundle and save discount. So open the Offers page after
such a change. If Shopify refuses the write, the page or panel shows a warning.

## Collections on the Online Store

The theme checks an offer's collections against `product.collections`, which lists only collections published to the
Online Store. Checkout counts every collection. So an offer on an unpublished collection still takes its discount off
at checkout, but product pages don't show it. Publish an offer's collections to the Online Store.

## Products with their own module

A product with `custom.buy_box_module` set shows that module in place of Bundle and save, but checkout still takes
the offer off.
