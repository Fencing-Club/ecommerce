# Store facts

Search engines want to know a store's return policy, how its orders ship, when it's closed and how to reach it.
Liquid can read some of that from Shopify, such as the store's name, logo, social links, email, phone, address and
policy pages, but not the rest. Store facts hold the rest, in the app-owned shop metafield `$app:store_facts`, as JSON.
The [structured data embed](structured-data.md) reads them, and so can any theme.

## Where each fact comes from

- **From Shopify, through the Admin API:** shipping zones and eligible rates from Markets or delivery profiles, the
  fulfillment time under Shipping and delivery's delivery estimates, and the coordinates of the store address.
  Liquid can't read these, so [the sync](#keeping-them-in-step) copies them in.
- **From staff, on the Structured data page:** the return policy, the order cutoff and shipping days, how many business
  days each zone's cheapest rate takes to arrive, holidays and closures, support hours, other contacts, and visiting
  hours. Shopify has no API for its own return rules, so the page asks for them and says to keep them the same.
- **Read by Liquid:** live brand assets and policy links. Publish the reviewed contact details only while
  the approved store identity still matches.

## The shape

`shared/storeFacts.ts` defines it, with a type and a comment for every field, and `parseStoreFacts` reads it.

```jsonc
{
  "version": 1,
  "returns": {
    "window": "days", "days": 30, "countries": ["US", "CA"], "methods": ["mail"],
    "fee": "flat", "flatFee": { "amount": "7.50", "currencyCode": "USD" }, "defectsFree": true,
    "restockingPercent": 10, "label": "print", "conditions": ["new"], "refunds": ["full", "exchange"]
  },
  "shipping": {
    "cutoff": "13:00", "days": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], "fulfillmentDays": 2,
    "zones": [{
      "id": "gid://shopify/DeliveryZone/1", "name": "Domestic", "countries": ["US"],
      "rates": [
        { "amount": "8.0", "currencyCode": "USD" }
      ],
      "checkoutRates": false, "transit": { "min": 2, "max": 5 }
    }]
  },
  "closures": [{ "name": "Christmas", "startsOn": "2026-12-24", "endsOn": "2026-12-26", "shipsOn": "2026-12-28" }],
  "supportHours": [{ "day": "Monday", "opens": "09:00", "closes": "17:00" }],
  "contacts": [{ "type": "sales", "name": "Club orders", "email": "clubs@example.com" }],
  "hours": [{ "day": "Saturday", "opens": "10:00", "closes": "16:00" }],
  "location": { "latitude": 47.75, "longitude": -122.16 }
}
```

- **Missing means unknown.** A group or field that's missing is left out of the markup, never guessed.
- **Times and dates** are in the shop's time zone: times as 24-hour `HH:MM`, dates as `YYYY-MM-DD`.
- **Publication** records the reviewed public identity, time zone and verification date. The Worker compares the
  submitted review to fresh Shopify data and keeps the metafield digest check. An edit without confirmation or a
  later change to those facts withdraws publication. The underlying saved settings remain available.
- **Rates** preserve inclusive order bounds, package weight in kilograms or pounds, currency and transit time.
  An option's free threshold splits its range at the currency's smallest unit. Only the cheapest rate with the
  same conditions is retained. Carrier quotes, Rewards options and unverified delivery customizations stay out.
  Verified zero prices, ranges and regions require a fresh sync and review. An earlier draft alone cannot enable them.
  The embed stops advertising stale shipping after two days.
- **Store-wide coverage** is limited to rates supported by every profile and location group for the same destination.
  In Markets, only direct active regional settings with an unrestricted product group and every stocked online
  fulfillment location qualify. Liquid matches the market ID, country and presentment currency. Unassigned legacy
  services do not count until they stock something. The app stores no location IDs or addresses for this check.
  Missing or truncated coverage stays out. Unsupported subdivisions never expand to a whole country.
- **Product shipping** uses `shipping.productRates` for destinations without a common price. The app reads
  [profile membership](https://shopify.dev/docs/api/admin-graphql/latest/objects/DeliveryProfileItem)
  with product access. Each variant must have an explicit profile and a fixed national price across its location
  groups. Compatible themes link the price directly to that variant's physical offer in the current country and
  currency. Profiles with selling plans, anonymous offers and unassigned variants get no such price. A change requires
  review. The app omits the whole index above 12 membership requests, 1,000 variants or 48,000 encoded bytes.
- **Large markets** can span multiple pages of origins and price or weight tiers. Each continuation must match
  the option and market version. A carrier's checkout quote or free shipping threshold alone cannot establish
  a fixed price. Independent verified rates in the same market remain eligible.
- **Closures** run from `startsOn` through `endsOn`. Orders placed then ship on `shipsOn`, or take the usual
  fulfillment time once the closure ends. A [vacation](vacation.md) in `$app:vacation` delays dispatch only.
- **Hours:** an empty `supportHours` means the store's email and phone are answered any time. An empty `hours` means
  there's nowhere to visit, and the markup keeps the store address private.
- **Contacts** are teams besides the store's own email and phone. Their phones are E.164, such as `+14255550100`.

## Versions

Other stores' themes rely on this shape, so `version` names it. Adding an optional field keeps the version. Renaming
or removing a field, or changing what one means, makes a new version, and readers leave out a version they don't know.

## Reading them in a theme

Liquid reads the metafield whatever its storefront access, through the app's full namespace:

```liquid
{%- assign facts = shop.metafields['app--459324915713'].store_facts.value -%}
{%- assign identity = facts.publication.identity -%}
{%- if facts.version == 1 and identity.name == shop.name and identity.url == shop.url and facts.returns.countries.size > 0 -%}
  {{ facts.returns.days }}
{%- endif -%}
```

The embed itself uses `shop.metafields['$app']`, which works only inside the app's own extensions.

## Keeping them in step

`syncStoreFacts` in `shared/storeFactsSync.ts` reads Shopify's values, keeps what staff entered (a zone keeps its
transit time by Shopify's zone ID), and writes the metafield only when it changed. The Structured data page runs it
when it opens and when it saves. [The sync Worker](sync-worker.md) checks again each day. A change in Shopify
can require a new review before publication. Search engines choose when to crawl or display the result.
Reading shipping settings needs the `read_shipping` scope. Market-driven stores can grant optional
`read_markets` and `read_locations` access in Structured data under Shipping. Missing access keeps prices
out of the markup. Recheck settings and review the proposed rates before publishing.

## Concurrent updates

The Worker validates the submitted facts and the original version on save. It exchanges the signed session token
for an online token for this request only, so Shopify applies the staff member’s permissions. Saving a draft
requires shipping access. Confirming publication also requires Themes access for the storefront sample. The original must
still match the shop’s saved value. Both manual and scheduled writes use Shopify’s compare digest, including null
on create. Incomplete delivery results and unsupported saved facts stop a write. A retry that already matches
does nothing. After a conflict, copy unsaved changes, discard to reload and review the new values before editing.
