# Order Merge

Open Order Merge in Merchant Kit or select 2–20 purchases in Shopify Orders and choose **Actions → Merge orders → Review selected orders**. Opening a review leaves orders unchanged. This free feature holds the original purchases and creates one full-value Shopify test order for shipping. It copies the original variants, quantities, unit prices and taxes. Merchant Kit bypasses inventory and creates no payment transaction. Each line carries its original line ID. Payments, sales and inventory commitments remain on the originals.

## Shipping order value

Shopify accepts one discount code on a new order. Merchant Kit combines the merchandise discounts into one fixed amount. Shopify can allocate that amount differently across lines. Shipping uses the discounted charges and taxes that will remain after the approved shipping refund. The copy reflects the plan at creation. Later returns and refund adjustments belong to the original orders.

Shopify may show the shipping order as paid with an outstanding balance. Never collect that balance. A simulated sale clears it but duplicates the receipt for integrations that read transactions. Use the original orders for payment reconciliation.

## Setup

Suggestions shows four setup steps until access and verification are complete. Choose **Check access** to review permissions. Once Shopify grants access, you can review suggestions while you finish setup. A single location on open orders appears automatically. If there are several, choose a warehouse to verify. Orders keep their Shopify fulfillment assignments.

Choose **Check setup** to verify holds, combined labels and other merge apps. Choose **Review** beside **Check reporting and returns** to confirm how connected apps handle sales and restocks. Save your checks. When setup is complete, the checklist disappears and **Check setup** moves to the Suggestions page header.

The owner grants customer, location and merchant-managed fulfillment access. Shopify approval may be necessary for protected customer data. Order Merge reads the last 60 days of orders. Confirm that other merging automation is off, the warehouse respects holds, the shipper can create a combined label and reporting and returns use the originals. Use Settings to set optional age limits, rules, tags, notes, refunds and notifications. Select **Customer emails** to open the shared template editor. The default checks the store’s public brand for a logo and accessible colors. Merchant Kit email settings take priority. If the brand is unavailable, the email uses a text store name and neutral colors. A saved custom template stays unchanged until reset.

**Warehouse and integrations** lists active Shopify locations that fulfill online orders and use manual fulfillment. Choose one warehouse, check hold behavior, label support, other merge apps and reporting, then enter the reference for your test. Changing warehouses clears the checks. Only orders routed to the verified location can merge. Merchant Kit checks Shopify’s assignment and activity. Confirm picking and labels in external tools separately.

## Order eligibility

In All orders, select **Why excluded?** beside a locked order to see the reasons. Select an order number to open its original Shopify order. The link uses the Shopify order ID even when the store uses custom order numbers.

Order age can be entered in hours or days. Search can surface related accounts by name, email, matching tag prefix or address. Standard comparison recognizes common street abbreviations. Discovery never relaxes the exact merge checks. Choose which existing tags to copy in **Tags and notes**. Excluding a tag leaves it on the original.

## Review and packing

Each filter group shows the orders that matched each condition. A near match identifies the customer, address, delivery or currency fields that differ. If an order changes during confirmation, review the new details and confirm again. When the group itself changes, return to the list and select it again. Bulk results identify groups ready to pack separately from those needing review.

New shipments store a separate digest for each comparison field. A packing alert can name changed fields on each purchase without saving a second copy of the address. Check **Shipment recovery** for each recorded hold and tracking result. If permissions lapse, **Settings** > **Access** lists unresolved purchases and exports the last known details. Restore permissions and check Shopify before releasing any hold.

Paid, unfulfilled domestic purchases can qualify across sales channels, including orders created from drafts. The merchant must handle fulfillment. Amazon imports need the `FBM` tag. An `FBA` tag or an external fulfillment service blocks the order, even when the warehouse matches. Check the channel’s shipping and tracking requirements before combining orders.

The customer, recipient, address including apartment, currency, location and service must match. Local delivery, pickup, missing routing, unsupported lines and prior fulfillment activity block the merge. Exclusions take priority. Refresh changed orders and review the entire group again. Dismiss applies to that set of orders. Check the warehouse before confirming. The app limits one review to 20 orders and reads successive pages of open orders. A repeated or missing cursor stops the scan and blocks automatic merges. Scheduled checks recheck group membership before starting a merge. The Shopify order action can still review a specific selection.

