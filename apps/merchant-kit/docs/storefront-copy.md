# The storefront copy

The app declares a public, app-owned JSON shop metafield `$app.storefront-bundles` in `shopify.app.toml`.
The [app block](bundle-storefront.md) reads the reserved namespace. The optional
[Fencing Club module](../../../packages/fc-theme-base/docs/shopify-buy-box-modules.md) uses the full namespace
for this app ID. No theme data pack or merchant-owned definition is required. Keep customer and internal data out of this list.

```json
[
  {
    "id": "gid://shopify/DiscountAutomaticNode/1",
    "title": "Small parts",
    "startsAt": "2026-12-12T08:00:00Z",
    "endsAt": null,
    "packs": [
      { "quantity": 3, "percent": 10 },
      { "quantity": 5, "percent": 15, "label": "Most popular" },
      { "quantity": 10, "percent": 20 }
    ],
    "count": "product",
    "defaultQuantity": 5,
    "popularQuantity": null,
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
  `defaultQuantity` sets the starting quantity for supporting themes. The optional `singleLabel` and `packs[].label`
  provide plain text. Older offers use `popularQuantity` for a translated Most popular label until a merchant saves them.
- `combinesWithOrderDiscounts` is the offer's Combinations setting for order discounts. When it's `false`, checkout
  gives the shopper whichever is bigger, so the theme hides the offer while a bigger order discount, such as a code,
  is in the cart.
- Each pack has `percent`, a whole number off each item's price, or `amount`, an amount off each item in the store's
  currency, such as `{ "quantity": 5, "amount": 2.5 }`. All of an offer's packs have the same one.
- An offer with an invalid config is left out, since checkout takes nothing off for it.

## When it updates

The writer reads the current digest, rebuilds from automatic discounts and writes only a changed list with a
matching digest. An empty shop needs no initial value. A conflict requires a fresh sync. Updates run

- when anyone opens [the Offers page](app-home.md), and after each action there;
- when anyone opens a Bundle and save discount;
- after a save in the settings panel, once Shopify has the saved offer. The panel checks for up to half a minute;
- after collection updates and deletions or discount changes, such as an offer deleted, paused or rescheduled from the Discounts list, through
  [the sync Worker](sync-worker.md), and once a day.

If Shopify refuses the write, the page or panel shows a warning.

## Collections on the Online Store

The theme checks an offer's collections against `product.collections`, which lists only collections published to the
Online Store. Checkout counts every collection. So the copy omits unpublished inclusions and withholds
an entire offer with an unpublished exclusion. The optional `exclusionHandles` map lets Liquid confirm each excluded
collection still resolves to the same published ID. A failed publication query leaves the last successful copy intact.
Publish both included and excluded collections, then reload Offers. This does not change checkout eligibility.

## Products with their own module

In the Fencing Club theme, a product with `custom.buy_box_module` set shows that module in place of Bundle and save, but checkout still takes
the offer off.
