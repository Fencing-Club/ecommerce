# Structured data checks

The sync Worker reads the store's pages as a visitor would and checks the JSON-LD on each: the theme's, the
[structured data embed's](structured-data.md), and any app's. It keeps what each page got wrong, so staff see problems
grouped by type on [the Issues page](structured-data-issues-page.md), with how many pages had them each day, and get an
email when new errors appear. A store that connects [Search Console](search-console.md) also sees Google's own
verdict on the same pages. The app never edits theme code: it points staff at the page, the markup and the place to fix
it.

## Which pages a check reads

Pages come from the store's sitemap (`/sitemap.xml` and the sitemap files it lists), in the store's default language.
A check reads at most 250 pages (`shared/checkPlan.ts`): the home page and one page of each kind (product, collection,
page and blog post) first, so a broken template shows every day, then the pages read longest ago, never-read first. A
large store is read in full every few days. A page that leaves the sitemap or answers 404 leaves the results; it comes
back if it returns.

## When checks run

- **Each morning** at about 6 AM in the shop's time zone, from the hourly cron, for each connected shop that has
  opened the Structured data or Issues page. Shops that never look aren't checked. The time zone is read from Shopify
  when the shop is first checked and refreshed by the daily run. If Shopify can't answer, the request fails rather than
  storing a guess, and the next one asks again.
- **The first time staff look**: the Issues page or its card on the Structured data page starts the first check, so
  results come without waiting for the morning.
- **Check now** on the Issues page, and **Check these pages** for one issue's pages after a fix.
- **When a theme is published**: the `themes/publish` event (which needs theme access) reads one page of each kind
  straight away and marks the publish on the chart. A check already running takes those pages too.

A shop has one check at a time. Each check runs through the `CHECKS` queue: a message reads ten pages, five at once,
then sends the next. A message that fails is retried twice; a check still running after two hours counts as failed.
When Shopify answers 429 (slow down) or 503, the check doesn't count the store or page as unreachable: it sends its
message again after the answer's `Retry-After`, kept between 30 seconds and 15 minutes (two minutes when Shopify doesn't
say), and the pages it didn't get stay for that message. A busy sitemap waits the same way, so its pages don't drop out
of the list. While it waits, the check keeps when it reads again (`resumes_at`), and the Issues page says it's paused
until then. A check still waiting after two hours ends as failed. When a check can't read the store, a sitemap or a
page, the Worker logs the address with the status and the address the answer ended at, or the error the request threw.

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
read with those cookies. The password is kept in D1 and used only to read the store: by checks, and by the
Structured data page's storefront check. Without one, a check ends waiting for
it; a password that stops working ends the check the same way, and the page asks again. A store that removes its
password is checked the next morning.

## What counts as a problem

`shared/markupRules.ts` holds the rules. Each has a severity (an **error** stops Google from showing a rich result; a
**warning** leaves out something Google could show), the Google features it affects, and whether the fix is in the
store's data (a price, barcode or image) or in code (the theme or an app). `shared/pageMarkup.ts` reads each script and
where it came from: Shopify wraps an app block's output in `BEGIN app block: shopify://apps/<app>/…` comments, the
embed's script has its own ID, and everything else is the theme's.

A **finding** is one rule on one page from the same sources. It opens on the check that first finds it and closes on
the first check of that page that doesn't. An **issue** is the open findings of one rule and set of sources across
pages (`shared/issueReport.ts`). An issue whose pages were all fixed in the last 30 days shows as fixed, with the theme
published just before, when there was one.

Staff can **ignore** an issue on every page or on chosen pages. An ignored issue leaves the counts, the chart and the
alerts until staff stop ignoring it.

## Theme files

A check names the theme file that wrote each of the theme's scripts (`shared/themeScripts.ts`), so staff know where to
fix it. Storefront HTML doesn't say which file wrote what, so the Worker reads the live theme's Liquid with the Admin
API, by the theme ID `Shopify.theme` gives on each page, and matches each script to the Liquid script
whose own text the page sent: most of that text must appear (branches not taken are missing), and most of the keys sent
must be its. When the same Liquid is in two sections, such as a product page's main section and a featured product, the
Shopify section the script came in decides: its ID ends in its key, which the theme's JSON templates and section groups
map to a section. A script that is only Shopify's `structured_data` filter matches weakly, to what the filter outputs.

The theme's files are read at most once a queue message, and only for scripts that are new or changed: a script the
page sent before, unchanged, keeps its file. If the files can't be read, or nothing matches, the script has no file and
the issue says only "your theme". View code reads the file again from the live theme and finds the lines that wrote the
marked ones (`writingLines`), using where JSON stops for a script Google can't read.

## Alerts

When a check finds errors that weren't open before it, and aren't ignored, the Worker emails the store's email (or
the address staff choose) at most once a day. Alerts come from the shop's own verified domain, or from the app's address
until it has one, like [its other emails](emails.md). Staff can turn alerts off.

## What's kept

Normalized tables in [the database](database.md), every row tied to a shop directly or through its page or check:

- `structured_data_settings`: alerts, the alert address, the storefront password, the time zone and the last alert.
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

- `worker/src/structuredDataChecks.ts`: reading the storefront, scheduling, the queue's steps, alerts and clean-up.
- `worker/src/crawlerSignatures.ts`: making and keeping the shop's crawler signatures, and signed storefront requests.
- `worker/src/themeScripts.ts`: reading the live theme's JSON-LD scripts, which `shared/themeScripts.ts` matches.
- `worker/src/structuredDataRows.ts`: a shop's rows as the report logic takes them.
- `worker/src/structuredDataIssues.ts`: the admin's API under `/api/structured-data`.
- `shared/issuesApi.ts`: the API's shapes and request checks, which the admin and the Worker share.
- Tests: `worker/tests/structuredData.test.ts` against a fake storefront, and `tests/checkPlan.test.ts`,
  `tests/markupRules.test.ts`, `tests/pageMarkup.test.ts`, `tests/themeScripts.test.ts` and `tests/issueReport.test.ts`
  for the logic.
