# Trust signals

The store's promises, such as free shipping over an amount, free returns or secure checkout, kept in one list. Staff
edit a promise once on [the Trust signals page](trust-signals-page.md), and every place that shows it updates: the
app's theme blocks, its Thank you page block, and a theme that reads the list in its own code, like Fencing Club's.

## The list

Each signal has an icon, a sentence, an optional detail line and an optional link, the places it shows, the shopper
countries that see it (or every shopper), optional start and end times, an on or off switch, and translations. The
list's order is the order every place shows them.

It's stored as JSON in the app-owned shop metafield `$app.trust_signals`, declared in `shopify.app.toml` with storefront
read access, so Liquid and checkout read it without an API call. `shared/trustSignals.ts` holds the shape, its limits
and the rules every reader shares.

- **Versioned:** the JSON carries a `version`. Adding an optional field keeps it; renaming or removing a field, or
  changing what one means, bumps it. Readers skip a version they don't know, and the admin won't overwrite one.
- **One bad entry can't hide the rest:** a reader leaves out a signal that doesn't parse and shows the others.
- **Saving checks for changes:** the page saves with the digest it loaded, so a save never overwrites someone else's.

## Store values

A sentence or detail can insert a value the store already keeps, written in braces, so an amount stated in two places
can't drift apart:

| Value | Comes from |
| --- | --- |
| `{free_shipping_minimum}` | The free shipping minimum for the shopper's country in [Rewards](rewards.md), in the store's currency. |
| `{return_days}` | The return window in Structured data's store facts, for the shopper's country. |
| `{support_email}` | The store's contact email in Shopify's store details. |
| `{support_phone}` | The store's phone in Shopify's store details. |

A signal is hidden from a shopper who doesn't have a value it uses: it isn't set, Rewards' dates or customer rule
leave them out, their country has no minimum or return window, or their cart is in another currency. A promise never
shows with a blank or a wrong number. `shared/trustSignalValues.ts` holds these rules, and the Liquid follows the same
ones.

## Translations

A translation belongs to the sentence and detail it was made from. Once the default language's text changes, shoppers
in that language see the default language until staff update the translation, so a promise is never out of date in one
language only.

## Places

| Place | What shows it |
| --- | --- |
| Product pages, Collection pages, Cart, Home page | The Trust signals block, added to that template in the theme editor. |
| Announcement bar | The Trust signals bar, added to the header group. |
| Thank you page | The checkout block, added in the checkout editor. It also shows on the Order status page. |

Cart drawers in most themes can't show app blocks, so Cart means the cart page.

## The theme blocks

`extensions/storefront` is the app's one theme extension, which every feature's storefront blocks share. Both trust
signals blocks work in any Online Store 2.0 theme and take its fonts and colors.

- **Trust signals:** its Place setting defaults to the page it's on, or picks one, so a home page block can show the
  cart's signals. Settings choose a list, row or grid; icons plain, in a circle or hidden; the detail beside, below or
  hidden; alignment; icon size; padding; and the store's payment icons under the list. The defaults match Fencing
  Club's trust items.
- **Trust signals bar:** the Announcement bar signals, side by side on wider screens and one at a time on phones, with
  background and text colors. With nothing to show, it takes no space.

Both render `snippets/trust-signals.liquid`, which applies the rules above. Icons are SVGs generated from Lucide by
`scripts/trustSignalIcons.ts`, which also writes the admin page's copy, so both show the same shapes.

## The checkout block

`extensions/trust-signals-checkout` shows the Thank you page signals on the Thank you page and the Order status page.
The shopper's country is the order's shipping country, else its billing country, else checkout's.

Checkout gives an extension neither the store's currency, its contact email and phone, nor the customer's tags. So a
signal that uses `{free_shipping_minimum}`, `{support_email}` or `{support_phone}` doesn't show there; the page says
so when one is set to Thank you page.

The block reads the list as an app metafield, which checkout gives only to apps with protected customer data access;
see [releasing](releasing.md#protected-customer-data). Checkout hands over app metafields after the page opens, so the
block draws again whenever the list, its settings, the language or the shopper's country changes. Its name in the checkout editor is plain text in
`shopify.extension.toml`, because the editor shows a `t:` key there as it is.

## Themes with their own code

A theme can read the list in its own markup instead of using the blocks. Its code reads the metafield under the app's
namespace, `shop.metafields['app--<app id>'].trust_signals`, and must apply the same rules: on, place, country, dates,
store values and current translations.

The page detects this. When a theme file reads `trust_signals`, each `render 'trust-signals', place: '…'` call names a
place the theme shows itself; code that names no place counts for every place. Fencing Club's theme shows
the product, collection, cart and announcement places this way: its Trust signals block
(`packages/fc-theme-base/blocks/_trust-signals.liquid`) has a call for each of the first three, and its announcement
bar one for the last. Its home page has no signals yet.

## Access scopes

- `read_themes` lets the page check which places the live theme shows.
- `read_locales` lets it list the store's published languages for translations.

The store details and the metafields need no extra scope.
