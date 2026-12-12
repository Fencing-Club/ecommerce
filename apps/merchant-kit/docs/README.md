# Merchant Kit

A Shopify app of storefront features that extend Shopify for any store, built for the Shopify App Store. Fencing Club
is its first store. It runs two features:

- **Bundle and save offers.** Each offer is an automatic discount made from the app's discount function. Staff set its
  packs and the products it covers in a settings panel on the discount's page, and the function takes the discount
  off at checkout.
- **Back in stock.** Shoppers ask on a sold-out variant's page, and the app emails them, from the shop's own domain,
  when it can be bought again.

The app's pages live in the admin. A small Cloudflare Worker serves them, keeps product pages in step when offers
change elsewhere, and sends the emails.

- [The embedded admin](embedded-admin.md): the app's pages in the admin, how they reach Shopify and how to add one.
- [The Offers page](app-home.md): the app's home page, where staff see, check and manage every offer.
- [Offers and the settings panel](offers.md): creating an offer, its packs, how items count and what it covers.
- [The discount function](discount-function.md): how checkout counts items and picks a pack.
- [The storefront copy](storefront-copy.md): the offer list product pages read, and when it updates.
- [Back in stock](back-in-stock.md): taking shoppers' requests, when alerts send, unsubscribing and privacy.
- [Emails](emails.md): sending domains, Liquid templates and their values, and adding an email.
- [The sync Worker](sync-worker.md): the app's server, which serves the embedded admin and rebuilds that list when a
  discount changes, its tokens and deploy.
- [Events](events.md): how Shopify's events reach the Worker, through Amazon EventBridge and an SQS queue.
- [The database](database.md): the Worker's D1 database, its schema and migrations.
- [Development](development.md): function types, builds, sample carts and tests.
- [Releasing](releasing.md): deploying the app and installing it on a store.
- [Rewards](rewards.md): the planned next feature. Free shipping and gift tiers with dates, customer rules and
  results, what checkout enforces, and how the storefront shows them.
- [The Rewards page](rewards-page.md): the planned admin page for Rewards, its states, checks and banners.

## What goes where

- `shopify.app.toml`: the app's config, access scopes, the event subscriptions, the app proxy and the offer metafield's
  declaration.
- `extensions/bundle-discount`: the discount function, its input query, its generated types and its sample carts.
- `extensions/bundle-offer-settings`: the settings panel, a Preact admin UI extension.
- `index.html` and `admin/`: the embedded admin. `admin/src/offers` is the Offers page, `admin/src/restock` the Back
  in stock page, `admin/src/emails` the Emails pages and their editor, and `admin/src/settings` the Settings page.
- `vite.config.ts`: builds the embedded admin and the Worker together. `shopify.web.toml` runs them for
  `shopify app dev`.
- `shared/offer.ts`: the offer config every part reads, and its rules. `shared/restockSettings.ts` and
  `shared/sender.ts` are the back-in-stock settings' and sending address's rules, which the admin and the Worker
  share.
- `shared/adminApi.ts`, `shared/storefrontOffers.ts`, `shared/coverage.ts`, `shared/preview.ts` and
  `shared/PackPriceTable.tsx`: the discount list, the storefront copy, the overlap check, and the pack price table,
  which the panel and the Offers page share.
- `worker/`: the Worker, its Wrangler config and its tests. `worker/src/queue.ts` reads the event queue and
  `worker/src/events.ts` reads each event. `worker/src/db` is its database schema and `worker/migrations` its
  migrations; `drizzle.config.ts` generates them. `shared/syncWorker.ts` is its address and how the panel and the
  Offers page connect to it.
