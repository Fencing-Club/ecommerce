# The vacation email

The Worker reads the store's saved schedule and the order's eligibility from Shopify on an
`orders/create` event. It checks again with the recipient details before sending. It uses the order's presentment
currency. Only orders meeting all of these conditions receive the update.

- The shop accepts orders and enabled the email. Both placement and processing fall within the same active vacation
  in the shop's time zone. The dispatch date agrees with known closures and shipping weekdays.
- The order came from the web, requires shipping, remains unfulfilled and has an email address.
- It is neither a test nor cancelled. One active shipping line identifies shipping or a shipped pickup-point parcel.
  Local delivery, store pickup, POS, multiple lines and unknown classifications are excluded. A shipping line cannot
  prove the warehouse of origin. Verify native promises for each location before using the store-wide schedule.

It comes from the store's verified domain, or the app's address until the store has one; see [emails](emails.md).
`sendVacationEmail` in `worker/src/vacation.ts` decides and sends. Orders placed before the store connected to the
Worker, by opening any Merchant Kit page, get no email. The email's idempotency key is the order's ID, so an event
that comes again within a day sends nothing new. The Worker also checks retained order receipts before reading
customer details. It checks the schedule again with the order details, including a switch to paused orders. An address Resend refuses drops the email; any other failure leaves
the event in the queue, to be tried again.

## The emails sent

Each email Resend takes is kept for the Vacation page, so staff can see which orders got one. Only the order's ID, its
name, such as `#1001`, and when the email went out are kept, under the vacation's first day: never the customer's name
or address. A repeated event keeps the first time. The tables are `vacations` and `vacation_emails`; see
[the database](database.md).

- **The page:** while away and after, a vacation that kept taking orders shows how many emails went out, and lists
  them newest first, 25 at a time, each linked to its order in the admin, at its time in the store's time zone.
  `VacationEmails` in `admin/src/vacation/` draws it from the Worker's `GET /api/vacation/emails?startsOn=&page=`. The Worker requires online order access for that shop.
  Sent means the provider accepted the message. A temporary failure can be retried without reloading the schedule.
- **Retention.** Later schedules preserve earlier receipts for duplicate detection. Customer redaction drops
  the named orders and shop redaction drops all receipts for that shop.

## The template

The email comes from the store's own template or the app's default, `worker/src/templates/vacation.ts`. Its card on
the Vacation page, under the email switch, opens the shared email editor at `/emails/vacation`; see
[the email editor](email-editor.md). The preview offers two made-up orders, with and without a first name, and the
store's five latest orders, each with the store's vacation dates, or dates a week out when it has none
(`vacationEmail` in `worker/src/vacation.ts`). Every template must link to `order.order_status_url`. Its values:

| Value | Holds |
| --- | --- |
| `shop.name`, `shop.url`, `shop.email` | The store's name, address and public reply address. The email field is blank if the store has no reply address or public contact. |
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
