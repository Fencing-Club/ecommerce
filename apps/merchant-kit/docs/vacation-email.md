# The vacation email

When the store keeps taking orders while it's away, each order that has something to ship gets an email saying when it
ships. Shopify tells the sync Worker about every new order through the `orders/create` event, which carries only the
order's ID (see [the sync Worker](sync-worker.md)). The Worker first reads the store's vacation, its time zone and when
the order was placed, and reads the order's email address, name and total only when the store was away that day. It
emails the order when:

- the store has the email turned on,
- the order was placed on a day away, in the store's time zone,
- it has an email address, and
- something in it needs shipping.

It comes from the store's verified domain, or the app's address until the store has one; see [emails](emails.md).
`sendVacationEmail` in `worker/src/vacation.ts` decides and sends. Orders placed before the store connected to the
Worker, by opening any Merchant Kit page, get no email. The email's idempotency key is the order's ID, so an event
that comes again within a day sends nothing new. An address Resend refuses drops the email; any other failure leaves
the event in the queue, to be tried again.

## The emails sent

Each email Resend takes is kept for the Vacation page, so staff can see which orders got one. Only the order's ID, its
name, such as `#1001`, and when the email went out are kept, under the vacation's first day: never the customer's name
or address. A repeated event keeps the first time. The tables are `vacations` and `vacation_emails`; see
[the database](database.md).

- **The page:** while away and after, a vacation that kept taking orders shows how many emails went out, and lists
  them newest first, 25 at a time, each linked to its order in the admin, at its time in the store's time zone.
  `VacationEmails` in `admin/src/vacation/` draws it from the Worker's `GET /api/vacation/emails?startsOn=&page=`.
- **How long:** a shop keeps only its latest vacation's emails. The next vacation's first email deletes the ones
  before. `customers/redact` drops the orders it names, and `shop/redact` drops them all.

## The template

The email comes from the store's own template or the app's default, `worker/src/templates/vacation.ts`. Its card on
the Vacation page, under the email switch, opens the shared email editor at `/emails/vacation`; see
[the email editor](email-editor.md). The preview offers two made-up orders, with and without a first name, and the
store's five latest orders, each with the store's vacation dates, or dates a week out when it has none
(`vacationEmail` in `worker/src/vacation.ts`). Every template must link to `order.order_status_url`. Its values:

| Value | Holds |
| --- | --- |
| `shop.name`, `shop.url`, `shop.email` | The store's name, address and customer contact email, or its own email when it has none. |
| `order.name` | The order's name, such as `#1001`. |
| `order.order_status_url` | The order's status page. Required, as a link. |
| `order.total_price` | The total in cents, in the currency the customer paid in; `{{ order.total_price \| money }}` formats it. |
| `order.item_count` | How many items were ordered, counting quantities. |
| `customer.first_name` | The first name on the order's billing or shipping address, or blank. |
| `vacation.starts_on`, `vacation.ends_on`, `vacation.ships_on` | The dates, as `YYYY-MM-DD`; `{{ vacation.ships_on \| date: "%B %-d" }}` reads "January 6". |

## Permissions

`read_orders` for the order topic, plus protected customer data: level 1, and all four fields at level 2. The email
reads the customer's email and first name. It reads no phone number or address, but Shopify gives an app the order's
`statusPageUrl`, the order status link every template needs, only once it has the phone and address fields too. It's
requested in the Dev Dashboard under **Settings > Protected customer data access**.
