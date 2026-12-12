# The Offers page

The app's home page in the admin, under **Apps > Merchant Kit**, lists every Bundle and save offer. It's an
admin UI extension on the `admin.app.home.render` target, so Shopify hosts it and the app needs no server. The same
extension serves the app's other pages, which the admin's sidebar lists under Merchant Kit: the
[Vacation page](vacation.md) at `/vacation`.

## What it shows

- A summary: active and scheduled offers, which filter the table, how many times the offers were used, and how many
  of Shopify's 25 active automatic discounts the store uses. Each offer is one.
- The offers, newest first, with their status, packs, what they cover, dates and use. Under the packs, a line says how
  items count toward them; under what an offer covers, how many products that is, for active and scheduled offers, or
  **Covers no products** when exclusions leave none.
  Search matches every word of an offer's title in any order, and the status menu narrows the list. An offer whose
  settings the app can't read shows **Needs setup**.
- **Check a product**: pick a product to see the offer its page shows, what each pack costs at its lowest price, and
  any other offer that also covers it.
- Packs read as "10% off 3+", or "$2.00 off each at 5+" for a fixed amount, in the store's currency.

## Banners

The page shows the first of these that applies:

1. The storefront copy couldn't be updated, with **Try again**.
2. The store has reached, or is near, the limit of 25 active automatic discounts.

Below it, these can show too:

- **Products in more than one offer**, with **Choose offers**. The dialog asks, for each set of offers that share
  products, which offer keeps them, with each offer's status, dates and packs. It starts with the active offer product
  pages show, and lists what each change does before saving, such as "Bulk Volume Discount will exclude the Branded
  Products collection." After a save, **Undo** in the toast puts the offers back. See
  [offers that overlap](offers.md#offers-that-overlap).
- **Offers that don't combine with shipping discounts**, while the store has an active shipping discount. Checkout
  can't give such an offer and, say, free shipping on one order. The banner links each offer, whose Combinations
  setting allows it.

## Actions

- **Create offer** and an offer's title open Shopify's own discount form in place, with the settings panel. After a
  save, the page waits until Shopify lists the change, which can take a few seconds, then shows it.
- An offer's menu activates, deactivates or deletes it. Deleting asks first.

The page rebuilds [the storefront copy](storefront-copy.md) each time it loads and after each action.
