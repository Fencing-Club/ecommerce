# Releasing

The app is FC Bundle Discounts, in the Fencing Club organization on the Shopify Dev Dashboard that holds the
contosocamp development store. A release uploads the function, the settings panel and the Offers page to Shopify. Its
one server, the sync Worker, deploys apart to Cloudflare; see [the sync Worker](sync-worker.md).

1. From `apps/fc-bundle-discounts`, run `pnpm exec shopify app deploy`, which releases a new app version with the
   `function-configuration` metafield declaration and the sync Worker's webhook subscription from `shopify.app.toml`.
   Deploy the Worker first when the release needs a change to it.
2. Install the app on the store with a custom distribution install link from the Dev Dashboard. The Offers page needs
   custom distribution, and fencing.club is in another organization. The app asks for `write_discounts`, to save and
   list every offer, and `read_products`, for the collection and product pickers and the price preview.
3. Check that the store has the `custom.bundle_offers` shop metafield definition from the theme's content pack.
4. Open the Offers page, which connects the store to the sync Worker. Then create each offer there. See
   [offers](offers.md).
5. Publish each offer's collections to the Online Store; see [the storefront copy](storefront-copy.md).
