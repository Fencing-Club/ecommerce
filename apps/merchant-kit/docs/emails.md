# Emails

The app's emails go out through Resend, from each shop's own verified domain or the app's address.
[Scheduled structured data summaries](structured-data-issues.md) and [Order Merge alerts](order-merge.md#shipment-alerts) use fixed staff emails. Order Merge requires a verified domain. Each shopper email is a
Liquid template staff can edit in the [email editor](email-editor.md). The emails and their variables are listed in `shared/emailKinds.ts`; the
code is in `worker/src/templates.ts`, `worker/src/emails.ts`, `worker/src/sender.ts` and `worker/src/resend.ts`.

## Who email comes from

A shop's email comes from the app's address, the `DEFAULT_SENDER` var in `worker/wrangler.jsonc`, with the shop's
name, until the shop verifies a domain of its own. The app's address is on `mail.betterapps.io`, a domain in the app's
Resend account whose DNS records are in the betterapps.io Cloudflare zone. Customer replies use the public store contact email unless the owner sets a reply address in Settings.

## Sending domains

Staff add a domain on the Settings page. The Worker adds it to the app's Resend account, with open and click tracking
off, and the page shows the DNS records to add, each with a copy button. Staff ask Resend to check them, and the page
follows the check until it's done. Once it's verified, the shop's email comes from it.

- A domain belongs to one shop, so no shop can send as another. A domain already in the Resend account that the app
  didn't add is refused too, the app's own among them.
- Staff set the name shoppers see, which is the shop's name until they do, and the mailbox, `alerts` until they
  change it.
- Removing the domain removes it from Resend, and the shop's email comes from the app's address again.
- A domain Resend no longer has, as after it was removed there or the app moved to another Resend account, is
  forgotten the next time the Settings page loads, so the shop can add it again.

## Templates

Each email has a subject and an HTML body, both Liquid ([liquidjs](https://liquidjs.com)). A shop that never edited an
email gets the app's default, in `worker/src/templates/`.

- The body's output is HTML-escaped, so a product title can't break the markup. `| raw` leaves a value as it is.
- `| money` formats an amount in cents in the shop's currency, as in Shopify's own templates.
- A variable or filter the email doesn't have is an error, not nothing.
- Rendering is capped in time and memory.

### What a template must pass

Saving and sending a test check a template first, and refuse it with each part's problem: its line and column when
Liquid knows them, and a code the editor turns into words (`TemplateProblem` in `shared/emailKinds.ts`).

- Neither the subject nor the body is empty, and together they fit `maxTemplateLength`.
- Both parse, and render with every sample.
- Each required variable is used as it must be in every sample: a required link is some link's address, so one in an
  HTML comment or in a branch a sample skips doesn't count, and a shown variable appears in the email.

A save names the version it replaces. When another save got there first, it's refused with that save's time, and the
next save replaces it. A save that matches the default goes back to following the app's default.

### The back-in-stock email's variables

| Variable                     | What it holds                                                          |
| ---------------------------- | ---------------------------------------------------------------------- |
| `shop.name`, `shop.url`      | The shop's name and its storefront's address.                          |
| `product.title`              | The product's title.                                                   |
| `variant.title`              | The variant's title, `Default Title` when the product has no options.  |
| `variant.url`                | The product page with the variant chosen.                              |
| `variant.price`              | The price in cents, for `money`.                                       |
| `variant.inventory_quantity` | Units for sale online, or nothing when stock isn't tracked.            |
| `variant.image`              | The variant's image, else the product's, or nothing.                   |
| `unsubscribe_url`            | The shopper's unsubscribe link. Required as a link.                    |

Its samples are a variant low on stock and a product without options. Its recent data is the variants shoppers asked
about last, each with its latest request's address. Previews and tests use an unsubscribe link that stops nothing.

The vacation email's variables are in [the vacation email](vacation-email.md#the-template).

## Adding an email

1. Add it to `emailKinds` in `shared/emailKinds.ts`: its variables, which are required, and its samples' ids.
2. Write its default template in `worker/src/templates/` and add it to `defaultTemplates` in
   `worker/src/templates.ts`.
3. Add its data to `emailData` in `worker/src/emails.ts`: each sample's values, its recent data, and the values of
   one of those.
4. Add the page it belongs to in `admin/src/emails/emailKinds.ts`, and its words under `emails.kinds.<kind>` in
   `admin/locales/en.default.json`: its name, its variables' descriptions, why each required one is needed, and its
   samples' names. Put an `EmailCard` for it on that page.
5. Where it sends, render it with `renderTemplate` and send it with `sendBatch`, from `fromHeader` of the shop's
   sender.

## Storefront identity and language

In **Settings**, the store owner can open **Edit branding** to save an email profile for that store.
The profile can supply an HTTPS logo, contrasting colors and relative contact and privacy links.
The monochrome Back in Stock email also displays a postal address only when the owner explicitly includes it. Changing the address clears the checkbox.
The unsubscribe page uses the same profile. Without a profile, both use neutral defaults.

Order Merge, Back in Stock and Vacation use the store’s saved logo and colors first. Missing values come
from that store’s public Storefront API. A locked storefront or failed lookup leaves the store name and
neutral colors. The cache lasts up to a day for successful reads and 15 minutes for unavailable branding.

Changing only the subject keeps the default body linked to the store’s current profile. Preview, test and
delivery resolve the managed `email_logo` variable on the server. Changing or removing the logo updates
templates that use this variable, including customized bodies. Hand-authored images and copy remain as written. Each managed color scheme follows the store until the merchant changes it in the editor. Reset the template to pick up the whole current default.

Sender mailboxes are kept separately in the shop’s verified sending domain settings.

Restock alerts keep the signup language, country, locale root and signed proxy prefix. An alternate storefront
host must match a published HTTPS market root for the same country, locale and path at send time.
Use **Allow Markets access** to grant optional `read_markets`. Without it or a matching root, links use
the primary domain. The unsubscribe
page returns to the current storefront root. An old signed link must match a request at that store.
A successful old-link unsubscribe can be repeated for 90 days. Opening the link never unsubscribes anyone.

Default copy is English. Prices use the signup locale or the order’s customer locale. Vacation uses the order’s
presentment currency. The default templates omit missing or unsupported prices. A shop can translate its
saved Liquid template. The editor does not translate content automatically.

## Delivery safety and recovery

Only the store owner can read DNS records, verify a domain, edit its mailbox, change branding or remove
a claim. International domain names are stored as ASCII. For related stores, verify a different subdomain
for each. Repeating the same request returns the existing claim. A stale unverified claim can be released
after 30 days only if the provider confirms that the old record is gone. Never reuse its verification.
If the provider created an orphaned domain during an interruption, have the account administrator verify
ownership and clear the orphan before adding it again.

Every group refreshes the provider’s current domain ID, name and verification. A missing domain or lost
verification selects the shared sender with the shop name. Provider outages and mismatched claims block
sending until the shop can be checked. Back in Stock, Order Merge and Vacation use the shared reply setting.
Clearing it restores Shopify’s public contact email. If neither address is available, the message omits
Reply-To and a reply goes to the sender. The administrative address is reserved for requested tests and
internal reporting. Only staff who can send tests see their destination. Order Merge deliveries pause
when the shop loses verification. Staff alerts use the Order Merge name and icon.

Each shop has separate one-minute delivery allowances of 1,000 restock emails, 500 Vacation emails, 20 issue
alerts and 10 tests. Five provider failures delay that feature for the remainder of the minute. Settings
shows delivery delays on load. Restock retries recheck inventory and ownership. Signed hard bounces and
complaints stop other pending restock alerts to the address at that store. Existing webhook subscriptions
must include `email.complained` for complaint handling. The app leaves existing subscriptions intact.