## Shipping results

For each completed shipment with tracking on every original, subtract the number of distinct tracking numbers from the number of original purchases. This estimates parcels avoided assuming one parcel per original. Suggestions covers the last 30 days. History uses the selected filters and reports confirmed refunds separately.

Estimated savings multiply parcels avoided by the current cost per parcel. The average refreshes when you open or refresh orders and when a merge or undo changes which orders qualify. The default is the average positive shipping charge after discounts and refunds on up to 200 recent unmerged purchases. The app checks up to 2,500 accessible orders, newest first, excluding canceled orders, tests, known merged orders and their identifiable originals. Settings shows the sample size. This uses customer charges and can differ from the carrier’s price. Merchant Kit never requests external quotes or buys labels.

In **Settings → History and reporting**, enter your average label cost in store currency and save to override the average. Zero is a valid cost. Choose **Use average** or clear the field and save to go back. Changing the cost updates the estimate for past shipments too. When neither value is available, History shows the number of original orders shipped instead.

Select **Open merged order**. Buy one shipping label and fulfill the merged order in Shopify. Merchant Kit checks every minute, even when automatic merging is off. Select **Check fulfillment** for an immediate check. A successful Shopify fulfillment with tracking triggers synchronization. This can happen at label purchase, before physical handoff. Keep the shipping order free of customer email and use the notification settings on the originals.

Each original must ship in full under one tracking number. Separate purchases can ship on different tracking numbers. Missing tracking, ambiguous lines or a split within one purchase require review. Merchant Kit releases only its own holds and copies tracking to the corresponding paid orders. A lost creation response triggers a lookup by the unique merge tag and source identifier. Never create a replacement while the outcome is unknown.

Before undoing, stop picking and void any label. Undo cancels the unfulfilled shipping order without restocking or refunding, then waits for Shopify to confirm cancellation before releasing the originals. Never undo after fulfillment.

In **Settings → Shipping refunds**, choose how to handle the shipping customers already paid. The example updates as you change the policy, fee or approval limit. The amounts in the example are illustrative and use your store currency.

- **Keep all shipping charges** is the default. No money moves.
- **Refund duplicate shipping** keeps the highest original shipping charge. Ties keep the earliest order’s charge. Review merges above the automatic refund limit before merging.
- **Refund based on actual shipping cost** uses the purchased labels and one optional handling fee. The owner reviews refunds above the limit after fulfillment.

The app verifies tracking on all original orders and checks the amount against Shopify’s suggested refund before refunding an original payment. Reconcile mixed tenders, partial shipping taxes, existing adjustments and uncertain results in Shopify. Find a return checks remaining quantities when Shopify grants access and links each item to the paid order for Shopify’s native return and restock process. Verify unavailable quantities there.

### Refund the difference using label costs

In **Settings → Shipping refunds**, choose **Refund based on actual shipping cost**. Order Merge subtracts the purchased labels and one optional handling fee from the original shipping charges. For example, $20 paid less a $12 label and a $1 fee leaves a $7 refund. Customers never pay a shortfall. The average label cost in reporting has no effect on refunds.

