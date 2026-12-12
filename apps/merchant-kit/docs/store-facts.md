# Store facts

Search engines want to know a store's return policy, how its orders ship, when it's closed and how to reach it.
Liquid can read some of that from Shopify, such as the store's name, logo, social links, email, phone, address and
policy pages, but not the rest. Store facts hold the rest, in the app-owned shop metafield `$app:store_facts`, as JSON.
The [structured data embed](structured-data.md) reads them, and so can any theme.

## Where each fact comes from

- **From Shopify, through the Admin API:** the shipping zones and flat rates of the general shipping profile, the
  fulfillment time under Shipping and delivery's delivery estimates, and the coordinates of the store address.
  Liquid can't read these, so [the sync](#keeping-them-in-step) copies them in.
- **From staff, on the Structured data page:** the return policy, the order cutoff and shipping days, how many business
  days each zone's cheapest rate takes to arrive, holidays and closures, support hours, other contacts, and visiting
  hours. Shopify has no API for its own return rules, so the page asks for them and says to keep them the same.
- **Left to Liquid:** anything Liquid reads itself isn't copied, so a change in Shopify's settings reaches the
  storefront at once.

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
        { "amount": "8.0", "currencyCode": "USD", "maxOrder": { "amount": "74.99", "currencyCode": "USD" } },
        { "amount": "0.0", "currencyCode": "USD", "minOrder": { "amount": "75.0", "currencyCode": "USD" } }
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
- **Rates** are each zone's cheapest flat rate for each range of order totals, which is what search results show as
  standard shipping. `checkoutRates` says the zone also has rates worked out at checkout, by a carrier or from the
  order's weight; those depend on the order, so they aren't listed. The rest-of-the-world zone is left out, as search engines would read it as every country.
- **Closures** run from `startsOn` through `endsOn`. Orders placed then ship on `shipsOn`, or take the usual
  fulfillment time once the closure ends. A [vacation](vacation.md) in `$app:vacation` counts as one more closure.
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
{%- if facts.version == 1 and facts.returns -%}
  {{ facts.returns.days }}
{%- endif -%}
```

The embed itself uses `shop.metafields['$app']`, which works only inside the app's own extensions.

## Keeping them in step

`syncStoreFacts` in `shared/storeFactsSync.ts` reads Shopify's values, keeps what staff entered (a zone keeps its
transit time by Shopify's zone ID), and writes the metafield only when it changed. The Structured data page runs it
when it opens and when it saves, and [the sync Worker](sync-worker.md) once a day, so a change to shipping in
Shopify reaches search engines within a day. It needs the `read_shipping` scope.
