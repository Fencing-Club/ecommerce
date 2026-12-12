# Releasing

The app is Merchant Kit, a public app in the Fencing Club organization on the Shopify Dev Dashboard, which also holds
the contosocamp development store. A release uploads the function and the settings panel to Shopify, with the app's
address, its webhook subscriptions and the `function-configuration` metafield declaration from `shopify.app.toml`. The
Worker, which serves the app's pages, deploys apart to Cloudflare; see [the sync Worker](sync-worker.md).

1. Deploy the Worker when the release changes it or the embedded admin, before releasing the app, so the app's pages
   are ready when stores open them.
2. From `apps/merchant-kit`, run `pnpm exec shopify app deploy`, which releases a new app version.
3. Install the app from **Install app** on its row in the Dev Dashboard's app list. Until the App Store approves it, a
   public app installs only on development stores. It asks for `write_discounts`, to save and list every offer,
   `read_products`, for the pickers, the price preview and back-in-stock emails, `read_inventory`, for the stock
   changes that send them, `read_orders` and `write_order_edits`, to add Rewards' custom gifts to new orders, and
   `write_app_proxy`, which Shopify requires of an app with an app proxy. A release that adds a scope asks each store
   that has the app to approve it.
4. Check that the store has the `custom.bundle_offers` shop metafield definition from the theme's content pack.
5. Open the Offers page, which connects the store to the sync Worker. Then create each offer there. See
   [offers](offers.md).
6. Publish each offer's collections to the Online Store; see [the storefront copy](storefront-copy.md).

## Protected customer data

Orders are protected customer data, so the sync Worker can read new orders only once the app has access. In the Dev
Dashboard, open the app, then **Settings**, **Access requests**, and **Manage** beside **Protected customer data**.
The app needs level 1, with no names, emails, phone numbers or addresses. A development store gets access as soon as
it's set there; other stores get it once the App Store review approves it.

## Functions and plans

Shopify runs a public app's functions on every plan, and a custom app's only on Shopify Plus. Fencing Club is on
Basic, so Bundle and save reaches fencing.club once the App Store approves Merchant Kit. Development stores run
either kind.

## A domain of its own

Merchant Kit should buy a domain of its own before it goes to the App Store. Today the Worker runs on a `workers.dev`
address under a personal Cloudflare account, and every part of the app points there:

- the embedded admin's `application_url`;
- the webhook and app proxy targets in `shopify.app.toml`;
- `shared/syncWorker.ts`.

Shoppers' unsubscribe links go through each storefront's app proxy, so links in emails already sent keep working once
the app proxy points at the new address. Keep the old address serving for a while after the move, for admin pages and
webhooks already in flight.