After tracking sync, Order Merge matches each active Shopify Shipping label to the merged order, fulfillment and tracking number. It checks the purchase event for the price and uses Shopify’s shipping label report when the timeline price is unavailable. If only the order and label count match, the owner must review the labels and approve any refund, even below the automatic limit. [Shopify’s label reports](https://help.shopify.com/en/manual/reports-and-analytics/shopify-reports/report-types/default-reports/order-reports#shipping-labels-reports) can take 24 hours and exclude later carrier adjustments. Missing prices retry for up to a day. Conflicting labels, voids, unverified amounts and partial tax adjustments need review. A later label void cannot reverse an issued refund.

Set the automatic limit per shipment. Zero requires owner approval for every positive label refund. Bulk merges always require individual approval for label refunds and skip customer emails. In **History**, review the amount on each original order. Approve the total or choose **Handle in Shopify** to stop automatic payment. Rechecking never approves an amount over the limit.

## Shipment alerts

Merchant Kit checks the original orders while it waits for tracking. If an order changes, loses its hold or moves to another warehouse, stop packing. Check the linked orders and use **Recheck shipment**. If nothing shipped, void any label before undoing a merge. After a void, Shopify can mark the merged order unfulfilled. A replacement fulfillment with new tracking can sync if the originals are still held. If tracking already reached the originals, compare both timelines before sending another parcel.

Only the store owner can select **Handle in Shopify** for a disputed shipping refund. Check the original payment timeline first. Confirming the handoff stops Merchant Kit from attempting that adjustment. It sends no money and adds nothing to confirmed shipping refunds. A pending gateway transaction can still settle. Recheck a newly confirmed refund before issuing anything manually.

The store owner can turn on **Staff alerts** in Settings after verifying the sending domain. All three options start off. Enter one operations address and select failures and stuck holds, individual successful merges or the weekly summary. The worker checks for problems every minute, including when automatic merging is paused. On Mondays at 9 am in store time, the summary counts the previous calendar week’s merges since alerts were enabled or last changed. Changing the recipient starts a new delivery window. Individual alerts expire after 23 hours. Staff alerts use a separate sending limit and never include customer names or addresses.

## Customer emails

**Delivery history** shows up to 12 attempts per category from the last 30 days. The owner can switch to test messages or check staff submissions under **Staff alerts**. Submitted means the provider accepted the request. Delivered requires a signed provider receipt. A bounce or failure takes precedence over a late delivery receipt. The log excludes message content and addresses. It can take a moment for updates to appear.

The default template shows whether its logo and colors came from saved settings or the store. Missing assets, an unavailable storefront or low contrast can trigger a fallback. Confirm **Reset to default** to change the draft, then save or undo the replacement.

In **Customer emails**, open **Edit email** and select **Choose template**. Preview the branded message, a shorter confirmation or guidance on returns and refunds. **Use template** replaces the draft. **Undo replacement** brings back the previous draft until you save. All three versions link each original order number to its own Shopify status page. They leave the shipping order out of the customer message. The confirmation goes out before any shipping refund. Turn on **Refund receipt** separately with a verified sender to email the customer after Shopify confirms a refund. The receipt shows the amount for each refunded purchase and the total in store currency. It excludes manual adjustments and the merged shipping order. A delivery failure never retries a refund.

The combined shipment email uses one delivery key per merge. For a failed delivery, **Retry email** is available during the first 23 hours while the shipment is ready to pack. After that, check delivery before contacting the customer.

## Resolving shipment alerts

To catch missed events, the scheduler claims up to eight recently completed shipments per minute across all stores, oldest check first. A shipment becomes due after 15 minutes during the first day, then every six hours through day seven, measured from the last shipment update. Checks continue in review mode. A background check reads Shopify and can flag a mismatch. It never purchases labels, rewrites tracking, issues refunds or changes inventory. A warning excludes the shipment from parcel savings. Confirmed refunds stay visible. Older shipments still support the manual check.

Order Merge checks for changes every minute while the page is visible and when staff return to it. **Review shipment** opens the affected orders. A staff alert appears for an interrupted reservation, a failed message, a refund conflict or a fulfillment that needs attention. On an interrupted merge, use **Check holds and merged order** before packing. The app looks for the existing shipping order before creating one.

The worker checks the merged fulfillment on Shopify tracking updates. Use **Check tracking in Shopify** for a completed shipment. A correction updates only the fulfillment Merchant Kit created on the matching original. No new shipment, refund or email is needed. If an original was edited separately, a fulfillment was canceled, or the warehouse changed, check both records in Shopify. A void does not automatically cancel paid purchases, reverse a refund or restock items.

If Shopify shows a refund transaction without a confirmed refund, Merchant Kit blocks another submission. Check the payment timeline on the original. **Recheck tracking and refunds** looks for confirmation of the existing refund. An unresolved gateway error stays visible for staff review.

## Shipping documents

If a label is voided after tracking sync, Shopify can leave the original orders fulfilled with the old number. When Merchant Kit detects the conflict, History shows **Needs attention** and excludes the group from shipped order and parcel counts. A confirmed shipping refund still counts. Check physical dispatch and every order timeline before buying another label. Use **Check tracking in Shopify** to recheck the group. A replacement fulfillment with a different ID requires manual review.

Print a combined packing slip or pick list in Merchant Kit or open the merged order to print in Shopify. Confirm your shipping integration imports the test order and ignores held originals. Exclude the shipping order from accounting, rewards and sales exports.

## Tags and notes

In **Settings** open **Tags and notes**. Configure the warehouse to exclude original purchases tagged `merged` and pick the shipping order tagged `merged-order`. The app adds those two tags automatically. If a warehouse still filters on `mk-combined-original` or `mk-shipping`, update the filters before using the new defaults. The [Shopify source identifier](https://shopify.dev/docs/api/admin-graphql/latest/queries/orders#argument-query-filter-source_identifier) links the shipping copy to the shipment for recovery.

Add separate tags to each side. Press Enter or comma to finish a tag. Remove a pill to delete it from the draft. Spelling differences in capitalization count as one tag. The preview shows sample orders. Shopify allows 55 characters per order tag and up to 250 tags on an order. Resolve reserved tags before saving.

**Copy tags from** starts at **None**. Choose all original orders, the oldest or the newest to copy existing tags to the shipping order. Exclusions apply only to copied tags. Tags added during the merge stay on their designated orders. Undo removes only confirmed additions after Shopify confirms cancellation. Check the originals after an interrupted write if Shopify never confirmed it.

**Append internal note** inserts the selected order numbers and the merge date in the store’s time zone. An empty field leaves notes alone. To choose which original notes staff can see in shipment details, open **History and reporting**. Undo preserves notes and unrelated staff edits.

## Inventory and returns

In **Settings → Access and shutdown**, select **Allow return lookup** to request optional read access to returns. If access or quantity information is missing, check Shopify on the paid order. For identical variants, use the receipt number, order date and remaining quantity to identify the purchase. Some order sources do not support Shopify exchanges.

Shopify can list a unit as returnable on both records. Always process the physical return and any refund on the original paid order. Select **Find a return**, match the item and SKU, and open the original order. Select restock when the item is ready to sell again. In the development store, returning both units on each full-value shipping order left stock at 7, even though Shopify marked them restocked. Returning one unit on each original restored stock to 8 and then 9. The test flag alone does not prevent stock changes. Check external tools that adjust stock by SKU independently.

## Review reminder

The first verified shipping order makes the store eligible for a review reminder, even before dispatch. Manual merges show it on the shipment. Bulk and automatic merges show it on Suggestions when the results load. A failed, reversed or unfinished merge does not qualify.

**Leave a review** opens Merchant Kit’s review form on the Shopify App Store. Opening the form or choosing **Don’t ask again** stops future reminders for the store. **Maybe later** hides the reminder for this merge in the current browser. If the browser blocks storage, that choice lasts until the page reloads. If Shopify provides no listing URL, Merchant Kit requests Shopify’s native review dialog instead. Shopify controls eligibility. Review requests never change orders.

## Automation

Start in review mode. Save timing changes before selecting **Preview results**. Choose the previous 7, 30 or 60 days or enter custom dates within the last 60 days. Select **Run preview**, then choose an outcome card to filter the groups. Choosing automatic mode alone starts nothing. Check setup and approve the preview before turning on automation. The preview compares payment times with the selected schedule, cancellations, closures and fulfillment times. A purchase that already shipped cannot join a later order. Missing payment or picking times require review. Today’s product, routing and customer details can differ from those at checkout. A preview creates no shipment. Saving settings pauses new automatic work until a new preview and approval. The minute scheduler checks new orders immediately, after one fixed delay or at the selected store-local hour. Later purchases do not extend the delay. No holds apply while waiting. Pausing leaves existing shipments available for recovery.

## Operations

The Worker checks staff permissions online and uses the shop installation for order creation and scheduled checks. D1 stores settings, dismissed selections, shipment references, allocations, tracking and activity. Membership is unique per shop and source. Customer redaction removes associated records. Resolve outstanding holds before uninstalling. Rollout requires a normal reviewed schema release, updated app configuration and extension, and an end-to-end development-store check of scope grants, protected data, live pick suppression, shipping and returns before any merchant enables automation.
