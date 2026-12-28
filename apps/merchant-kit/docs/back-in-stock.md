# Back in stock

Shoppers ask for an email on a sold-out variant's product page, and the Worker sends one once the variant can be
bought online again. The code is `worker/src/restock.ts`; the email itself is a template staff
edit from its card on the Back in stock page (see [the email editor](email-editor.md)).

## Navigation

Use the buttons under **Back in stock** to switch between Overview, Waitlists, Requests, Sales and Settings.
When the buttons no longer fit, choose a section from the dropdown. In **Sales**, switch between **Variants**
and **Orders** to see the same sales grouped by product variant or by order.

On narrow screens, open **More actions** in Waitlists or Requests to import or export requests. In a variant
waitlist, the same menu lets you export that list, edit sending rules or view inventory. Select a product or
customer in a table to open its details. Use **Review** to go straight to the proposed round.

Use the previous and next buttons to move through a list. Lists with more than five pages also have a page
picker so you can jump straight to a page. Searching a list starts on the first page of results.

Select an order number in **Sales** to see the matched alert and refunds. Open **How sales are counted**
from the sales summary or an order’s **Attribution** card to review the matching rules.

In **Settings**, select **Add exception** under **Product exceptions** to set a minimum for a variant.
Select **Manage** in **Markets and locations** to change the stock source for a country. **Done** closes
the location editor. Use the Shopify save bar to save your changes.

## Taking requests

The [storefront signup form](restock-storefront.md) posts the product, variant, country and email to the store’s configured proxy path. By default this is `/apps/merchant-kit/restock`, which
Shopify passes through the app proxy to the Worker's `/proxy/restock` with a signature naming the shop. The Worker
checks the variant on Shopify and keeps one request per shop, variant and address.

- Asking again while waiting keeps the shopper's place in line. Asking again after an alert puts them back in line.
- `SIGNUP_LIMIT` allows about five signup attempts per minute for each shop and email address.
  Other shoppers have separate counters. The limit does not cap the size of the waitlist.
- Requests are taken even while alerts are turned off.
- The form gets a word for each refusal (`invalid-email`, `unknown-variant`, `too-many`, `unavailable`) and words it
  for the shopper.

## Store checks

The overview shows the signup form, request collection, sending domain and inventory checks. On mobile, it
shows the first check that needs attention. Select **View** to see all four results.

## Importing requests

Upload a CSV of up to 1,000 requests (2 MB). Map the email, SKU or variant ID, signup date and optional two-letter
country code. Use `YYYY-MM-DD` in the shop’s time zone or an ISO timestamp with an offset. Resolve unmatched rows
and download skipped rows before leaving the preview. Imports stay on hold until staff activate them. Activation
makes them eligible under the current rules and preserves the original order of signup.

## Sending rules

New stores send automatically when one unit is available. The default emails everyone waiting. In **Settings**,
choose automatic sending, review before each round or pause. Saving a change uses the Shopify save bar.
Keep collecting signups in every mode. A stock update starts an automatic review of eligibility. The hourly sweep
checks again. See [events](events.md).

- Check the product is active and published. Apply a minimum to online stock, with optional per-variant overrides.
  Without country assignments the whole waitlist shares online stock. With assignments, each country uses a distinct
  online fulfillment location by its Shopify ID. Renaming it keeps the assignment. Reassign old name-only rules
  in Settings. Incomplete or missing levels and unmapped countries hold delivery. A shared location cannot
  be assigned twice. The signup and delivery checks read every inventory page for a mapped location.
- All countries share online stock by default. To split inventory by country, open **Settings**, expand
  **Markets and locations**, and choose **Allow location access**. Shopify asks for the optional
  `read_locations` scope. Without it, existing mappings stay on hold. Unmapped shops can still use shared stock.
- Choose everyone waiting or a number of customers per unit. Round down and take the oldest requests first.
  For 400 requests and 1.5 customers per unit, 25 units qualify 37 people, 50 qualify 75 and 100 qualify 150.
  Alerts never reserve stock. Untracked inventory requires an explicit recipient limit.
