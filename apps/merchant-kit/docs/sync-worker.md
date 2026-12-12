# The sync Worker

Product pages read [the storefront copy](storefront-copy.md), which the Offers page and the settings panel rebuild
when they open. An offer changed anywhere else, such as deleted, paused or rescheduled on Shopify's Discounts list,
would reach product pages only at the next visit. The sync Worker closes that gap: the app's one server, a Cloudflare
Worker named `merchant-kit-sync` (`worker/`), which rebuilds the copy with the app's own code
(`shared/storefrontOffers.ts`).

- **Events:** `shopify.app.toml` subscribes it to `discounts/create`, `discounts/update` and `discounts/delete`, for
  every discount, so a change to any offer rebuilds the copy within a minute or so. It writes the copy only when it
  changed. The events reach it through a queue; see [events](events.md). A rebuild that fails leaves the event in the
  queue, to be tried again a minute later.
- **Daily run:** a cron trigger rebuilds every connected shop's copy each morning, which also catches an offer whose
  start or end time passed.
- **Uninstalling:** the `app/uninstalled` event drops the shop's tokens.
- **Privacy events:** every public app answers Shopify's three. `shop/redact` drops the shop's tokens, like
  uninstalling. The app keeps no customer data, so `customers/data_request` and `customers/redact` need nothing.
- **Logs:** a failed rebuild logs the topic, the shop and the error. Workers Logs keeps them: open the Worker in the
  Cloudflare dashboard, then its Observability tab.

## Tokens

The Worker acts for a shop with its expiring offline access token, which Shopify requires of new apps.

- **Connecting:** the Offers page and the settings panel post the admin's ID token to `/connect` each time they open.
  The Worker checks Shopify signed it for this app, then swaps it for the shop's offline token by token exchange. A
  shop whose refresh token has more than 30 days left keeps the token it has. The Offers page warns when it can't
  reach the Worker.
- **Renewing:** an access token lasts an hour and a refresh token 90 days. The Worker renews the access token before a
  rebuild when it has expired, which brings a new refresh token too, so the daily run keeps a quiet shop connected.
- **Storage:** each shop's tokens sit in the `TOKENS` KV namespace under `shop:<domain>`. The app's client secret is
  the Worker secret `SHOPIFY_CLIENT_SECRET`; it signs ID tokens and asks for tokens.

A shop that has never opened the Offers page or an offer has no token, so the Worker leaves it alone until it does.

## Deploying

From `worker/`, signed in with `pnpm dlx wrangler login`:

1. Once: `pnpm dlx wrangler kv namespace create merchant-kit-tokens`, and put the ID it prints in
   `wrangler.jsonc`.
2. `pnpm dlx wrangler deploy`, which serves it on its workers.dev address. That address is in `shared/syncWorker.ts`;
   change it there if it moves.
3. Once: `pnpm dlx wrangler secret put SHOPIFY_CLIENT_SECRET`, pasting the app's client secret from the Dev Dashboard
   or `pnpm exec shopify app env show`.
4. Once: `pnpm dlx wrangler secret put AWS_ACCESS_KEY_ID` and `pnpm dlx wrangler secret put AWS_SECRET_ACCESS_KEY`,
   pasting an access key of the AWS user that reads the queue; see [events](events.md).

Then release the app, which sends Shopify the event subscriptions; see [releasing](releasing.md).
