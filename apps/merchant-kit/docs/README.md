# Merchant Kit

A Shopify app of storefront features that extend Shopify for any store, built for the Shopify App Store. Fencing Club
is its first store. Its first feature is Bundle and save offers. Each offer is an automatic discount made from the
app's discount function. Staff set its packs and the products it covers in a settings panel on the discount's page, and the
function takes the discount off at checkout. The app's pages in the admin list every offer. A small Cloudflare Worker
serves those pages and keeps product pages in step when offers change elsewhere.

- [The embedded admin](embedded-admin.md): the app's pages in the admin, how they reach Shopify and how to add one.
- [The Offers page](app-home.md): the app's home page, where staff see, check and manage every offer.
- [Offers and the settings panel](offers.md): creating an offer, its packs, how items count and what it covers.
- [The discount function](discount-function.md): how checkout counts items and picks a pack.
- [The storefront copy](storefront-copy.md): the offer list product pages read, and when it updates.
- [The sync Worker](sync-worker.md): the app's server, which serves the embedded admin and rebuilds the storefront's
  offers and rewards when a discount or shipping profile changes, its tokens and deploy.
- [Structured data](structured-data.md): the app embed that describes the store to search engines.
- [The Structured data page](structured-data-page.md): the admin page where staff edit what search engines see.
- [Store facts](store-facts.md): the return, shipping, closure and contact facts the embed and themes read.
- [Development](development.md): function types, builds, sample carts and tests.
- [Releasing](releasing.md): deploying the app and installing it on a store.
- [Rewards](rewards.md): the next feature, being built. Free shipping and gift tiers with dates, customer rules and
  results, what checkout enforces, and how the storefront shows them.
- [The Rewards page](rewards-page.md): the admin page for Rewards, its states, checks and banners.
- [Trust signals](trust-signals.md): the store's promises in one list that every storefront place reads, its store
  values, the theme blocks, the Thank you page block and themes that read it in their own code.
- [The Trust signals page](trust-signals-page.md): the admin page for trust signals, its list, editor and checks.

## What goes where

- `shopify.app.toml`: the app's config, access scopes, the sync Worker's webhooks and the metafield declarations.
- `extensions/bundle-discount`: the discount function, its input query, its generated types and its sample carts.
- `extensions/bundle-offer-settings`: the settings panel, a Preact admin UI extension.
- `extensions/rewards-discount`, `extensions/rewards-validation` and `extensions/rewards-delivery`: Rewards' gift
  discount, its checkout rule, and free shipping's customer rule.
- `shared/rewards.ts` and `shared/rewardsCheckout.ts`: the Rewards settings, the storefront copy, and what each
  Rewards function reads.
- `shared/rewardsAdmin.ts` and `shared/rewardsShipping.ts`: reading and saving Rewards, its free shipping rates and
  its storefront copy, which the Rewards page and the sync Worker share.
- `index.html` and `admin/`: the embedded admin. `admin/src/offers` is the Offers page, `admin/src/rewards` the
  Rewards page and `admin/src/structured-data` the Structured data page.
- `vite.config.ts`: builds the embedded admin and the Worker together. `shopify.web.toml` runs them for
  `shopify app dev`.
- `extensions/storefront`: the app's one theme app extension, with every storefront block and app embed, such as
  structured data.
- `shared/offer.ts`: the offer config every part reads, and its rules.
- `shared/trustSignals.ts` and `shared/trustSignalValues.ts`: the trust signals list and its store values, which the
  admin page and the checkout block share. `extensions/storefront` is the app's theme extension, with the trust signals
  blocks, and `extensions/trust-signals-checkout` the Thank you page block. `admin/src/trustSignals` is the Trust
  signals page.
- `shared/adminApi.ts`, `shared/storefrontOffers.ts`, `shared/coverage.ts`, `shared/preview.ts` and
  `shared/PackPriceTable.tsx`: the discount list, the storefront copy, the overlap check, and the pack price table,
  which the panel and the Offers page share.
- `shared/storeFacts.ts` and `shared/storeFactsSync.ts`: the store facts' shape and rules, and their sync with
  Shopify.
- `worker/`: the sync Worker, its Wrangler config and its tests. `shared/syncWorker.ts` is its address and how the
  panel and the Offers page connect to it.
