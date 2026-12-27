# Install Merchant Kit

Open Merchant Kit from Shopify admin after installation. If the connection fails, reopen the app and retry.
With no products, create a product and a variant before checking eligibility. Without an Online Store, skip theme
setup and public previews. Automatic discounts can still run at eligible checkouts.

## Choose storefront features

Use the links in each feature's setup check to open the published theme. Save your changes in the editor and refresh
the check. Verify each assigned template with an eligible product. An inactive parent hides all its blocks.
When a section has no app slot, try an Apps section. If the template doesn't support the block, use a compatible
template or contact the theme provider. If Shopify can't return theme files, ask for access or try again later.

- **Bundle and save** uses a product app block. Create an automatic offer in Discounts. See
  [product placement and quantity linking](bundle-storefront.md).
- **Back in stock** uses a product block and the store's app proxy. Check a sold-out variant, subscription
  and unsubscribe paths. Confirm the storefront route after a merchant customizes the proxy prefix or subpath.
- **Rewards** uses its cart embed or individual bar and gift blocks. Check the cart page and drawer separately.
- **Trust signals** uses blocks in supported sections. Check checkout availability separately in the checkout editor.
- **Vacation** can display the notice embed, an announcement block and ship dates. Check checkout settings separately.
- **Structured data** uses an app embed. Enable it in the theme editor, save and run a new check.

A disabled embed has no effect. Changing themes can change placement and availability. A placement check alone can't
establish that a theme renders an element for every product, language, market or variant. No Fencing Club data is needed.

## Permissions and release decisions

The required contract is the entire `access_scopes.scopes` list in `shopify.app.toml`. Its comments map each grant to
the feature that uses it. In particular, discount management needs discount access, selection needs products, and
placement needs themes. Staff may have fewer permissions. The Worker uses one online token exchange for Back in stock,
Rewards, Vacation, Trust signals and Structured data. Each feature checks its own permissions. Online tokens stay
within the request. The exchange rejects redirects and never substitutes a background token. The grant to the app alone conveys no staff permission.

Location names and online store pages are optional grants. Declining them should leave independent features available.
Recheck the installed scopes after a change, including lost access and a new grant. Confirm protected order and
customer fields, distribution, supported plans, listing, billing and pricing in the Dev Dashboard. A local build
cannot establish those approvals or a subscription policy.

Before public distribution, verify the application URL, proxy target, redirects and the settings panel's sync URL
against the deployment controlled by the app owner. The current Worker address is a preview address. The auth section
still lists Shopify's example redirect. Confirm whether an OAuth callback is required for the selected installation
flow, and register only the authorized production URLs. Check EventBridge ownership, delivery of Shopify event
timestamps, queue bindings, DNS, worker secrets, sender verification and the Google callback separately.
See [release order](releasing.md) and [connection handling](sync-worker.md#tokens).

## Independent installations on one backend

The suite uses its existing client and EventBridge source. For independent listings, configure the Worker secret
`SHOPIFY_APPS` as a JSON array. Each entry needs a unique Shopify `clientId`, `secret`, HTTPS `origin` without a
trailing slash, exact partner event `source` and `feature`. Feature names are `order-merge`, `back-in-stock`,
`vacation`, `rewards`, `offers`, `blog-writer`, `trust-signals` and `structured-data`. List each feature once.
An invalid registry stops processing. Keep secrets out of public bindings, assets and event payloads.

Route each origin to the same Worker and point the corresponding app, extensions and proxy at that origin.
The origin selects the client. Shopify's signature and audience establish which shop can use that app.
Each feature owns its data and email template. The store owner manages a shared sender and brand profile.
Tokens, cleanup flags, delivery limits and sweep progress are separate for each client and shop.

The registry replaces suite routing. It does not adopt suite tokens, split existing installations, or support
two clients owning the same feature. Finish old installations and outstanding privacy events before changing
an owner or switching modes. Keep a registration configured until its final redactions have succeeded.
Apply the generated database change before enabling independent installations.

## Reinstall and cleanup

Check access again on the first admin page. A new signed admin token requires a fresh check of cached shop credentials.
Explicit connections always probe a cached credential. A healthy response lets adjacent requests with that exact
signed token reuse the proof for up to one minute. Only a digest is saved. Refresh and exchange responses must
still match the credential being replaced.

Uninstall drops credentials and pauses outstanding alerts. Review the queue and enable alerts deliberately after
reinstall. A round already submitting needs reconciliation with provider receipts before retrying. In-progress
structured data checks stop. Re-enter any storefront password and review check notifications. Settings, requests
and results survive until redaction. A customer redaction still applies even if it predates a reconnect.

The event reader prefers Shopify's trigger time and otherwise uses the EventBridge event time. Events older than the
connection cannot act under it. Missing times on destructive events for a dated connection require investigation.
Review stale shop redactions for remaining prior-installation data. Never remove new records by replaying an old
shop-wide erase. Confirm cleanup in D1, KV, Resend and Google and follow up on failed revocations.
Check retained order edits, discounts, shipping rules and theme placements separately in Shopify.

KV reads and writes across Worker instances have no atomic compare-and-swap. A changed credential check catches
many late responses but cannot serialize a concurrent refresh, uninstall, redaction or reinstall. Cleanup temporarily
blocks new connections. Check for overlapping work, external requests already in flight and delayed provider
receipts before reopening automated sends. Stronger fencing requires serialized per-shop coordination.

## Listing identity

An independent registration can supply a unique Shopify app handle and proxy path. They default to the
feature name and its path under /apps. The public app metadata contains only the listing handle, feature and
client ID. The Shopify packaging command uses the selected local manifest’s HTTPS application origin for the
offer settings extension and its proxy path for storefront blocks. Existing signed subscription paths remain valid.
