# Trust signals

The theme's trust lines come from Merchant Kit's Trust signals page, not from theme settings. Staff write each signal
once in the app and pick where it shows: Product pages, Collection pages, Cart and Announcement bar are the places this
theme draws. Its Home page place is for the home page redesign, so the theme reads it nowhere yet.

`snippets/trust-signals.liquid` reads the app-owned `trust_signals` shop metafield and draws each signal in the markup
of the place that calls it:

| Place | Caller | What shows |
| --- | --- | --- |
| Product pages | the Product section's Trust signals block | icon, sentence and detail, in the list with the stock line and ships row |
| Collection pages | `sections/main-collection-banner.liquid` | icon and sentence, up to four, beside the title |
| Cart | `snippets/cart-summary.liquid` | icon and sentence, in the row under checkout |
| Announcement bar | `sections/announcement-bar.liquid` | a slide each after the bar's own announcements: icon, sentence as the title, detail as the message, and Details for a link |

## Rules

The snippet follows the rules of Merchant Kit's own blocks (`apps/merchant-kit/docs/trust-signals.md`):

- A signal shows when it's on, set to the place, lists the shopper's country or no countries, and is within its dates.
- A translation shows while it was made from the default language's sentence and detail as they are now. Otherwise
  the default language shows.
- `{free_shipping_minimum}` comes from Merchant Kit's Rewards (`storefront-rewards`), `{return_days}` from its
  Structured data (`store_facts`), and `{support_email}` and `{support_phone}` from the store details. A signal that
  uses a value the shopper doesn't have is left out, and so is the minimum for a cart in another currency, since
  Liquid can't convert it. Unknown braces stay as typed.
- A sentence with a link is a link. Store links get the market's path in front.
- Nothing renders when no signal shows, so the place keeps its layout without an empty list.

Theme code reads an app's metafields under `app--` and the app's ID, so the snippet keeps Merchant Kit's ID in one
assign at its top.

## Stories and tests

The stories read `stories/merchant-kit.json`, the signals the Pen's Fencing Club boards show, as the shop's Merchant
Kit metafields. `tests/trust-signals-liquid.test.js` covers the rules.
