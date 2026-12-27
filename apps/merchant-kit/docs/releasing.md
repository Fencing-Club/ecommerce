# Releasing

The app is Merchant Kit, a public app in the Fencing Club organization on the Shopify Dev Dashboard, which also holds
the contosocamp development store. A release uploads the functions, the settings panel and the storefront blocks to
Shopify, with the app's address, its webhook subscriptions and the metafield declarations from `shopify.app.toml`. The
Worker, which serves the app's pages, deploys apart to Cloudflare; see [the sync Worker](sync-worker.md).

Before release, review [installation requirements](installation.md#permissions-and-release-decisions) and the
[existing bundle display cutover](#switch-existing-bundle-displays).

1. Deploy the Worker when the release changes it or the embedded admin, before releasing the app, so the app's pages
   are ready when stores open them.
2. From the verified `apps/merchant-kit` workspace, run `pnpm shopify app deploy`. It [packages the storefront](#prepare-the-storefront-extension) and releases a new app version with the event
   subscriptions from `shopify.app.toml`. The `orders/create` subscription needs the app's protected customer data
   access, set in the Dev Dashboard; see [the vacation email](vacation-email.md#permissions).
3. Install the app from **Install app** on its row in the Dev Dashboard's app list. Until the App Store approves it, a
   public app installs only on development stores. It asks for the access scopes in `shopify.app.toml`, where a
   comment says what each is for. A release that adds scopes asks each store to approve them the next time staff open
   the app.
4. Confirm the app-owned `$app.storefront-bundles` shop definition and public read access. No theme content pack is needed.
5. Open the Offers page, which connects the store to the sync Worker. Then create each offer there. See
   [offers](offers.md).
6. Publish each offer's collections to the Online Store; see [the storefront copy](storefront-copy.md).

## Switch existing bundle displays

For this change, use a staged release before the normal sequence above. Validate the package includes
`blocks/bundle-offers.liquid` and both corresponding assets. Rehearse on the development store.

1. Pause offer edits, close stale admin tabs and record the installed versions, discount IDs, settings, collection
   publication and current public list. Keep the merchant-owned `custom.bundle_offers` and its definition untouched.
2. Release the new definition with the previous readers still active. Then switch the sync writer and rebuild
   from the authoritative discounts. Check the new list against IDs, eligibility, dates, labels, packs and published
   collections. Resolve mismatches before changing readers.
3. Activate the new extension reader and any native reader together. Verify a published product and variant per
   template, cart, checkout, exclusions and overlapping offers. Resume edits after the smoke check.
4. For rollback, pause edits. Verify the previous list still matches current discounts before restoring the
   prior readers and writer. If offers have changed, reconcile the display first. Never overwrite merchant data
   or recreate discounts to restore a display.

## Protected customer data

Orders are protected customer data, so the sync Worker can read new orders only once the app has access. In the Dev
Dashboard, open the app, then **Settings**, **Access requests**, and **Manage** beside **Protected customer data**.
The app needs level 1, and all four fields at level 2: the vacation email needs them (see
[the vacation email](vacation-email.md#permissions)), and so does ShopifyQL, which Rewards results read the store's
sales with. The request also needs the data protection details; see [data protection](data-protection.md). A
development store gets access as soon as it's saved there; other stores get it once the App Store review approves it.

## Functions and plans

Shopify runs a public app's functions on every plan, and a custom app's only on Shopify Plus. Fencing Club is on
Basic, so Bundle and save reaches fencing.club once the App Store approves Merchant Kit. Development stores run
either kind.

## A domain of its own

Merchant Kit should buy a domain of its own before it goes to the App Store. Today the Worker runs on a `workers.dev`
address under a personal Cloudflare account, and these point there:

- the embedded admin's `application_url`;
- the app proxy target in `shopify.app.toml`;
- `shared/syncWorker.ts`.

Google's sign-in for Search Console already runs on betterapps.io and needn't move; see
[Search Console](search-console.md#googles-setup).

Shoppers' unsubscribe links go through each storefront's app proxy, so links in emails already sent keep working once
the app proxy points at the new address. Keep the old address serving for a while after the move, for admin pages already
open.

## Prepare the storefront extension

Shopify [limits the Liquid in one theme app extension to 100 KB](https://shopify.dev/docs/apps/build/online-store/theme-app-extensions/configuration#file-and-content-size-limits).
The admin pages use a separate build. Run `pnpm shopify app deploy` from a clean, verified source tree with all
modules at their approved versions. Use `--no-release` to create an unreleased version for review. The command
packages the storefront on every run and lets Shopify build and check the result. It reserves `--path` and rejects
`--no-build`. Calling the Shopify binary directly, including with `pnpm exec shopify`, bypasses packaging.

The script compacts Liquid and block schemas, builds individual JS and CSS files with Vite and preserves file names,
extension identity and locales. It stops before starting Shopify if packaging fails or the result exceeds 100,000
Liquid bytes. The package test also checks the budget during normal verification.

Check the version and module inventory before release. For a separate inspection copy, run
`node scripts/packageStorefront.ts <new-directory>` with an existing parent. Run Theme Check on that copy using
`--config theme-check:theme-app-extension` and exercise the storefront tests against both source and staged files.
Roll back using the previous complete verified package.
