# Back in stock

Shoppers ask for an email on a sold-out variant's product page, and the Worker sends one once the variant can be
bought online again. The code is `worker/src/restock.ts`; the email itself is a template staff
edit from its card on the Back in stock page (see [the email editor](email-editor.md)).

## Taking requests

The theme's form posts the variant and the shopper's address to `/apps/merchant-kit/restock` on the storefront, which
Shopify passes through the app proxy to the Worker's `/proxy/restock` with a signature naming the shop. The Worker
checks the variant on Shopify and keeps one request per shop, variant and address.

- Asking again while waiting keeps the shopper's place in line. Asking again after an alert puts them back in line.
- One address can ask a few times a minute at one shop (the `SIGNUP_LIMIT` rate limit).
- Requests are taken even while alerts are turned off.
- The form gets a word for each refusal (`invalid-email`, `unknown-variant`, `too-many`, `unavailable`) and words it
  for the shopper.

## Sending

A stock change at any location (the `inventory_levels/update` event, filtered to stock above zero) starts a run for
that item when anyone waits for it. The event reaches the Worker through a queue; see [events](events.md). An hourly
sweep sends anything a failed run left waiting.

A run sends for each variant shoppers can buy online now: an active product on the online store, with stock for sale
at the locations that fulfill online orders, or stock that isn't tracked. A store with a password, such as a
development store, still sends: Shopify gives its products no online store URL, so the email links to the product on
the store's myshopify.com address, behind the password the shoppers who asked already have. Each shop sets:

- **Minimum stock:** the fewest units for sale before alerts go out, so one returned unit doesn't wake the whole list.
- **Alerts per unit:** when set, each round emails that many shoppers per unit for sale, oldest requests first, and
  the next round waits the shop's hours between rounds. Unset, everyone waiting is emailed at once.
- **On or off.** Staff can also send now for one variant, which skips the minimum and the rounds.

Alerts come from the shop's verified domain, or from the app's address until it has one (see [emails](emails.md)).

A run takes its requests in one database statement, so two runs never email the same shopper, and a run that dies
lets go after 15 minutes. Alerts go to Resend in batches, each with an idempotency key from its requests and when
each was made, so a batch a dead run already sent sends nothing new, while a shopper who asks again is emailed again.
When Resend refuses an address for good, that request fails
with Resend's reason and the rest still send; anything that can work later, such as an outage, goes back in line with
the reason kept.

## The Back in stock page

The page in the admin shows how many shoppers wait, have been emailed and failed, and lists the items most shoppers
wait for, with stock for sale online now and the oldest request. **Send now** emails everyone waiting for an item after
staff confirm. Every request is listed, newest first, with how it went; staff search by the start of an address, filter
by status, delete a request, and export them all as CSV. The pacing settings save with the admin's save bar.

## Unsubscribing

Each alert's unsubscribe link goes to `/apps/merchant-kit/unsubscribe` on the shop's own storefront, with the
request's number and a signature instead of the address. Opening it shows a page in the shop's theme that asks
first, so mail scanners that follow links don't unsubscribe anyone. Mail apps' one-click unsubscribe posts to the
same link. Unsubscribing drops every request from that address at that shop.

## Privacy

What stores and shoppers are told is in [the privacy policy](privacy.md).

- **A customer's redaction** drops their requests.
- **A customer's data request** needs only an answer from the app. Staff find what it holds for an address on the
  Back in stock page.
- **A shop's redaction** erases the shop's requests, settings, templates and sending domain, in Resend too.
