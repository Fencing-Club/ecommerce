# The Structured data page

The admin page where staff see and edit what search engines learn about the store. It lives in
`admin/src/structured-data` and is listed in the app's menu as **Structured data**. Its design is on the Merchant Kit
page of the Fencing Club Pen file (Structured data / Desktop / Set up).

## What it shows

- **Store details**: the store's name, brand, email, phone, refund policy and address, read from Shopify. Each row
  links to the admin settings that set it; the page doesn't edit them. Reading the refund policy needs the
  `read_legal_policies` scope. The address shows as seen by search engines only when
  customers can visit.
- **Returns**: empty, with **Add return policy**, until staff add one. A store that hasn't said isn't the same as one
  that takes no returns, so the page never assumes either. A new policy starts at 30 days, by mail, from the countries
  the store ships to.
- **Shipping**: the order cutoff, in the store's time zone, and the dispatch days. Fulfillment time and the zones and
  rates of the general shipping profile come from Shopify and are read-only. Staff enter each zone's business days in
  transit, since Shopify doesn't share carrier times with apps.
- **Holidays and closures**: each closure's dates and when orders placed during it ship, which is the next dispatch day
  unless staff set a date. A vacation from Vacation mode shows as one more row, read-only, with a link to that page.
- **Customer support**: when the store's email and phone are answered, and other contacts such as a sales team.
- **Opening hours**: whether customers can visit, and each day's hours. Closing at midnight is saved as 23:59.
- **App embed**: whether the embed is on in the live theme, from the storefront check. When it's on, **Test with
  Google** opens Google's Rich Results Test on the home page and **View code** shows the markup the embed adds. When
  it's off, **Turn on app embed** opens the theme editor at the embed.
- **What search engines see**: the saved facts in plain words, one line each, updated as staff type.
- **Issues**: in the aside, the errors and warnings the latest [structured data check](structured-data-issues.md)
  found, and on how many pages, with **View all** opening [the Issues page](structured-data-issues-page.md). The
  first time it loads, it starts the shop's first check.

Banners lead the page when the storefront check finds the embed off, or finds other markup that describes the store or
gives products their own return policy or shipping (see [structured data](structured-data.md)). **View its code** shows
that markup.

## Saving

Edits show Shopify's save bar. **Save** checks the form first and marks each field to fix; nothing saves until all of
them pass. Saving runs the same sync as the daily job (`shared/storeFactsSync.ts`): it puts Shopify's latest zones,
rates and fulfillment time beside what staff entered, and writes the metafield only when something changed. Opening the
page runs it too, so the page always starts from Shopify's current settings. See [store facts](store-facts.md).

## Where things are

- `StructuredDataPage.tsx`: the page and its sections.
- `StructuredDataDialogs.tsx`: the return countries, closure, contact and code dialogs.
- `StructuredDataFields.tsx`: the checkbox rows and time fields the page and dialogs share.
- `factsForm.ts`: the form's draft, its checks, and how it turns back into store facts.
- `summary.ts`: how the page words facts, including the What search engines see lines.
- `structuredDataApi.ts`: the store's details from the Admin API, and the storefront check from the Worker.
- `admin/tests/factsForm.test.ts`: the form's round trip and checks, ship dates, and the summary's wording.
