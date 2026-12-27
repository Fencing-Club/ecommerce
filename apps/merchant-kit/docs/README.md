# Merchant Kit

[Order Merge](order-merge.md) covers matching, shipping orders, tags, notifications and recovery.

A Shopify app of storefront features that extend Shopify for any store, built for the Shopify App Store. Better Apps LLC
makes it, and Fencing Club is its first store. See [installation and feature setup](installation.md).

- **Bundle and save offers.** Each offer is an automatic discount made from the app's discount function. Staff set its
  packs and the products it covers in a settings panel on the discount's page, and the function takes the discount
  off at checkout. [Add the bundle block and style its parts](bundle-storefront.md).
- **Back in stock.** Shoppers ask on a sold-out variant's page, and the app emails them when it can be bought
  again.
- **Vacation mode.** While the store is away, the storefront, checkout and an order email say when orders ship, or
  checkout closes until it's back.

The app's pages live in the admin. A small Cloudflare Worker serves them, keeps product pages in step when offers
change elsewhere, and sends the emails.

- [The embedded admin](embedded-admin.md): the app's pages in the admin, how they reach Shopify and how to add one.
- [Blog writer](blog-writer.md) covers finding ideas, preparing a brief, reviewing a draft and publishing now or later.
  The [implementation plan](blog-writer-plan.md) breaks the work into independent releases.
  [Monthly research and Opportunities](blog-writer-opportunities.md) covers competitor tracking, briefs, scheduling and answer quality.
  [Workflow boundaries and experiments](blog-writer-workflows.md) describes how to test each stage independently.
  [Content strategies](blog-writer-strategies.md) covers discovery history, weights, writing preferences and private reranking.
  The [writing pipeline](blog-writer-pipeline.md) covers the recovered prompts, product link edits and evaluation coverage.
  [Prompt handoffs](blog-writer-handoffs.md) explains what each stage receives and what stays private.
  [Blog Writer on Cloudflare](blog-writer-backend.md) covers storage, scheduling, permissions and recovery.
  [Workspace operations](blog-writer-operations.md) covers the pilot switches, limits and release gates.
  [Publication imports](blog-writer-ingestion.md) covers scheduled imports, source pauses, reviewed exclusions, cleanup, embedding and search.
  [Shopify sync](blog-writer-shopify-sync.md) covers store imports, progress and recovery.
- [The Offers page](app-home.md): the app's home page, where staff see, check and manage every offer.
- [Offers and the settings panel](offers.md): creating an offer, its packs, how items count and what it covers.
- [The discount function](discount-function.md): how checkout counts items and picks a pack.
- [Vacation mode](vacation.md): the vacation's settings and what each part does while the store is away.
  - [Vacation at checkout](vacation-checkout.md): the ship dates on shipping options, and closing checkout.
  - [Vacation on the storefront](vacation-storefront.md): notice placement, product and cart dates, and themes that draw their
    own.
  - [The vacation email](vacation-email.md): which orders get it and the values its template reads.
- [The storefront copy](storefront-copy.md): the app-owned offer list, publication rules and updates.
- [Back in stock](back-in-stock.md): signup, imports, sending rules, delivery tracking, sales and unsubscribe.
  - [Storefront signup](restock-storefront.md) covers placement, theme integration, styling and no-send tests.
- [Emails](emails.md): sending domains, store identities, language, Liquid templates, the checks they pass, their variables, and adding an email.
- [The email editor](email-editor.md): the page every email is edited on, and its card on the page it belongs to.
- [The sync Worker](sync-worker.md): the app's server, which serves the embedded admin and rebuilds the storefront's
  offers and rewards when a discount or shipping profile changes, its tokens and deploy.
