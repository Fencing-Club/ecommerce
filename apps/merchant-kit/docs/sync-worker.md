# The sync Worker

The app's one server is a Cloudflare Worker named `merchant-kit-sync` (`worker/`). It serves
[the embedded admin](embedded-admin.md), it keeps the storefront in step with offers and rewards, it adds Rewards'
custom gifts to new orders and records the rewards they got, and it checks each store's structured data.

Product pages read [the storefront copy](storefront-copy.md) of offers, and the cart reads the
[Rewards copy](rewards.md#the-storefront-copy). The admin pages rebuild them when they open and save. A change made
anywhere else, such as an offer paused on Shopify's Discounts list or the free shipping rate edited in Shipping and
delivery, would reach the storefront only at the next visit. The Worker closes that gap: it rebuilds both copies with
the app's own code (`shared/storefrontOffers.ts` and `shared/rewardsAdmin.ts`).

- **Events:** `shopify.app.toml` subscribes it to `discounts/create`, `discounts/update` and `discounts/delete`, for
  every discount, and to `profiles/create`, `profiles/update` and `profiles/delete`, for the shipping profiles that
  hold the free rate. Adjacent updates can share one rebuild, which writes only changed copies. The
  events reach it through a queue; see [events](events.md). A rebuild that fails leaves the event in the queue, to be
  tried again a minute later.
- **New orders:** `orders/create` adds the custom gifts a shopper chose to the order as free items, so packing slips
  and invoices list them; see [custom gifts](rewards.md#custom-gifts). It also records the rewards the order got, and
  what they cost, for [results](rewards.md#results); an event delivered again replaces the record. It takes tracked
  custom gifts from their stock; see [custom gifts' stock](rewards.md#custom-gifts-stock). `orders/cancelled` drops
  the record and puts the stock back. While the store is away, confirmed online shipments can get
  [the vacation email](vacation-email.md). The subscription's `include_fields` limits both events to the order's ID. A
  failure leaves the event in the queue, except an order Shopify won't edit, which gets a warning and no gift items.
- **Refunds:** `refunds/create` updates a rewarded order's amounts for results, and tags the order
  `Below rewards tier` when refunds took it below a reward it got; see [refunds](rewards.md#refunds). Its
  subscription's `include_fields` limits the event to the order's ID.
- **The Rewards page:** `/api/rewards/results` answers the page's results for the last 7, 30 or 90 days, with the
  store's sales over the same days from Shopify's reports (`worker/src/storeSales.ts`), and `/api/rewards/stock` reads
  and sets custom gifts' stock. Serving the page itself, the Worker marks it when the shop has had a rewarded order, so
  its skeleton has a Results card.
- **Daily run:** a morning cron starts a pass through connected shops, which also catches an offer whose
  start or end time passed. It also refreshes each shop's [store facts](store-facts.md) from its shipping settings.
- **Reward dates:** every fifth minute, the cron trigger that reads the queue also turns free shipping's rates on when
  its start comes and off when its end passes, then rebuilds the Rewards copy. Shipping rates have no dates of their
  own. A busy queue or slow provider can delay the change. The Rewards discount carries the gifts' own dates, but not a
  tier's, so the same run writes checkout's gift settings again when a tier's dates start or end.
- **Resuming work** uses separate daily, restock, signup and reward date cursors in `TOKENS` under `schedule:`.
  The minute cron continues unfinished passes before beginning another. Daily work takes up to eight pages of two
  shops. Reward dates take up to 64 pages of three. Restock and signup checks each take up to four pages of two.
  Each stops requesting new pages after 25 seconds. A failed or busy shop can get another turn on the next tick,
  up to 12 shops per pass. Others wait for the next rotation. The cursor and retry list expire after 48 hours.
  Credentials are always read separately. Check `Shop sweep behind schedule` and `Shop sweep needs attention` for
  age, failures and unfinished passes. Queue events and these passes serialize work for each shop within the same
  invocation. A running task excludes another in the same isolate.
  [Workers KV](https://developers.cloudflare.com/kv/concepts/how-kv-works/) is eventually consistent. A stale read,
  overlapping isolates or an interrupted checkpoint can repeat work. Verify timing and overlap on deployment
  before promising a refresh interval.
- **Back in stock:** `inventory_levels/update`, filtered to stock above zero, and an hourly cron trigger send the
  alerts that are due; see [back in stock](back-in-stock.md).
- **Storefront check:** the Structured data page posts the admin's ID token to `/api/storefront-check`. The Worker fetches
  the shop's home page and one product page, as a visitor would, and answers whether the
  [structured data embed](structured-data.md) is on and what else describes the store or its policies. A store behind a
  password is read with the password staff entered on the Issues page, as checks read it. Staff wait for
  the answer, so when Shopify is busy (429 or 503) it tries once more after its `Retry-After`, five seconds at most, and
  then answers busy, which the page shows instead of the embed's state.
- **Structured data checks:** the hourly cron starts each shop's daily check at 6 AM in its time zone, and
  `themes/publish` checks one page of each kind when a theme goes live. The `CHECKS` queue reads the pages a few at a
  time. See [structured data checks](structured-data-issues.md).
- **Uninstalling:** the current `app/uninstalled` event drops the shop’s tokens and pauses pending work.
- **Privacy events:** every public app answers Shopify's three. `shop/redact` erases everything the app holds for the
  shop, its results, stock and tokens too. `customers/redact` drops the customer's back-in-stock requests, see
  [back in stock](back-in-stock.md), and the Rewards results, stock takes and vacation emails of the orders it names.
- **Logs:** a failed rebuild logs the topic, the shop and the error. Workers Logs keeps them: open the Worker in the
  Cloudflare dashboard, then its Observability tab.

## Tokens

The Worker acts for a shop with its expiring offline access token, which Shopify requires of new apps.

- **Connecting:** the settings panel posts the admin's ID token to `/connect` each time it opens, and every embedded
  admin page sends one with each call to `/api`. The Worker checks Shopify signed it for this app, then swaps it for
  the shop's offline token by token exchange. A cached credential must pass an installation check. See
  [reinstall and cleanup](installation.md#reinstall-and-cleanup) for the proof lifetime and concurrency limits. The Offers page warns when it can't reach the Worker.
- **Renewing:** an access token lasts an hour and a refresh token 90 days. The Worker renews the access token before
  using it when it has expired, which brings a new refresh token too, so the daily run keeps a quiet shop connected.
  When Shopify turns a refresh token down, the Worker drops the shop's tokens, and the next admin page connects it
  again.
- **Storage:** each shop's tokens sit in the `TOKENS` KV namespace under `shop:<domain>`, and its
  [crawler signatures](structured-data-issues.md#signed-requests) under `crawler:<domain>`. The app's client secret is
  the Worker secret `SHOPIFY_CLIENT_SECRET`; it signs ID tokens and app proxy requests, and asks for tokens.
  Everything else the Worker keeps is in [its database](database.md).

A shop that has never opened the app or an offer has no token, so the Worker leaves it alone until it does.

## Deploying

From `apps/merchant-kit`, signed in with `pnpm exec wrangler login`:

1. Once: `pnpm exec wrangler kv namespace create merchant-kit-tokens`, and put the ID it prints in
   `worker/wrangler.jsonc`.
2. `pnpm exec vite build`, which builds the embedded admin and the Worker into `dist/`, then `pnpm exec wrangler
   deploy`, which serves both on the Worker's custom domain, `merchantkit.io`. That address is the app's
   `application_url` and app proxy target in `shopify.app.toml`, and `SERVICE_ORIGIN` in `worker/wrangler.jsonc`;
   change them all if it moves. Google's sign-in runs there too; see [Search Console](search-console.md).
3. Once: `pnpm exec wrangler secret put SHOPIFY_CLIENT_SECRET --config worker/wrangler.jsonc`, pasting the app's
   client secret from the Dev Dashboard or `pnpm exec shopify app env show`.
4. Once: `pnpm exec wrangler secret put RESEND_API_KEY --config worker/wrangler.jsonc`, pasting a Resend API key with
   full access, which sends the app's email and adds each shop's sending domain. See [emails](emails.md).
5. Once: `pnpm exec wrangler secret put AWS_ACCESS_KEY_ID --config worker/wrangler.jsonc`, then the same for
   `AWS_SECRET_ACCESS_KEY`, pasting an access key of the AWS user that reads the queue; see [events](events.md).
6. Once: `pnpm exec wrangler queues create merchant-kit-checks`, the queue structured data checks run through.
7. Once: `pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET --config worker/wrangler.jsonc`, pasting the secret of
   the app's Google OAuth client; see [Search Console](search-console.md#googles-setup).
8. Before deploying a Worker whose database changed, apply its migrations; see [the database](database.md).

Then release the app, which sends Shopify the event subscriptions and the app proxy; see [releasing](releasing.md).

## Delivery origin

The shared Resend callback uses the Worker’s SERVICE_ORIGIN setting, an HTTPS origin without a path.
The suite also uses this origin for the Order Merge staff icon. A separate listing uses its registered
origin for the icon. Admin authentication uses the current app or the selected Shopify manifest.
