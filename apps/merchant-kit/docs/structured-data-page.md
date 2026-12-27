# The Structured data page

The admin page where staff see and edit what search engines learn about the store. It lives in
`admin/src/structured-data` and is listed in the app's menu as **Structured data**. Its design is on the Merchant Kit
page of the Fencing Club Pen file (Structured data / Desktop / Overview).

Structured data and Issues use native Polaris icons and status tones. Setup and review actions align to
the right of their column. The primary button comes last in the tab order and appears on the right.
Text or an accessible label names each action.
The overview aligns store and policy icons with the first two lines of each row. The summary groups labels and
values by topic, including transit times for each configured zone. Extra transit rows expand on demand.
Support and visit schedules show both days and times. When hours vary, the preview lists each day's hours.
Issues names a theme file only when the check can match it. Otherwise an unmarked script may come from the
theme or another app.

## Setting up publication

The setup guide appears only on **Structured data** under **Overview**. When the published theme has the embed
off, choose **Open theme editor**, turn on Structured data by Merchant Kit, save and select **Check again**.
**Product markup** shows **Active** when the home page contains a single marker for the embed that supports
independent product markup. Individual pages can already have complete or conflicting product information.

If a theme or another app already describes the store, the second step shows a check and **Already provided**
while the embed is off. Once product markup is active, the guide disappears. Merchant Kit leaves that store
description in place and fills product gaps. The overview warns about duplicate store descriptions
only when the home page also contains Merchant Kit’s own store description.

Select **Review details** to check contact information, visits, shipping and returns. Expand **Review public
information** for the complete list. Confirm the details and choose **Publish store details**. The live check
must find the right store and no competing store description. **Skip for now** and **Review later** keep store
details unpublished and collapse the guide in this browser for this shop when local storage is available.
**Review details** reopens it. **Stop publishing store details** takes effect on save. Product markup stays active.

## Moving between sections

**Coverage** shows where values came from and flags conflicting entries. **Google** opens
[Merchant Center and Search Console comparisons](google-comparisons.md). Each service has its own connection
and refresh controls. Select a total or status to review the matching products or pages.

Overview shows storefront checks and links to Returns, Shipping and Contact and hours. The shared section
switcher marks the current section and becomes a labeled selector when the row no longer fits.
Switching sections keeps the draft. Save validates every section and opens the
first one with an error. Discard drops all unsaved edits. Removing a contact, closure or policy asks for confirmation
and takes effect on save. After review, visits make the address public even outside opening hours.

Expand **Review public information** to check the public contacts, hours, address, identifier, countries and shipping before
confirming. Saving an unconfirmed draft withdraws Merchant Kit’s store description. Review changes before publishing
again. Each extra contact shows its own details. Excluded zones share one notice. **Pages checked** identifies
the sample and its limits. Keep visits off for private or ambiguous locations.

The title, section selector and page alerts span both columns. Each card includes its heading. Store details and
policy rows use the same layout. Each shipping zone has a pair of transit fields for the fewest and most business days.

## What it shows

- **Store details**: the store's name, brand, email, phone, refund policy and address, read from Shopify. Each row
  links to the admin settings that set it; the page doesn't edit them. Reading the refund policy needs the
  `read_legal_policies` scope. The address shows as seen by search engines only when
  customers can visit.
- **Returns**: empty, with **Add return policy**, until staff add one. A store that hasn't said isn't the same as one
  that takes no returns, so the page never assumes either. A new policy starts at 30 days, by mail, from the countries
  the store ships to.
- **Shipping** shows the order cutoff in the store's time zone and the dispatch days. Shopify supplies fulfillment
  time, destinations and eligible rates. Staff can enter business days in transit when a zone has no estimate.
  For stores with several shipping profiles, **Product shipping rates** lists each supported profile, its variant
  count and its fixed prices by destination. Review these alongside the store-wide rates before publishing.
  [Shipping coverage](store-facts.md) explains when prices stay at checkout.
- **Holidays and closures**: each closure's dates and when orders placed during it ship, which is the next dispatch day
  unless staff set a date. A vacation from Vacation mode shows as one more row, read-only, with a link to that page.
- **Customer support**: when the store's email and phone are answered, and other contacts such as a sales team.
- **Opening hours**: whether customers can visit, and each day's hours. Closing at midnight is saved as 23:59.
- **App embed** separates the published theme setting, a rendered marker and a single valid store script.
  The check reads inline settings or the selected named preset. A missing preset leaves the setting unverified.
  **Pages checked** lists the actual sampled URLs and any observed template, country or language. On public stores, **Test with Google** opens
  the Rich Results Test on the home page. Password-protected stores get a theme editor link. **View code** shows
  the markup the embed adds. **Turn on app embed** opens the theme editor if the embed is off.
- **Saved details** shows the stored values. **Unsaved preview** reflects valid edits. When an edit is invalid,
  the summary keeps the saved values and the error action focuses the first field to fix.
- **Storefront checks** shows the latest known result for each checked page. **View issues** opens
  [the Issues page](structured-data-issues-page.md). The first visit starts the shop's first check.

Banners flag a disabled embed outside the setup guide or other markup that describes the store or
gives products their own return policy or shipping (see [structured data](structured-data.md)). **View its code** shows
that markup.

## Saving

Edits show Shopify's save bar. **Save** validates every section. The Worker checks the staff member’s
Shopify permissions, compares the draft’s starting values to the stored facts and writes only changed values.
Shopify checks the metafield digest on write. If someone saved first, copy any edits you want to keep, then
choose **Discard** to load the current values. Other save failures keep the draft ready to retry.

Opening the page and the daily sync use the same shipping and fulfillment data. Both preserve the merchant’s
overrides. See [store facts](store-facts.md).

## Where things are

- `StructuredDataPage.tsx`: owns the draft, section navigation, consent, validation order and saving.
- `ReturnsSection.tsx` edits the policy and opens the country picker.
- `ShippingSection.tsx` edits dispatch and transit times and lists closures alongside vacation dates.
- `ContactSection.tsx` edits support hours, contacts and visiting hours.
- `EmbedCard.tsx` shows storefront checks, activation and markup warnings.
- `StructuredDataDialogs.tsx`: the return countries, closure, contact and code dialogs.
- `StructuredDataFields.tsx`: the checkbox rows, editable lists and time fields the page and dialogs share.
- `factsForm.ts`: the form's draft, its checks, and how it turns back into store facts.
- `summary.ts`: how the page words facts, including the saved and draft summaries.
- `structuredDataApi.ts`: the store's details from the Admin API, and the storefront check from the Worker.
- `admin/tests/factsForm.test.ts`: the form's round trip and checks, ship dates, and the summary's wording.
