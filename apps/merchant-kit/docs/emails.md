# Emails

The app's emails go out through Resend, from each shop's own verified domain, and each is a Liquid template staff can
edit on the Emails page. The code is in `worker/src/templates.ts`, `worker/src/sender.ts`, `worker/src/resend.ts` and
`worker/src/emails.ts`.

## Sending domains

Staff add a domain on the Settings page. The Worker adds it to the app's Resend account, with open and click tracking
off, and the page shows the DNS records to add, each with a copy button. Staff ask Resend to check them, and the page
follows the check until it's done. Only a verified domain sends.

- A domain belongs to one shop, so no shop can send as another. A domain already in the Resend account that the app
  didn't add is refused too.
- Staff set the name shoppers see, which is the shop's name until they do, and the mailbox, `alerts` until they
  change it.
- Replies go to the shop's contact email.
- Removing the domain removes it from Resend, and the shop's email stops until it adds one again.

## Templates

Each email has a subject and an HTML body, both Liquid ([liquidjs](https://liquidjs.com)). A shop that never edited an
email gets the app's default, in `worker/src/templates/`.

- The body's output is HTML-escaped, so a product title can't break the markup. `| raw` leaves a value as it is.
- `| money` formats an amount in cents in the shop's currency, as in Shopify's own templates.
- A filter Liquid doesn't know is an error, not nothing. A template that doesn't parse, or is too long, is refused
  when it's saved, with the part, line and column of the problem.
- Rendering is capped in time and memory.

### The back-in-stock email's values

| Value                       | What it holds                                                      |
| --------------------------- | ------------------------------------------------------------------ |
| `shop.name`, `shop.url`     | The shop's name and its storefront's address.                      |
| `product.title`             | The product's title.                                               |
| `product.url`               | The product page.                                                  |
| `product.featured_image`    | The product's main image, or nothing.                              |
| `variant.title`             | The variant's title, `Default Title` when the product has no options. |
| `variant.url`               | The product page with the variant chosen.                          |
| `variant.price`             | The price in cents, for `money`.                                   |
| `variant.inventory_quantity` | Units for sale online, or nothing when stock isn't tracked.       |
| `variant.image`             | The variant's own image, or nothing.                               |
| `unsubscribe_url`           | The shopper's unsubscribe link.                                    |

The vacation email's values are in [the vacation email](vacation-email.md#the-template).

## Editing an email

The Emails page lists each email, and its editor shows the subject and body with a live preview, rendered by the
Worker as the email would go out. Staff preview it with one of the shop's products or with sample values, at desktop
or phone width, in light or dark mode, and send it as a test to the store owner. A Liquid error shows on its line.
Saving keeps the shop's own copy; saving the default, or resetting to it, goes back to following the app's default.

## Adding an email

1. Write its default template in `worker/src/templates/` and add it to `defaultTemplates` in
   `worker/src/templates.ts`.
2. Add its preview values to `previews` in `worker/src/emails.ts`: what the Emails page renders it with.
3. Describe it for the Emails page in `admin/src/emails/emailKinds.ts`, with each value it reads.
4. Where it sends, render it with `renderTemplate` and send it with `sendBatch`, from `fromHeader` of the shop's
   verified sender.
