# The database

The Worker keeps each shop's sending domain, email templates, back-in-stock requests and settings, the orders that got
a reward, custom gifts' stock, and its [structured data checks](structured-data-issues.md#whats-kept) in a D1 database named
`merchant-kit`, bound as `DATA`, through Drizzle. Each shop's tokens stay in the `TOKENS` KV namespace.

- **Schema:** `worker/src/db/schema.ts`. Every row belongs to one shop, by its myshopify domain.
- **Rewarded orders:** `reward_orders` has one row per order that got a reward, with its date and sales, and
  `order_rewards` one per reward it got, with its tier's amount and its cost, or why the cost is unknown. Deleting an
  order deletes its rewards. See [results](rewards.md#results).
- **Custom gifts' stock:** `custom_gift_stock` has one row per tracked custom gift, with how many are left, and
  `custom_gift_takes` one per order that took one, so a repeated event takes once and a cancellation puts back once.
  Untracking a gift deletes its takes. See [custom gifts' stock](rewards.md#custom-gifts-stock).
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
