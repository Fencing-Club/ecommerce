# Vacation mode

While the store is away, nothing it shows should promise a date it can't meet. Staff set the days they're away and the
day orders ship again on the **Vacation** page, under **Apps > Merchant Kit** in the admin's sidebar. From the first day
away through the last:

- **Checkout** adds the ship date to each shipping option: "USPS Ground Advantage, ships Jan 6". Prices stay the
  carrier's.
- **Every order** that has something to ship gets an email saying when it ships, from a template each store can edit.

Outside those days, neither does anything.

## The dates

| Field | Means |
| --- | --- |
| First day away | The first day orders wait for the store. |
| Last day away | The last day orders wait. It can be the first day too. |
| Orders ship on | The day orders placed while away ship. It must be after the last day away. |

Each is a calendar date in the store's time zone (**Settings > General**). The page saves them as JSON in the app-owned
shop metafield `$app:vacation`, declared in `shopify.app.toml`:

```json
{ "startsOn": "2026-12-24", "endsOn": "2027-01-04", "shipsOn": "2027-01-06" }
```

`shared/vacation.ts` reads and checks it for every part. Storefront access is `public_read`, so a theme can read it as
`shop.metafields['app--<app ID>'].vacation` to show a notice or count shipping estimates from the ship date. Our themes
don't yet.

**Turn off vacation** deletes the metafield. A vacation that has ended can stay; it does nothing.

## Checkout

Fencing Club uses calculated carrier rates, whose transit times the app can't change, and Shopify lets only approved
delivery promise partners set the fulfillment delay that would push checkout's dates back. So the app renames the
options instead, and staff turn delivery dates off while they're away.

- **The function:** `extensions/vacation-delivery` is a delivery customization function. It reads the shop metafield and
  the store's local date, and while the store is away renames every option that ships a parcel (shipping and pickup
  points). Store pickup and local delivery stay as they are. Checkout puts the carrier's name in front of the new
  name. Functions have no `Intl`, so the date reads in English, such as "Jan 6".
- **Turning it on:** saving the dates creates the store's **Vacation ship dates** delivery customization (**Settings >
  Shipping and delivery > Delivery customizations**), and turns it back on if staff turned it off. It stays on after
  the vacation, doing nothing. While a vacation is set and it's off, the page says so with **Turn on**.
- **Delivery dates:** when checkout shows delivery dates (**Settings > Shipping and delivery > Delivery dates**), it
  doesn't count the days away. The Admin API can read that setting but not change it, so while a vacation is set and
  they're on, the page asks staff to turn them off and links to the setting. Staff turn them back on when they return.

## The vacation email

Shopify sends the sync Worker the `orders/create` webhook for every order (see [the sync Worker](sync-worker.md)). The
Worker reads the store's vacation and time zone with the store's token, and emails the order when:

- it was placed on a day away, in the store's time zone,
- it has an email address, and
- at least one of its items needs shipping.

Orders placed before the store connected to the Worker, by opening any Merchant Kit page, get no email. A webhook
Shopify sends again emails once.

The email comes from the store's template, or the app's default, `worker/src/templates/vacation.ts`, which follows the
vacation delay design in `fc-templates` without any one store's wording. Its values:

| Value | Holds |
| --- | --- |
| `order.name` | The order's name, such as `#1001`. |
| `order.order_status_url` | The order's status page. |
| `order.total_price` | The total in cents; `{{ order.total_price \| money }}` formats it in the order's currency. |
| `order.item_count` | How many items, counting quantities. |
| `customer.first_name` | The customer's first name, or blank. |
| `vacation.starts_on`, `vacation.ends_on`, `vacation.ships_on` | The dates, as `YYYY-MM-DD`; `{{ vacation.ships_on \| date: "%B %-d" }}` reads "January 6". |

## Permissions

`read_orders` for the webhook, plus protected customer data: level 1, and the email and name fields at level 2. It's
requested in the Dev Dashboard under **Settings > Protected customer data access**. `read_shipping` reads the delivery
dates setting, and `write_delivery_customizations` creates the delivery customization.
