# The vacation email

When the store keeps taking orders while it's away, each order that has something to ship gets an email saying when it
ships. Shopify tells the sync Worker about every new order through the `orders/create` topic (see
[the sync Worker](sync-worker.md)). The Worker reads the store's vacation and time zone with the store's token, and
emails the order when:

- the store has the email turned on,
- the order was placed on a day away, in the store's time zone,
- it has an email address, and
- at least one of its items needs shipping.

`vacationEmailFor` in `worker/src/vacation.ts` makes that decision. Orders placed before the store connected to the
Worker, by opening any Merchant Kit page, get no email. An order Shopify reports twice is emailed once.

## The template

The email comes from the store's own template or the app's default, `worker/src/templates/vacation.ts`. Its card on
the Vacation page, under the email switch, opens the shared email editor at `/emails/vacation`; see
[the email editor](email-editor.md). The preview offers two made-up orders, with and without a first name, and the
store's five latest orders, each with the store's vacation dates, or dates a week out when it has none
(`vacationEmail` in `worker/src/vacation.ts`). Every template must link to `order.order_status_url`. Its values:

| Value | Holds |
| --- | --- |
| `shop.name`, `shop.url`, `shop.email` | The store's name, address and contact email. |
| `order.name` | The order's name, such as `#1001`. |
| `order.order_status_url` | The order's status page. Required, as a link. |
| `order.total_price` | The total in cents; `{{ order.total_price \| money }}` formats it in the order's currency. |
| `order.item_count` | How many items, counting quantities. |
| `customer.first_name` | The customer's first name, or blank. A recent order's preview takes it from the order's billing or shipping address. |
| `vacation.starts_on`, `vacation.ends_on`, `vacation.ships_on` | The dates, as `YYYY-MM-DD`; `{{ vacation.ships_on \| date: "%B %-d" }}` reads "January 6". |

## Permissions

`read_orders` for the order topic, plus protected customer data: level 1, and the email and name fields at level 2.
It's requested in the Dev Dashboard under **Settings > Protected customer data access**.