- [Events](events.md): how Shopify's events reach the Worker, through Amazon EventBridge and an SQS queue.
- [The database](database.md): the Worker's D1 database, its schema and migrations.
- [Structured data](structured-data.md) covers product markup, store approval and sampled storefront evidence.
  Implementation is complete. The [launch checklist](structured-data.md#launch-checklist) tracks the three remaining checks.
- [Product review compatibility](review-compatibility.md) covers provider adoption, field support and verification priorities.
- [The Structured data page](structured-data-page.md) explains setup, review and editing store details.
- [Google comparisons](google-comparisons.md) covers Merchant Center and Search Console setup, matching and refreshes.
- [Structured data checks](structured-data-issues.md): checkpointed sitemap discovery and rotation through store pages, what counts as a
  problem, alerts and what's kept.
- [The Issues page](structured-data-issues-page.md): the admin page where staff see and fix what checks found.
- [Search Console](search-console.md): property and storefront scope, what Google is asked, how its verdicts
  match the checks', and Google's setup and verification.
- [Store facts](store-facts.md): the return, shipping, closure and contact facts the embed and themes read.
- [Development](development.md): automatic storefront packaging, live previews, function types, builds and tests.
- [Releasing](releasing.md): storefront packaging, deployment checks and staged activation of existing bundle displays.
- [The privacy policy](privacy.md): the public policy and terms for stores, and what they promise the code keeps.
- [Data protection](data-protection.md): the app's answers to Shopify's data protection questions, and what keeps each
  one true.
- [Incident response](incident-response.md): what to do when the app's data or systems may have been reached.
- [Rewards](rewards.md): free shipping and gift tiers with dates, customer rules and results, what checkout enforces,
  and how the storefront shows them.
- [Rewards release and recovery](rewards-release.md) covers existing carts, checkout settings and shipping saves.
- [The Rewards page](rewards-page.md): the admin page for Rewards, its states, checks and banners.
- [Trust signals](trust-signals.md) covers bindings, fulfillment, theme integration, styling and both post-order targets.
- [The Trust signals page](trust-signals-page.md) covers editing, placement checks and order previews.
- [Rewards on the storefront](rewards-storefront.md): the Rewards app embed and blocks, how they follow the cart and
  keep gift lines in step, and themes with their own Rewards code.

## What goes where

- `shopify.app.toml`: the app's config, access scopes, the event subscriptions, the app proxy and the metafield
  declarations.
- `extensions/bundle-discount`: the discount function, its input query, its generated types and its sample carts.
- `extensions/bundle-offer-settings`: the settings panel, a Preact admin UI extension.
- `public/privacy.html`: the privacy policy, which the Worker serves at `/privacy`.
- `extensions/rewards-discount`, `extensions/rewards-validation` and `extensions/rewards-delivery`: Rewards' gift
  discount, its checkout rule, and free shipping's customer rule.
- `shared/rewards.ts` and `shared/rewardsCheckout.ts`: the Rewards settings, the storefront copy, and what each
  Rewards function reads.
- `shared/rewardsAdmin.ts` coordinates settings, checkout and storefront writes for the admin and Worker.
  `shared/rewardsCatalog.ts` reads gift products and collections. `shared/shippingModel.ts` checks which
  shipping model and permissions apply. `shared/rewardsProfiles.ts` reads and updates profiles,
  `shared/rewardsShipping.ts` plans profile changes and `shared/rewardsMarkets.ts` handles market options.
  `shared/rewardsJournal.ts` decides what can be recovered after a shipping save stops.
  `admin/src/rewards/rewardsSave.ts` coordinates the editor’s shipping and gift saves.
  `shared/rewardsResults.ts` describes the result of an order.
- `shared/translate.ts` defines the translation function used by the embedded admin and offer panel.
  `shared/valueGuards.ts` checks JSON input shapes. `shared/canonicalJson.ts` compares stored settings
  independently of object key order. `shared/shopAddress.ts` prepares the address for review and publication.
- `worker/src/restockCatalog.ts` reads variants and stock. `worker/src/restockRequests.ts` handles waitlists,
  delivery evidence, requests and exports. `worker/src/restock.ts` handles signups and alert delivery.
  `worker/src/restockRounds.ts` decides which requests are eligible and when a send can continue.
- `index.html` and `admin/`: the embedded admin. `admin/src/offers` is the Offers page, `admin/src/rewards` the
  Rewards page, `admin/src/restock` the Back in stock page, `admin/src/emails` the email editor and email cards,
  `admin/src/settings` the Settings page, `admin/src/structured-data` the Structured data page, and
  `admin/src/vacation` the Vacation page.
- `vite.config.ts`: builds the embedded admin and the Worker together. `shopify.web.toml` runs them for
  `pnpm shopify app dev`.
- `extensions/vacation-delivery`: the delivery customization function that adds the ship date at checkout.
- `extensions/vacation-checkout`: the checkout validation function that closes checkout while orders are paused.
- `extensions/storefront`: the app's one theme app extension, with every storefront block and app embed: structured
  data, Reward bars and gift choices, Trust signals, Back in stock, Bundle and save, Vacation announcements and Ship date.
- `shared/vacation.ts`: the vacation every part reads, and its rules.
- `shared/offer.ts`: the offer config every part reads, and its rules. `shared/restockSettings.ts` and
  `shared/sender.ts` are the back-in-stock settings' and sending address's rules, and `shared/emailKinds.ts` the
  emails, their variables and a template's problems, which the admin and the Worker share.
- `shared/trustSignals.ts` and `shared/trustSignalValues.ts`: the trust signals list and its store values, which the
  admin page and checkout share. `extensions/trust-signals-checkout` renders the Thank you and Order status blocks.
  `admin/src/trustSignals` contains the editor. `shared/themeFiles.ts` supplies the theme readers used across features.
- `shared/adminApi.ts`, `shared/storefrontOffers.ts`, `shared/bundleCollections.ts`, `shared/coverage.ts`, `shared/preview.ts` and
  `shared/PackPriceTable.tsx`: the discount list, the storefront copy, the overlap check, and the pack price table,
  which the panel and the Offers page share.
- `shared/storeFacts.ts` and `shared/storeFactsSync.ts`: the store facts' shape and rules, and their sync with
  Shopify.
- `shared/pageMarkup.ts`, `shared/markupRules.ts`, `shared/checkPlan.ts` and `shared/issueReport.ts`: reading a
  page's JSON-LD, the structured data rules, which pages a check reads, and how findings become issues and counts,
  which the Worker and the Issues page share. `worker/src/structuredDataRows.ts` reads the report.
  `worker/src/structuredDataAlerts.ts` handles email alerts and retries after a check finishes.
- `worker/`: the Worker, its Wrangler config and its tests. `worker/src/queue.ts` reads the event queue and
  `worker/src/events.ts` reads each event. `worker/src/db` is its database schema and `worker/migrations` its
  migrations; `drizzle.config.ts` generates them. `shared/syncWorker.ts` is its address and how the panel and the
  Offers page connect to it. `worker/src/vacation.ts` sends the vacation email to the orders that get it.
