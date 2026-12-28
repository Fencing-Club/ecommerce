# The database

The Worker keeps each shop's sending domain, email templates, back-in-stock requests and settings, the orders that got
a reward, custom gifts' stock, the vacation emails it sent, its
[structured data checks](structured-data-issues.md#whats-kept) and what [Search Console](search-console.md#whats-kept)
said in a D1 database named `merchant-kit`, bound as `DATA`, through Drizzle. Each shop's Shopify tokens and
[crawler signatures](structured-data-issues.md#signed-requests) stay in the `TOKENS` KV namespace; its Google refresh
token is in the database.

- **Schema:** `worker/src/db/schema.ts`. Every row belongs to one shop, by its myshopify domain.
- **Rewarded orders:** `reward_orders` has one row per order that got a reward, with its date, the currency the customer
  paid in, and its amounts as they stand after refunds: its sales, what gift tiers count in the store's currency and in
  the customer's, and whether it has had a refund. `order_rewards` has one per reward it got, with the amount it needed
  (a tier's amount, or free shipping's minimum order total), a tier's own amount in the customer's currency when it had
  one, and its cost, or why the cost is unknown. `uncounted_order_lines` has one per line whose product didn't count
  toward gift tiers when the order came in, so a refund counts what checkout counted. Deleting an order deletes its
  rewards and its lines. See [results](rewards.md#results).
- **Custom gifts' stock:** `custom_gift_stock` has one row per tracked custom gift, with how many are left, and
  `custom_gift_takes` one per order that took one, so a repeated event takes once and a cancellation puts back once.
  Untracking a gift deletes its takes. See [custom gifts' stock](rewards.md#custom-gifts-stock).
- **Vacation emails:** `vacations` has one row per shop and vacation start date that sent the email,
  and `vacation_emails` one per email sent, with the order's ID and name and when it went out. Deleting a vacation
  deletes its emails. See [the emails sent](vacation-email.md#the-emails-sent).
- **Installation ownership** is recorded in `app_installations` by shop and client ID for independent listings.
  Uninstall retains membership until redaction. The last entry holds the cleanup claim through provider retries.
- **Migrations:** generated from the schema into `worker/migrations`, never written by hand and never changed once
  applied. After changing the schema, from `apps/merchant-kit`:

  ```sh
  pnpm exec drizzle-kit generate --name <what-changed>
  ```

- **Applying them:** before deploying a Worker that needs them, from `apps/merchant-kit`:

  ```sh
  pnpm exec wrangler d1 migrations apply merchant-kit --remote --config worker/wrangler.jsonc
  ```

  `vite dev` uses a local copy of the database under `.cloudflare/`; apply them there with `--local` instead.

- **Tests:** `worker/tests/database.ts` gives each test a database in memory, Node's own SQLite behind D1's API, with
  the schema built from `schema.ts`. No test runs the migrations.
