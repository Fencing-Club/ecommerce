# The sync Worker

The app's one server is a Cloudflare Worker named `merchant-kit-sync` (`worker/`). It serves
[the embedded admin](embedded-admin.md), it keeps the storefront in step with offers and rewards, and it adds
Rewards' custom gifts to new orders.

Product pages read [the storefront copy](storefront-copy.md) of offers, and the cart reads the
[Rewards copy](rewards.md#the-storefront-copy). The admin pages rebuild them when they open and save. A change made
anywhere else, such as an offer paused on Shopify's Discounts list or the free shipping rate edited in Shipping and
delivery, would reach the storefront only at the next visit. The Worker closes that gap: it rebuilds both copies with
the app's own code (`shared/storefrontOffers.ts` and `shared/rewardsAdmin.ts`).

- **Webhooks:** `shopify.app.toml` subscribes it to `discounts/create`, `discounts/update` and `discounts/delete`, for
  every discount, and to `profiles/create`, `profiles/update` and `profiles/delete`, for the shipping profiles that
  hold the free rate. Each rebuilds both copies within seconds, and writes a copy only when it changed. A rebuild that
  fails answers 500, and Shopify sends the webhook again, up to 8 times over 4 hours.
- **New orders:** `orders/create` adds the custom gifts a shopper chose to the order as free items, so packing slips
  and invoices list them; see [custom gifts](rewards.md#custom-gifts). The subscription's `include_fields` limits the
  webhook to the order's ID. A failure answers 500, so Shopify sends the webhook again.
- **Daily run:** a cron trigger rebuilds every connected shop's copies each morning, which catches a webhook Shopify
  gave up on. It also refreshes each shop's [store facts](store-facts.md) from its shipping settings.
- **Free shipping's dates:** a second cron trigger, every five minutes, turns free shipping's rates on when its start
  comes and off when its end passes, then rebuilds the Rewards copy. Shipping rates have no dates of their own, so a
  rate changes at most five minutes late. Gifts need no such run: the Rewards discount carries its own dates.
- **Storefront check:** the Structured data page posts the admin's ID token to `/api/storefront-check`. The Worker fetches
  the shop's home page and one product page, as a visitor would, and answers whether the
  [structured data embed](structured-data.md) is on and what else describes the store or its policies.
- **Uninstalling:** the `app/uninstalled` webhook drops the shop's tokens.
- **Privacy webhooks:** every public app answers Shopify's three. `shop/redact` drops the shop's tokens, like
  uninstalling. The app keeps no customer data, so `customers/data_request` and `customers/redact` need only an answer.
- **Logs:** a failed rebuild logs the shop and the error. Workers Logs keeps them: open the Worker in the Cloudflare
  dashboard, then its Observability tab.

## Tokens

The Worker acts for a shop with its expiring offline access token, which Shopify requires of new apps.

- **Connecting:** the Offers page and the settings panel post the admin's ID token to `/connect` each time they open.
  The Worker checks Shopify signed it for this app, then swaps it for the shop's offline token by token exchange. A
  shop whose refresh token has more than 30 days left keeps the token it has. The Offers page warns when it can't
  reach the Worker.
- **Renewing:** an access token lasts an hour and a refresh token 90 days. The Worker renews the access token before a
  rebuild when it has expired, which brings a new refresh token too, so the daily run keeps a quiet shop connected.
- **Storage:** each shop's tokens sit in the `TOKENS` KV namespace under `shop:<domain>`. The app's client secret is
  the Worker secret `SHOPIFY_CLIENT_SECRET`; it signs ID tokens and webhooks and asks for tokens.

A shop that has never opened the Offers page or an offer has no token, so the Worker leaves it alone until it does.

## Deploying

From `apps/merchant-kit`, signed in with `pnpm exec wrangler login`:

1. Once: `pnpm exec wrangler kv namespace create merchant-kit-tokens`, and put the ID it prints in
   `worker/wrangler.jsonc`.
2. `pnpm exec vite build`, which builds the embedded admin and the Worker into `dist/`, then `pnpm exec wrangler
   deploy`, which serves both on the Worker's workers.dev address. That address is the app's `application_url` and
   webhook address in `shopify.app.toml`, and is in `shared/syncWorker.ts`; change all three if it moves.
3. Once: `pnpm exec wrangler secret put SHOPIFY_CLIENT_SECRET --config worker/wrangler.jsonc`, pasting the app's
   client secret from the Dev Dashboard or `pnpm exec shopify app env show`.

Then release the app, which sends Shopify the webhook subscription; see [releasing](releasing.md).
