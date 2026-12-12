# Merchant Kit

A Shopify app of storefront features that extend Shopify for any store, built for the Shopify App Store. Fencing Club
is its first store. It has two features: Bundle and save offers, and vacation mode. Each offer is an automatic discount made from the
app's discount function. Staff set its packs and the products it covers in a settings panel on the discount's page, and the
function takes the discount off at checkout. The app's pages in the admin list every offer. A small Cloudflare Worker
serves those pages and keeps product pages in step when offers change elsewhere.

- [The embedded admin](embedded-admin.md): the app's pages in the admin, how they reach Shopify and how to add one.
- [The Offers page](app-home.md): the app's home page, where staff see, check and manage every offer.
- [Offers and the settings panel](offers.md): creating an offer, its packs, how items count and what it covers.
- [The discount function](discount-function.md): how checkout counts items and picks a pack.
- [Vacation mode](vacation.md): the vacation's settings and what each part does while the store is away.
  - [Vacation at checkout](vacation-checkout.md): the ship dates on shipping options, and closing checkout.
  - [Vacation on the storefront](vacation-storefront.md): the notice and the Ship date block, and themes that draw their
    own.
  - [The vacation email](vacation-email.md): which orders get it and the values its template reads.
- [The storefront copy](storefront-copy.md): the offer list product pages read, and when it updates.
- [The sync Worker](sync-worker.md): the app's server, which serves the embedded admin and rebuilds that list when a
  discount changes, its tokens and deploy.
- [Development](development.md): function types, builds, sample carts and tests.
- [Releasing](releasing.md): deploying the app and installing it on a store.
- [Rewards](rewards.md): the planned next feature. Free shipping and gift tiers with dates, customer rules and
  results, what checkout enforces, and how the storefront shows them.
- [The Rewards page](rewards-page.md): the planned admin page for Rewards, its states, checks and banners.

## What goes where

- `shopify.app.toml`: the app's config, access scopes, the sync Worker's webhooks and the offer metafield's declaration.
- `extensions/bundle-discount`: the discount function, its input query, its generated types and its sample carts.
- `extensions/bundle-offer-settings`: the settings panel, a Preact admin UI extension.
- `index.html` and `admin/`: the embedded admin. `admin/src/offers` is the Offers page.
- `vite.config.ts`: builds the embedded admin and the Worker together. `shopify.web.toml` runs them for
  `shopify app dev`.
- `admin/src/vacation` is the Vacation page.
- `extensions/vacation-delivery`: the delivery customization function that adds the ship date at checkout.
- `extensions/vacation-checkout`: the checkout validation function that closes checkout while orders are paused.
- `extensions/storefront`: the theme app extension, every block the app adds to a theme, such as vacation's notice and
  Ship date block.
- `shared/vacation.ts`: the vacation every part reads, and its rules.
- `shared/offer.ts`: the offer config every part reads, and its rules.
- `shared/adminApi.ts`, `shared/storefrontOffers.ts`, `shared/coverage.ts`, `shared/preview.ts` and
  `shared/PackPriceTable.tsx`: the discount list, the storefront copy, the overlap check, and the pack price table,
  which the panel and the Offers page share.
- `worker/`: the sync Worker, its Wrangler config and its tests. `worker/src/vacation.ts` decides which orders get the
  vacation email, and `worker/src/templates/vacation.ts` is the email's default template. `shared/syncWorker.ts` is its address and how the
  panel and the Offers page connect to it.
