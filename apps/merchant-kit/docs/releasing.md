# Releasing

The app is Merchant Kit, a public app in the Fencing Club organization on the Shopify Dev Dashboard, which also holds
the contosocamp development store. A release uploads the function, the settings panel and the Offers page to Shopify.
Its one server, the sync Worker, deploys apart to Cloudflare; see [the sync Worker](sync-worker.md).

1. From `apps/merchant-kit`, run `pnpm exec shopify app deploy`, which releases a new app version with the
   `function-configuration` metafield declaration and the sync Worker's webhook subscriptions from `shopify.app.toml`.
   Deploy the Worker first when the release needs a change to it.
2. Install the app from **Install app** on its row in the Dev Dashboard's app list. Until the App Store approves it, a
   public app installs only on development stores. It asks for `write_discounts`, to save and list every offer, and
   `read_products`, for the collection and product pickers and the price preview.
3. Check that the store has the `custom.bundle_offers` shop metafield definition from the theme's content pack.
4. Open the Offers page, which connects the store to the sync Worker. Then create each offer there. See
   [offers](offers.md).
5. Publish each offer's collections to the Online Store; see [the storefront copy](storefront-copy.md).

## Functions and plans

Shopify runs a public app's functions on every plan, and a custom app's only on Shopify Plus. Fencing Club is on
Basic, so Bundle and save reaches fencing.club once the App Store approves Merchant Kit. Development stores run
either kind.
