# Emails

The app's emails go out through Resend, from each shop's own verified domain or the app's address, and each is a
Liquid template staff can edit in the [email editor](email-editor.md). The emails and their variables are listed in `shared/emailKinds.ts`; the
code is in `worker/src/templates.ts`, `worker/src/emails.ts`, `worker/src/sender.ts` and `worker/src/resend.ts`.

## Who email comes from

A shop's email comes from the app's address, the `DEFAULT_SENDER` var in `worker/wrangler.jsonc`, with the shop's
name, until the shop verifies a domain of its own. The app's address is on `mail.betterapps.io`, a domain in the app's
Resend account whose DNS records are in the betterapps.io Cloudflare zone. Replies go to the shop's contact email
either way.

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