- In review mode, inspect the recipients and optionally set a limit for this round. Approval checks stock and
  recipients again. Each round covers up to 1,000 requests in groups of 50. Automatic sending to everyone continues on later
  stock checks until the eligible queue is empty. Each minute, the Worker can process one more group
  for each of up to ten ready rounds across shops. A new stock event or the hourly check can start
  the next round. The [email delivery allowance](emails.md#delivery-safety-and-recovery) applies separately.
  The scheduled queue worker checks the
  remaining groups against current stock and rules. If availability falls below the approved total, a recipient
  leaves or the rules change, the Worker pauses. It never substitutes another shopper in an approved round.
  With automatic sending to everyone, a sellout leaves unsent shoppers on the list for the next restock.
  If staff pause a round, the next automatic round waits for the configured interval from the last group.
  To stop sending indefinitely, choose **Pause alerts** in Settings.
- A provider submission is separate from delivery. A rejected address can fail individually. The Worker holds
  uncertain submissions until a signed receipt arrives. **Round details** separates unconfirmed attempts from
  unsent requests. A bounce has its own count. If the provider can’t confirm a send, open **Round details**,
  choose **Review unconfirmed emails** and check the addresses with the provider. **Close without resending**
  closes only those attempts. Other customers keep their place. Closing an attempt never counts as a delivery.
- Store checks read product templates, section support, sending domain and inventory. Use the storefront test to confirm a submission. The last ten results
  stay with the shop. Check the form on a sold-out variant to confirm how the live theme displays it.

### Recovery after an interrupted send

The Worker claims only the approved requests for the current group. If the provider rejects a batch
because of an invalid address, the Worker tries the addresses individually. A temporary refusal leaves
the affected requests waiting. An unknown result keeps the claims on hold.

If the Worker stops after the provider accepts a group, a scheduled check moves a send stuck for over
15 minutes to **Delivery status unknown**. Recovery matches stored receipts to the store, request and
signup time. A signed event can supply a missing receipt. Until each claim is accounted for, another
inventory update cannot send the group again. Recovery closes a fully submitted round and pauses an
incomplete one for a fresh stock check.

`worker/src/restockRounds.ts` defines eligibility, approval, retry and progress rules. The Worker in
`worker/src/restock.ts` applies them with conditional database writes and calls the email provider.

## Email and delivery tracking

The default and monochrome Fencing Club templates use the variant photo, then the product photo, and omit the image
if neither is available. The [email identity](emails.md) for a shop selects the header, address, contact and
policy links. Existing custom templates stay in place.
Preview the new default in the [email editor](email-editor.md) before resetting a saved customization.
Alerts use the verified shop domain when available. See [emails](emails.md).

The production Worker uses `RESTOCK_DELIVERY_EVENTS=enabled` to register its own `/webhooks/resend` endpoint
for sent, delivered, bounced and failed events. It renews the signing secret in the private token store hourly.
An explicit `RESEND_WEBHOOK_SECRET` overrides automatic setup. If an existing subscription is disabled or
incomplete, correct it in Resend. The Worker leaves other subscriptions alone. Each submission carries an opaque
round ID and request number so a signed receipt can resolve a lost response. Sales requires delivery evidence.

## Sales after alerts

Sales matches paid Shopify orders to the latest confirmed delivery to the same email address for the exact
variant up to seven days before the order. This measures purchases after an alert and cannot prove the alert
caused a purchase. Test orders, cancellations, bounces and unrelated products are excluded. The report uses the
shop’s time zone and currency. Current quantities and discounted pre-tax line totals reflect refunds against the
original order date. Shipping and tax are excluded. Orders are read on demand with the staff member’s permissions.
Removing requests also removes their delivery records and can change historical matches.

## Unsubscribing

Each alert links to `/apps/merchant-kit/unsubscribe` on the shop’s storefront with a signed request ID.
Opening the link asks for confirmation. A mail scanner opening the page cannot stop alerts. A confirmation or
one-click mail client POST removes all current restock requests for that address at this shop. Customers can
sign up again. Order emails and newsletter preferences are unaffected.

## Privacy

What stores and shoppers are told is in [the privacy policy](privacy.md).

- **A customer's redaction** drops their requests.
- **A customer's data request** needs only an answer from the app. Staff find what it holds for an address on the
  Back in stock page.
- **A shop's redaction** erases the shop's requests, settings, templates and sending domain, in Resend too.

## Access and coverage

Staff need online product, inventory and order access. Export, deletion, import, review and sending also
require the owner or staff with order editing access. Changing mapped rules requires location access.
Waitlists page 20 variants at a time. Product searches use Shopify’s catalog and match IDs to this shop’s
waiting requests. Market filters apply to the whole list. The live stock status filter applies to the current
page. Exports read 100 requests at a time. Sales match complete order pages and exclude incomplete evidence
instead of reporting an estimated total. Shopify pricing uses the shopper’s country when provided.
The alert omits a price if the country price can’t be verified.

A scheduled check covers connected shops with active rules or waiting requests. Healthy setups are checked
daily. Incomplete setups are checked hourly. Store checks distinguish an app sender, a verified sending
domain, delivery tracking and proof of a successful signup.

The hourly safety sweep rotates through 20 waiting variants per shop per visit. Automatic sends claim up to
1,000 eligible requests per round and submit groups of 50 after a stock recheck. Another sweep picks up
remaining demand. A checkout can exhaust stock before later groups go out. Delivery evidence covers 39 days.
Activity, Sales and Summary use the same 5,000 most recent receipts per shop. The message ID breaks ties
when a batch shares one submission time. Reports with more receipts in that window withhold attribution
until coverage is complete.
