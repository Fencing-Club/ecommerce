# Structured data checks

The sync Worker reads the store's pages as a visitor would and checks the JSON-LD on each: the theme's, the
[structured data embed's](structured-data.md), and any app's. It keeps what each page got wrong, so staff see problems
grouped by type on [the Issues page](structured-data-issues-page.md), with how many pages had them each day, and get a
scheduled summary of open errors and warnings. A store that connects [Search Console](search-console.md) also sees Google's own
verdict on the same pages. The app never edits theme code: it points staff at the page, the markup and the place to fix
it.

## Evidence and limits

Page checks reject redirects, including a redirect to a missing page or a different variant.
Expired queue jobs stop before opening a storefront. The parser limits each page to 80 JSON-LD scripts and
512,000 characters in total before expansion. A hosted comparison must finish within 30 seconds. Both observations must match the shop,
published theme, page, market and resource. A product must have a matching Shopify resource ID.
A password form or a product change during rendering prevents attribution. Browser checks bound the response before decoding and the
markup before combining it. The browser returns JSON-LD, its ownership markers and the fields needed to
identify the page. Unrelated attributes and theme settings stay in the browser. The browser can still
download a larger response before it reports the byte count.
Coverage hides reviewer identifiers and linked author details. Code samples that contain personal review
data are withheld. Review a public price alongside its currency. A different member tier or variant can
legitimately have a different price.

The Worker allows 15 seconds per storefront request, up to 3 MB of decoded data per page or product sample,
8 MB per sitemap and 2.4 MB per browser result. It counts bytes while streaming, including responses without
a length header. Partial responses, incomplete UTF-8 and interrupted streams cannot clear findings or extend
publication. A failed sitemap read retries from its last checkpoint. Check the affected page or sitemap size,
resolve the underlying response problem and recheck. A failed browser read leaves the HTML-only result.

The Coverage section sends a shop-relative path to POST `/api/structured-data/coverage`. The Worker requires the
same theme access as Issues and reads only supported storefront paths on the session's store. It rejects redirects,
query strings and unrecognized paths. The response is private to this request and leaves the scheduled check unchanged.

View page coverage in an affected page’s menu opens the current storefront path. This is a fresh observation.
Prices for different currencies, sellers or offer terms are separate. A range cannot contradict one variant.
For multiple offers the price comparison requires a unique variant link in the same context on each side.
Only the current response includes the paired values. The stored issue stays grouped.

Opening Coverage reads the original HTML. Submitting Check page also asks for a browser comparison on a public
page. The Worker checks the signed shop and current theme access first. The COVERAGE_LIMIT binding allows up to
three browser attempts per shop per minute at each Cloudflare location. The COVERAGE_BROWSER binding runs a
fresh [Browser Run script](https://developers.cloudflare.com/browser-run/script/) with a 16-second run limit.
Browser time is billable. The script blocks non-GET requests and other document navigations. It receives only the
public URL, without the saved storefront password, cookies or admin headers. The public response and sampled
markup stay in memory for this request. Browser checks are excluded from scheduled checks and alerts.

The Worker requires a matching shop, published theme, canonical URL, template, country, locale and original scripts.
It compares two samples 750 milliseconds apart after a bounded wait for network activity. A later change can still
occur. Only a surviving supplement on a stable subject ID with no earlier assertion or competing writer can count
as filled. A replaced script, inline markup, a blocked page, missing binding or uncertain match leaves the report
on the original HTML. Signed-in customer experiences and Google's crawl are outside this comparison.

Coverage uses the relationship to decide which fields to check. A [store return policy](https://developers.google.com/search/docs/appearance/structured-data/return-policy)
can link to a policy page. A finite window needs a day count. An offer policy still needs its own country and category.
[Shipping services](https://developers.google.com/search/docs/appearance/structured-data/shipping-policy) need conditions.
A linked service can supply shipping details. For [offer-level shipping](https://developers.google.com/search/docs/appearance/structured-data/merchant-listing),
check the destination, rate and delivery time together. A zero rate is valid. A maximum can replace a fixed amount.
An excluded destination needs no delivery promise.

Coverage recognizes variants by hasVariant, isVariantOf or a unique matching group ID in the same graph.
It checks color, size, material and pattern only when the group lists them in variesBy.
Product specifications and measurements, physical addresses, shipping regions, seasonal returns,
breadcrumb steps, FAQ answers and loyalty points are checked in context. For example, a points
benefit prompts a check for points earned. A price benefit alone doesn't.
For a merchant FAQ, Coverage looks for an accepted answer to each question. On a
[community Q&A page](https://developers.google.com/search/docs/appearance/structured-data/qapage), it checks
the main question's name and answer count. Zero is valid for an unanswered question. Both suggested and
accepted answers need text. These links stay within their own JSON-LD graph.
Coverage recognizes Schema.org 30.1 subclasses of products, organizations, local businesses and articles.
A missing field prompts you to check the page. Merchant Kit leaves the field blank without evidence.
These checks describe observed markup. They cannot establish eligibility or placement.

The Worker parses HTML, skips inert templates and preserves the original script for syntax findings. It expands
JSON-LD with a local Schema.org vocabulary and resolves relative IDs against the page. Other remote contexts are
blocked. The processor targets JSON-LD 1.1 expansion. It preserves direction in scoped contexts and folds scoped
`@nest` aliases after expansion. It does not switch to JSON-LD 1.0 processing. Expanded predicates retain their
script, graph, subject and source for this read. The first HTML base resolves relative IDs. Reverse properties
are checked in their forward direction. If an ID crosses named graphs, the checker withholds the result.
A review fragment with the same ID as a product with offers does not require a separate price.
Only the app's marked scripts
count as Merchant Kit. A property from any other publisher counts as already supplied. A missing field only matters
when applicable to that subject. A repeated property can be legitimate across variants, currencies or sellers.

The checker limits document size, script count, nesting and graph work. Coverage can still show properties from
independent scripts when another script has an unsupported context. Incomplete reads withhold feed comparisons
and mark gaps as unverified. The checker treats JSON literals as opaque values, even when they contain fields
that resemble offers or prices. When JSON-LD lacks a product, the checker can validate one
Schema.org microdata product with a name and nested offers or variants. The findings have no script attachment.
It skips ambiguous products and external item references. RDFa remains an overlap signal.
Scheduled checks read HTML only. Google observations remain separate.

## Updating Schema.org

Run `pnpm --filter merchant-kit check:schema` from the repository root. It checks the
[release index](https://github.com/schemaorg/schemaorg/blob/main/versions.json) and the versioned
[current HTTPS JSON-LD vocabulary](https://schema.org/docs/developers.html). It excludes the retired attic layer.
The check lists changes and exits with an error for a newer release, a changed checksum, stale generated
files or a failed download. It leaves the working tree untouched.

The Merchant Kit Vite build also checks for updates. A newer release or a changed checksum stops the build.
If a network outage prevents checking the pinned release, the build warns and uses the reviewed local snapshot.
Type checking and storefront packaging check the local inventory offline.

1. From the Merchant Kit directory, run `node scripts/updateSchema.ts --update` to fetch a newer
   release, pin its version and SHA-256, and generate the inventory. A changed file at the same version
   needs investigation. The updater refuses to replace it or downgrade.
2. Review the reported changes against eligibility, privacy and diagnostics. Update the rules and tests
   where meanings changed. A new subtype may prevent duplicate output without qualifying for publication.
3. Run `node scripts/schemaInventory.ts --accept-reviewed` to regenerate Worker sets and storefront
   guards. Run the inventory and structured data tests, then `pnpm verify` from the repository root.
   Include the inventory, generated sets and storefront changes together.

## Comparing a submitted feed

Check a product in Coverage. Open Compare a product feed and drop or choose a plain UTF-8 tab-separated
.tsv or .txt file up to 5 MB. Remove the file to clear the results or drop another to replace it. Use unique id values,
link, price (for example 12.00 USD) and availability. Optional columns include condition, gtin and country.
Choose one market. The browser matches the product path and variant against HTML offers. Recognized
campaign parameters are ignored. Country, currency and language hints must match. A lower sale price
in the same currency is compared if the file gives no schedule. Scheduled sales, duplicate variant links,
conditional pricing and uncertain matches stay unverified. The first 100 matching rows appear.
The reader accepts single-line quoted fields with doubled quotes. Unzip a Merchant Center download
before choosing its TSV file. The file stays in the browser. This cannot confirm how
Merchant Center processed the submission or what scripts added after page load.

## Staff access

The Worker verifies the signed shop session and exchanges it once per request for current online staff
permissions. Viewing the report, summary or code, starting any storefront check, managing ignores and saving
or removing a password require Themes access. This includes the implicit first check and public storefront
samples. An unavailable exchange stops the request. The signed session alone cannot authorize these operations.

Only the store owner with Themes access can change alert settings or connect or disconnect Search Console.
Other theme staff can see results and alert status. They cannot see a custom alert address. The Worker asks
Shopify for the staff name on an ignore, leaving it blank if unavailable. Scheduled work uses the store’s
existing authorization and cannot change staff settings.

## Which pages a check reads

Pages come from the store's sitemap (`/sitemap.xml` and the sitemap files it lists), in the store's default language.
A store check rotates through up to 250 distinct URLs. It starts with pages never attempted, then the oldest attempts.
The home page uses a slot when due. Separate home requests to open a session do not count as checks.
Only successful page reads refresh results. A missing page returns under its original ID if it reappears.

The Worker checkpoints up to ten child files and 480 page entries per queue delivery, including the offset in a large
file. It verifies the index fingerprint and the current file on resume. Missing or malformed files get two retries.
A changed index or partial read cannot authorize sitemap removals. A 404 or 410 for a page itself can retire it.
The report counts skipped sitemap entries separately from reachable pages. A skipped file may contain many URLs.

## When checks run

- **After an interrupted installation**, the first authorized visit to Structured data or Issues starts one
  fresh whole-store check. The Worker records the old attempt as `interrupted`. A generic failure predating
  the current installation also qualifies. The replacement uses the manual check path, keeps past results
  and cannot send a scheduled report. Concurrent visits must match the same latest attempt before queuing.

- **Each morning** at about 6 AM in the shop's time zone. The daily refresh initializes check settings for connected
  shops even if staff never open Issues. It refreshes the time zone without changing email preferences. The hourly
  scheduler skips disconnected shops and shops without a known time zone. Installation alone cannot supply access.
  Three hours later the scheduler can retry once. A failure before page selection restarts discovery. If the
  two-hour limit interrupted a scan, the new attempt keeps the same storefront origin and sitemap results,
  including the count of skipped entries. It reads only the pending pages. Missing sitemap evidence still shows
  as incomplete. The original attempt stays failed. A newer check, rejected password or completed plan prevents recovery.
  A changed origin stops the new attempt before it reads any pages.
  Late messages from the failed check do nothing. Only a successful check can trigger the scheduled report.
- **The first time staff look**: the Issues page or its card on the Structured data page starts the first check, so
  results come without waiting for the morning.
- **Check now** on the Issues page, and **Check these pages** for one issue's pages after a fix.
- **When a theme is published**: the `themes/publish` event (which needs theme access) samples each observed template and falls back to page type
  and marks the publish on the chart. The database selects up to 250 live pages, taking one per page type before
  filling the remaining slots with the least recently checked templates. A running check reads these pages again
  even if a response from the previous theme arrives after publication.

A shop has one check at a time. Each check runs through the `CHECKS` queue: a message reads ten pages, five at once,
then sends the next. A message that fails is retried twice; a check still running after two hours counts as failed.
When Shopify answers 429 (slow down) or 503, the check finishes the page requests already in flight and pauses
before starting another group. Unstarted pages stay pending. Logs identify which request failed (home page,
password submission, password confirmation, sitemap or page) and its HTTP status without copying URLs or content.
The check keeps the store or page out of the unreachable count and sends its
message again after the answer's `Retry-After`, kept between 30 seconds and 15 minutes (two minutes when Shopify doesn't
say), and the pages it didn't get stay for that message. A busy sitemap waits the same way, so its pages don't drop out
of the list. While it waits, the check keeps when it reads again (`resumes_at`), and the Issues page says it's paused
until then. A delayed check expires after two hours. If a 429 or 503 would push the next attempt past
the deadline, the check ends as busy. Only a failed storefront access attempt reports an unreachable store. When a check can't read the store, a sitemap or a
page, diagnostics omit credentials, query strings and response bodies. A protected request never forwards
its cookie through a redirect.

## Signed requests

Shopify's bot protection throttles unsigned crawlers, which kept checks waiting 10 to 15 minutes at a time. Requests
signed with a crawler signature (Web Bot Auth: `Signature`, `Signature-Input` and `Signature-Agent` headers) aren't
throttled. `worker/src/crawlerSignatures.ts` makes a signature named Merchant Kit for the shop's myshopify address and
for its primary domain, with the Admin API's `storefrontCrawlerSignatureGenerate`, which needs `write_themes` and is
only in the `unstable` API version so far. Each lasts 90 days, the longest Shopify gives, and a new one replaces it
two weeks before it expires. Staff see them in **Online Store > Preferences > Crawler access**; Shopify has no way to
delete one.

The Worker keeps the shop's signatures in the `TOKENS` KV namespace under `crawler:<domain>` for a day, then asks
Shopify again, so a new primary domain gets one by the next day. Every storefront request a check, the password test
or the Structured data page's storefront check makes carries the signature for its own host: requests follow
redirects one at a time, since the myshopify address sends visitors to the store's own domain. A shop Shopify won't
make a signature for, such as one that hasn't approved `write_themes`, is read unsigned and asked again an hour later.

## A store behind a password

Every page of a closed store leads to `/password`. Staff can enter the storefront password on the Issues page; the
Worker posts it to `/password` like a visitor and keeps the cookies Shopify sets. Shopify sets them for a wrong password
too, so the Worker loads the home page with them: the password worked if that page isn't `/password`. Pages are then
read with those cookies. D1 keeps the password for that shop’s verified HTTPS origin.
Saving and removing it requires the online staff token’s theme permission. A password saved before origin binding
requires confirmation again. **Remove saved password** clears the password and origin without changing Shopify.
If the password is missing or stops working, the page asks for it again. After the store opens, checks resume the next morning.

## What counts as a problem

`shared/markupRules.ts` holds the rules. Each has a severity (an **error** can prevent eligibility for a feature and a
**warning** flags something to review), the Google features it affects, and whether the fix is in the
store's data (a price, barcode or image) or in code (the theme or an app). `shared/pageMarkup.ts` reads each script and
looks for the embed’s ID and version marker. App block markers show containment. A unique, strong Liquid match
identifies a candidate theme file. Everything else stays unconfirmed. The scanner reads server HTML only.
Stored script evidence strips URL query strings, embedded URL credentials and common secret fields.
Reviewers should verify the entity, property and page before changing an app setting or a template.

### Duplicate properties

The scanner catches the first repeated key within a JSON object before a parser can replace its value. The code
view preserves the original text. Repeated keys break the [JSON-LD grammar](https://www.w3.org/TR/json-ld11/#grammar).
Separate objects and arrays can use the same property.

When the page has the store facts marker or a script declares `data-merchant-kit-references="v1"`, Issues checks
for matching store, return policy and shipping service definitions on the same page. These are warnings.
Only references to the embed’s exact root IDs count. A reference on four variants counts once for that page.
External IDs, incomplete reads and ambiguous inline markup do not establish a missing definition.

Aggregate ratings need a positive whole count and a score on the stated scale. The check accepts decimals,
fractions and percentages as described in [Google’s review guidelines](https://developers.google.com/search/docs/appearance/structured-data/review-snippet).
For a fraction or percentage, an explicit maximum must agree with the denominator or 100.

`shared/repeatedProperties.ts` compares identified products, variants, offers and ratings across entries in the
page HTML. It checks identifiers, brand, model number, rating fields, offer price and availability. A shared name
alone is insufficient. Each field is checked separately so a theme that omits ratings does not mask a disagreement
between a review app and an SEO app. Different variants, currencies, sellers, time windows and regions can justify
different offers. Missing identifiers,
custom contexts, client-side scripts and indirect references can leave overlaps undetected.

Matching markup is informational. It leaves the page clean and produces no alert or fix count. Conflicts are
warnings. These are local observations. Check the visible facts and what each source adds before changing a
generator. Leave review widgets intact. Recheck the page after editing the markup.

A **finding** is one rule on one page from the same sources. It opens on the check that first finds it and closes on
the first check of that page that doesn't. An **issue** is the open findings of one rule and set of sources across
pages (`shared/issueReport.ts`). An issue whose pages were all fixed in the last 30 days shows as fixed, with the theme
published just before, when there was one.

An ignore expires once the last matching finding in its scope clears. Staff can **ignore** an issue on every page or on chosen pages. An ignored issue leaves the counts, the chart and the
alerts until staff stop ignoring it.

## Theme files

For unmarked scripts, the Worker reads the published theme through the shared theme reader once per queue
delivery and theme ID. It requires the sampled main theme ID to match the published one. Every page of files must
share that ID and revision, contain readable text and have a valid cursor when more pages remain. An unavailable,
unpublished or processing theme, a missing or repeated cursor, a revision change or a failed page leaves the
source unconfirmed. Checks still record the problem in the page HTML. Identical HTML on another check requires
fresh evidence.

The Worker compares literal Liquid fragments and JSON keys. A strong match must be unique, allowing a matching
section to resolve a tie. The generic Shopify filter alone cannot establish the source. **View code** reads up to
50 requested filenames at a time from a single published revision. It withholds the editor action when the
selected files are incomplete or the match no longer holds.

### Featured products

Some Shopify sections add a second product to the page. When a product URL identifies the item being checked,
the checks exclude other same-store product handles from its required fields. A featured product's image cannot
fill the main item's gap. Variant links and split references to the same ID remain in scope. If no URL identifies
the main item, the check keeps the evidence for all candidates. Coverage still lists every entity.

When only some product records with offers include an image, Issues points to the code for the records missing
one. A variant can use its group's image, and records that share an ID can supply each other's image. A review
without an offer needs no separate product image. When the entire page lacks a product image, the existing
product data issue directs the merchant to Shopify.

An extra listing can also omit barcodes that the merchant already entered. Before asking for a barcode,
the check looks for one on another record with the same offer URL, unambiguous variant and matching SKU.
Every missing offer must have a match. Coverage still shows each record's own fields.

## Email reports

The first successful scheduled check with open errors or warnings can send a summary. Weekly is the default. Daily means
the next local date, weekly means seven local dates later, and monthly means the same day next month or its last
day if shorter. Each interval starts at the last reported check in the shop’s time zone. Changing frequency
recalculates the next due date from that check. Changing settings never sends a report by itself.

The first successful scheduled check on or after the due date with open issues can send the next summary.
Manual checks, page rechecks and theme publishes update Issues without sending a report. Daily checks continue
when reports are off. A clean store gets no email.

The store owner can turn the summary off or choose a destination. An empty address uses the shop email.
The Worker rechecks the destination, opt-out and last delivery after the Shopify requests. The sender is the
shop's verified domain or the app's address, like [its other emails](emails.md). Without either sender, the
check still finishes and the Issues page shows that email is unavailable.

The email gives the check date and a snapshot of open storefront findings across the shop. D1 counts distinct
live pages per rule and overall in one query, combining sources and excluding ignored, closed and informational
findings. The header gives the schedule, date, number of open issue types and source. Each group lists issue
types by affected page count, highest first. A page can have several issues. Never add the row counts together.

Both HTML and plain text show up to six rows. Errors come first. When both groups have results, reserve at
least one row for warnings. Each group gives the number of remaining types. A single issue includes a next
step. The footer shows the frequency, delivery condition and **Email preferences** link. A single issue on one
page links to an internal finding ID. Page URLs, review text and customer details stay out of both versions.

Delivery uses storefront findings only. The layout also accepts aggregated Merchant Center and Search Console
counts for previews. It omits a service unless connected, current and approved for the recipient and account.
Disapprovals come first. Each row counts either variants or pages. Connecting Search Console for staff to use
in Issues does not enable sharing its results by email.

Vite and Vitest render the React Email layout in `structuredDataEmail.tsx` at build time. The Worker renders only
its compiled Liquid template with escaped values in `worker/src/structuredDataDigest.ts`. The alert is a fixed
staff notification. It uses the existing verified sender and alert destination, independent of shopper templates.

The Worker saves the crawl result before attempting delivery. Only a running check can finish. If an installation
pauses during the last page read, the late result cannot replace the interrupted status or start a delivery.
Retries require a finished check for the same shop. A lost receipt uses the same delivery key even across midnight.

Before reserving the interval in D1, the Worker queues a separate delivery with keyed fingerprints of the
schedule and recipient. The consumer rechecks the open findings and destination, then claims the interval.
If the Worker stops after the claim, the queue can redeliver that unacknowledged message. Only a redelivery
with matching fingerprints can recover this claim. The provider key uses the shop and original check completion
time. A normal duplicate cannot reclaim a reserved interval. A confirmed refusal releases a fresh reservation. A lost receipt, interrupted submission
or key conflict leaves it in place, even if findings change. An uncertain submission can therefore skip a report.
The reservation records an attempt and does not prove inbox delivery. An ordinary retry must claim an available
interval, so a second queue consumer cannot reuse an in-flight claim. After a lost receipt, timeout, 5xx or key conflict, the
queue marks the retry as a resumption. It can only use the same shop and original timestamp while still reserved.

A sender rejection (403), key conflict (409), rate limit (429), provider outage or network error can trigger two
retries, after one minute and then five minutes. A refused address ends the attempt. Each retry rechecks the shop,
settings and open findings and uses the same key. Keyed fingerprints bind a retry to the original schedule,
time zone and destination. A change stops the attempt. Queue messages contain no addresses. After two
hours a retry expires. Deletion or opt-out stops pending retries. No retry starts a new crawl.
When the connection records an installation time, the Worker rejects scans, morning recoveries and reports
from before that time, even if the merchant restores the same preferences after reinstalling.
If the Worker cannot enqueue a delayed retry for a prepared delivery, it asks the queue to redeliver the
original message. A completed crawl never prepares a second recipient. An interruption before the handoff
leaves the interval unclaimed for the next scheduled check. Exhausted retries leave the findings in Issues.
The log records only the check ID, attempt, numeric status when known and whether a retry was requested.

## What's kept

Normalized tables in [the database](database.md), every row tied to a shop directly or through its page or check:

- `structured_data_settings` stores the email preference, frequency, recipient, storefront password, time zone and last report attempt.
- `structured_data_pages`: each page from the sitemap, its kind, title, image and Shopify resource, and when it left.
- `structured_data_checks` and `structured_data_page_checks`: each check, and what reading each page gave.
- `structured_data_findings`, with `structured_data_finding_sources` (what each source sent, such as both prices) and
  `structured_data_finding_scripts`.
- `structured_data_scripts`: the scripts each page sent when last read, with the theme file that wrote each, for View
  code.
- `structured_data_ignores` and `structured_data_theme_publishes`.
- Search Console's connection, inspections and impressions; see [what's kept](search-console.md#whats-kept).

The shop's crawler signatures are in the `TOKENS` KV namespace, kept a day at a time, and dropped when it uninstalls.

The daily run drops checks, fixed findings, publishes and pages that left the store after 90 days, the chart's longest
range. `shop/redact` erases everything.

## Where things are

- `worker/src/structuredDataChecks.ts`: reads the storefront, schedules checks and records their final state.
- `worker/src/structuredDataAlerts.ts` checks eligibility, delivers alerts and schedules bounded retries.
- `worker/src/crawlerSignatures.ts`: making and keeping the shop's crawler signatures, and signed storefront requests.
- `worker/src/themeScripts.ts`: reading the live theme's JSON-LD scripts, which `shared/themeScripts.ts` matches.
- `worker/src/structuredDataRows.ts`: a shop's rows as the report logic takes them.
- `worker/src/structuredDataIssues.ts`: the admin's API under `/api/structured-data`.
- `shared/issuesApi.ts`: the API's shapes and request checks, which the admin and the Worker share.
- Tests: `worker/tests/structuredData.test.ts` against a fake storefront, and `tests/checkPlan.test.ts`,
  `tests/markupRules.test.ts`, `tests/pageMarkup.test.ts`, `tests/themeScripts.test.ts` and `tests/issueReport.test.ts`
  for the logic.
