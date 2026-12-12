# The Offers page

The app's home page in the admin, under **Apps > FC Bundle Discounts**, lists every Bundle and save offer. It's an
admin UI extension on the `admin.app.home.render` target, so Shopify hosts it and the app needs no server. Shopify
offers that target only to apps on custom distribution, which suits an app for one store.

## What it shows

- A summary: active and scheduled offers, which filter the table, how many times the offers were used, and how many
  of Shopify's 25 active automatic discounts the store uses. Each offer is one.
- The offers, newest first, with their status, packs, what they cover, dates and use. Search matches every word of an
  offer's title in any order, and the status menu narrows the list. An offer whose settings the app can't read shows
  **Needs setup**.
- **Check a product**: pick a product to see the offer its page shows, what each pack costs at its lowest price, and
  any other offer that also covers it.

## Banners

The page shows one banner at most, the first that applies:

1. The storefront copy couldn't be updated, with **Try again**.
2. The store has reached, or is near, the limit of 25 active automatic discounts.
3. Offers cover the same products. Product pages show the newer one, while checkout gives the customer the bigger
   discount, so the price can change at checkout.

## Actions

- **Create offer** and an offer's title open Shopify's own discount form in place, with the settings panel.
- An offer's menu activates, deactivates or deletes it. Deleting asks first.

The page rebuilds [the storefront copy](storefront-copy.md) each time it loads and after each action.
