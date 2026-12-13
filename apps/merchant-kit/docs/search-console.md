# Search Console

A store can connect its Google Search Console to [the Issues page](structured-data-issues-page.md), which then shows
Google's own verdict beside what [structured data checks](structured-data-issues.md) found: how many pages Google says
are valid, have errors or aren't indexed, how often products showed as rich results, and, under each issue, whether
Google found the same problem. Access is read-only: the app asks only for Search Console's `webmasters.readonly`
scope, and never changes anything in the account.

## Connecting

Google's sign-in can't load in the admin's frame, so **Connect Search Console** opens it in a new window:

1. The admin asks the Worker for a one-time ticket (`POST /api/structured-data/search-console`), which names the shop
   its ID token proved and lasts as long as a sign-in can.
2. The new window opens `/google/connect?ticket=…` on the sign-in address (see [Google's setup](#googles-setup)). The
   Worker takes the ticket once, keeps a state and a PKCE verifier in the `TOKENS` KV namespace, and sends the window
   to Google's sign-in.
3. Google sends it back to `/google/callback`. The Worker takes the state once, swaps the code for a refresh token,
   finds the store's property, and starts a check of the whole store so Google's verdicts arrive. The window closes
   itself; when it can't, it says to go back to the admin.

The admin watches for the connection while the window is open, every few seconds and whenever staff come back to the
tab. Nothing passes between the windows, and no cookie is set.

A sign-in that's cancelled, refused, or allows no Search Console access leaves the store unconnected, and gives back
what Google issued. Connecting another account replaces the old one and revokes its token. **Disconnect** revokes
the token at Google and deletes everything the app kept from Search Console.

## The store's property

The Worker reads the store's primary domain from Shopify and picks the property it belongs to from the account's
list: a domain property (`sc-domain:`) first, then the longest URL-prefix property the storefront's address starts
with. Properties the account can't read are skipped. When none fits, the Issues page says the store isn't in the
connected account's Search Console and links to Search Console's page for adding a property; the card's menu offers
another account or disconnecting. The page looks again whenever staff come back to its tab, at most once a minute, so
a property they just added shows up.

## What Google is asked

- **Each page a check reads**, through URL Inspection, at most once every 20 hours and five at once. Google's answer
  gives whether the page is indexed, when Google last crawled it, and the rich results it found with their problems.
  A refused inspection, usually the property's daily allowance running out, stops inspections until the next check.
  Google failing never fails a check.
- **Rich result impressions** for products (Product snippets and Merchant listings), day by day, from Search
  Analytics. The daily run reads the last month again, since Google's numbers settle over a few days.

## Matching Google to Merchant Kit

`shared/searchConsole.ts` holds the matching. Each rule that Google also checks has the wording of Google's matching
problems and the rich result types of the features it affects. For an open finding on an indexed page:

- **Found**: Google reports a matching problem on the page.
- **Not found**: Google crawled the page after the finding opened and didn't report one.
- **Not crawled**: Google hasn't crawled the page since the finding opened, so it can't have seen the problem.

Rules Google doesn't check, and pages Google hasn't indexed, show no verdict. Fixed issues offer **Request indexing**
for each page, which opens URL Inspection in Search Console, since the API can't request indexing.

## Losing access

When Google turns the refresh token down (staff removed the app's access, changed their password, or the token
expired), the Worker drops it and the Issues page says when access was lost and offers **Reconnect**. Google's last
results stay until then. A property staff lose access to shows as missing on the next refresh instead.

## Google's setup

The app has its own project in Google Cloud, `betterapps-merchant-kit`, owned by `admin@betterapps.io`, with the
Search Console API turned on and an OAuth client of the Web application type:

- **Sign-in address:** `GOOGLE_SIGN_IN_ORIGIN` in `worker/wrangler.jsonc`, the Worker's custom domain on
  betterapps.io. Google's client needs a domain Better Apps owns, and the Worker's `workers.dev` address isn't one, so
  the sign-in doesn't run where the admin is served.
- **Redirect URI:** the sign-in address followed by `/google/callback`.
- **Client ID:** `GOOGLE_CLIENT_ID` in `worker/wrangler.jsonc`. **Client secret:** the Worker secret
  `GOOGLE_CLIENT_SECRET`; see [deploying](sync-worker.md#deploying).
- **Consent screen:** External, named Merchant Kit, with the privacy policy on the sign-in address, betterapps.io as
  the authorized domain, and the `webmasters.readonly` scope.

Google lists `webmasters.readonly` as a non-sensitive scope. The app stays in Testing until it's published: only the
test users listed on the consent screen can connect, anyone else sees Google's "Access blocked", and test users'
refresh tokens expire after 7 days, which shows as lost access. Publishing needs betterapps.io verified in Search
Console by the project's owner, a home page and the privacy policy on it, and Google's review of the app's branding.

## What's kept

Normalized tables in [the database](database.md):

- `search_console_connections`: each shop's refresh token, its property, when it connected and last refreshed, and
  when access was lost.
- `search_console_inspections` and `search_console_issues`: each page's latest inspection and the problems Google
  found in its rich results. Deleting a page deletes them.
- `search_console_impressions`: product rich result impressions by day and appearance. The daily run drops days older
  than 90.

Disconnecting and `shop/redact` delete all of it and revoke the token at Google.

## Where things are

- `worker/src/google.ts`: Google's sign-in, tokens and API calls.
- `worker/src/searchConsole.ts`: connecting, the property, inspections, impressions and the Issues page's view.
- `shared/searchConsole.ts`: reading Google's answers, finding the property, counting pages and matching findings.
- `admin/src/structured-data/issues/GoogleSection.tsx`: the Search Console card on the Issues page.
- Tests: the flow in `worker/tests/structuredData.test.ts` against a fake Google, and `tests/searchConsole.test.ts`
  for the logic.
