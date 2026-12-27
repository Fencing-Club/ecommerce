# Google comparisons

Open **Structured data** and select **Google**. Merchant Center compares processed listings with Shopify
and storefront markup. Search Console compares Google's last crawl with the latest storefront check.
Each total opens the complete list. Each status opens a filtered list. A listing or page can be in several groups.
These observations don't predict placement in search results.

## Connect one service at a time

The store owner needs Themes access to connect, refresh or disconnect. Other staff with Themes access can read
results. Merchant Center also requires Products access. The Worker checks the signed-in staff member on each
request. An owner can still disconnect Search Console through [Issues](search-console.md).

1. Start a connection. Sign in to Google in the separate window. The Worker uses a one-time ticket, OAuth state and
   PKCE. The pending grant expires after ten minutes. Starting again supersedes the pending attempt for that service
   and store. Closing the dialog cancels the pending selection.
2. For Merchant Center, search by account name or ID. Choose an account whose claimed HTTPS homepage matches
   Shopify's primary storefront. A lock identifies accounts that couldn't be verified. **Continue** uses only
   the selected account visible in the list.
   Enter the two-letter country and language codes, feed label and destination. For Search Console, confirm
   the verified property covering the storefront. The app prefers the most specific matching URL prefix.
3. Confirm in Shopify. The Worker rechecks ownership, access, website and selection. The existing connection stays
   in use until confirmation. Saving a changed account or market clears that service's previous results. Selecting
   the same market with the current account preserves them. Reconnecting that account starts a new refresh
   with the new Google credentials. Staff can still read the last complete results while the refresh runs.
   Changing the market uses only the saved account.
   Sign in again to see other accounts.

Disconnect from the service's menu. Disconnecting and shop erasure delete the shop's local credentials
and results. Local findings and the other service remain independent. Connecting a service doesn't
change the email template, recipients or schedule.

## Shared Google logins

Google [revokes tokens across the project](https://developers.google.com/identity/protocols/oauth2/web-server#tokenrevoke)
for a login. Each service needs its own project. On new connections, the Worker asks for `openid` and
reads the subject from Google's UserInfo endpoint. It stores a SHA-256 hash specific to that service
alongside the pending and active credentials. It never requests email or profile access. The hash is
only for deciding whether revocation is safe. It never grants a shop access to another shop's results.

An interrupted or superseded sign-in cannot replace a saved connection. After a disconnect, cancellation
or replacement, the Worker attempts Google revocation only when there is no other active or pending
connection that could use the same login. An existing grant without an identity remains usable.
Such a grant may prevent remote revocation until the owner reconnects or disconnects. If Google is
unavailable or access is uncertain, the shop's local removal still takes effect. Check Google account
permissions before removing shared access there.

## Read the comparisons

- **Merchant Center** reads Google's [processed products](https://developers.google.com/merchant/api/reference/rest/products_v1/accounts.products/list)
  for one feed label, language, country and destination. Google approval is separate from local differences.
  Approval does not prove a listing is visible. There is no raw feed upload, product edit or automatic repair.
- **Total variants** counts one-to-one matches. When links are missing or several listings point at one variant,
  **Total listings** counts offers instead. A comparison requires the exact storefront product path, a single
  variant parameter, the Shopify variant and handle, matching storefront country, language and currency,
  and a public offer in the original HTML. Shopify country and currency parameters must match. The app ignores
  recognized campaign parameters and discards the query after reading the variant. Unknown or repeated
  parameters, conditional pricing, pending offers and incomplete evidence stay unverified.
  Without the embed, Merchant Kit can read the country and language Shopify includes with the live theme
  and shop identity in the original page. Missing or conflicting evidence leaves the market unverified.
  This check doesn't enable the embed or publish store details.
  Shopify can return several barcodes. Equivalent zero-padded GTINs count once. Different valid GTINs
  or an incomplete barcode list leave the comparison unverified.
  The app compares active prices, currency, availability, GTIN and condition when supplied. Merchant API
  sale intervals include their start and exclude their end. A crossed-out price is a reference. Conflicting
  active prices and member or quantity restrictions prevent a comparison. GTINs must pass the check digit
  test. Equivalent zero-padded GTINs match. Shopify can sell preorders and backorders, so the app compares
  those stock states between Google and the markup. Shopify doesn't provide condition in this query.
- **Search Console** separates indexing from rich result errors. A newer local check only tells staff which
  observation came later. An uninspected page has no Google verdict. Impression totals cover 30 days and use
  the storefront URL filter described in [Search Console](search-console.md).
- **Coverage** can compare the initial markup with a rendered page. Staff can inspect the values, copy a
  limited report and recheck the page. Merchant Kit identifies its own output. Other markup is attributed to
  the theme or an app, without guessing a specific publisher. Dated Google evidence requires a matching URL or
  a single comparable variant in the selected market.

Open **View code** beside a conflicting value to inspect the product, variant, property and check time.
The highlighted line belongs to a reconstructed excerpt. Only fields from the selected block are shown.
The SKU appears only when it agrees with the Shopify variant. Line numbers count lines within the excerpt.
**Copy report** includes both values, their sources and the selected excerpt.

## Configure and operate the Worker

The app developer configures Google Cloud once per service and environment. Each store signs in to Google
independently. Store owners don't supply Cloud credentials or register developer projects. Before making the
app available to all merchants, complete Google’s external audience and verification requirements. Apps in
Testing only allow named test users.

Keep the existing [Search Console credentials and callback](search-console.md#googles-setup). Use a separate
Google Cloud project for Merchant Center so revocation doesn't cross services. Enable Merchant API, complete
[developer registration](https://developers.google.com/merchant/api/guides/quickstart/registration) and configure
the OAuth consent screen. Register the same `GOOGLE_SIGN_IN_ORIGIN` followed by `/google/callback` on the
Merchant Center web client. Set `MERCHANT_CLIENT_ID` and the secret `MERCHANT_CLIENT_SECRET`. Missing values
or reuse of the Search Console client ID disable Merchant Center. Configure `openid` alongside the service scope in each project. Google requires the `content` scope, which
permits changes. Merchant Kit uses only GET requests to read Merchant API data.
The Worker rejects redirects on Google token, identity, API and revocation requests. The browser follows
the sign-in redirects. Server requests never forward credentials to a redirect target.

Release the additive D1 schema before enabling the new Worker routes and cron tasks. Keep the previous Worker
build available for rollback. Rolling back code leaves the additive tables in place. Do not log tokens,
authorization codes, inspection payloads or product responses.

Connection, manual refresh and the daily sweep start Merchant Center jobs. Each minute the Worker claims up to
three due jobs and reads up to 12 products per job. Each page rechecks the website and account claim.
The Worker opens the storefront once per batch that needs product pages and reads each distinct product path once.
It never shares a password cookie across batches or shops. If Shopify returns 429 or 503 again after a short retry,
the Worker keeps the previous results and retries the interrupted page. A five-minute
lease allows interrupted work to resume. Retried pages wait one, four and sixteen minutes. A repeated cursor,
throttle or failed provider request leaves the last complete result visible. One unavailable product page can
stay unverified without blocking other listings. An invalid grant requires reconnection. Old jobs cannot publish
after a switch or disconnect. Product pagination is pinned to a completed refresh. Search Console follows its
[inspection cadence](search-console.md) and ignores responses from a disconnected property.

Verify a release with an authorized test account and matching storefront. Check sign-in, a processed listing,
a URL inspection, cancellation, a changed market and independent disconnects. Compare timestamps and values with
the providers. Local tests use fake Google, Shopify and storefront responses and cannot establish live access.
