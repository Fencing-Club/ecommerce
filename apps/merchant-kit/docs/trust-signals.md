# Trust signals

The store's promises, such as free shipping over an amount, free returns or secure checkout, kept in one list. Staff
edit a promise once on [the Trust signals page](trust-signals-page.md), and every place that shows it updates: the
app's theme blocks, its Thank you page block, and a theme that reads the list in its own code, like Fencing Club's.

Shopify may wrap snippet output in HTML comments. The theme block removes them before reading amounts and
dates. It encodes resolved sentences before removing wrappers, then decodes them so literal product text
remains intact. The row escapes text once when it renders.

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

When a separate installation cannot read the Rewards minimum or approved return window, the signal using that value stays hidden. The app does not supply sample thresholds or return periods.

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

A translation belongs to the sentence and detail it was made from. The shopper sees the current regional translation,
then a current translation for the language, then the store default. Updating the source invalidates old translations.

## Places

| Place | What shows it |
| --- | --- |
| Product pages, Collection pages, Cart, Home page | The Trust signals block, added to that template in the theme editor. |
| Thank you page | Add the extension separately to Thank you and Order status in the checkout editor. |

Cart drawers in most themes can't show app blocks, so Cart means the cart page.

## The theme block

`extensions/storefront` is the app's one theme extension, which every feature's storefront blocks share. Its Trust
signals block works in any Online Store 2.0 theme and takes its fonts and colors. Its Place setting defaults to the page
it's on, or picks one, so a home page block can show the cart's signals. Settings choose a list, row or grid; icons
plain, in a circle or hidden; the detail beside, below or hidden; alignment; icon size; padding; and the store's payment
icons under the list. **This page** stays empty on other page types, including search.

The block renders `snippets/trust-signals.liquid`, which applies the rules above. Icons are SVGs generated from Lucide by
`scripts/trustSignalIcons.ts`, which also writes the admin page's copy, so both show the same shapes.

## The checkout block

`extensions/trust-signals-checkout` shows the Thank you page signals on the Thank you page and the Order status page.
The country comes from shipping, then billing, then checkout. Without any country, only unrestricted messages can appear.
A return window needs a shipping address on Thank you. Order status can show an old purchase, so the block omits
return signals and current return windows there. Review custom text for claims that depend on the original order.
Store paths retain the storefront's market prefix. Both targets use Shopify components and do not load theme CSS.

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

Native integrations opt in on their list with `data-mk-trust-native="product"`, using the place the list displays.
A reusable block can use `data-mk-trust-native="{{ block.settings.place }}"` with a saved place or schema default.
The check follows enabled sections, blocks and mounted groups in each template. Fencing Club's theme shows
the product, collection and cart places this way, with a call for each in its Trust signals block
(`packages/fc-theme-base/blocks/_trust-signals.liquid`). Its home page has no signals yet.

## Shipping and pickup

Use the product template for shipping dates, arrival estimates and pickup. These depend on stock, location and the selected variant. Fencing Club’s shipping row also checks Vacation and preorders. A custom signal is static unless it contains a supported store value. Vacation does not rewrite it. Check guarantees and fees before publishing. A return window alone establishes neither free postage nor a prepaid label.

## Access scopes

- `write_themes`, which covers reading themes, lets the page check which places the live theme shows.
- `read_legal_policies` supplies available policy shortcuts.
- `read_locales` lets it list the store's published languages for translations.

The store details and the metafields need no extra scope.

## Dynamic messages

Use [the editor](trust-signals-page.md) to add a supported output. Visual and Liquid edit one sentence or detail.
The app parses a fixed set of paths. It never executes a merchant’s Liquid template. Filters, tags, dynamic keys,
customer fields and private fields are unavailable. Use `{{ product.title }}`, `{{ product.vendor }}`,
`{{ product.selected_or_first_available_variant.title }}`, `{{ shop.name }}` or `{{ localization.country.name }}`.
Product and selected variant metafields must be public, plain text or numeric, with a supported namespace and key.
The Worker checks the definition on save. Review existing bindings before revoking storefront access.
A missing sentence suppresses the row. Staff can choose to omit a missing detail independently.

Use `{{ mk.origin }}`, `{{ mk.ship_day }}`, `{{ mk.arrival_range }}` and `{{ mk.cutoff_countdown }}` on product pages.
Assign only variants with one confirmed origin on the general shipping profile. Order routing stays in Shopify.
The app verifies up to 1,000 assigned variants per list in batches. It checks the location is active and fulfills online orders.
A warehouse can dispatch without offering pickup. The theme reads a location name or city only from a matching
public Shopify location. It hides that label when unavailable. Pickup inventory never decides shipping origin.
The calendar reads Store facts and Vacation. A missing cutoff, handling time or shipping calendar suppresses estimates.
Arrival requires one unrestricted destination with transit times. Dispatch follows the configured weekdays.
Transit counts Monday through Friday and skips closures. Each search covers 50 calendar dates. Longer estimates stay hidden.
A minimum requires one matching Rewards entry, with an unrestricted fallback for the rest of the world.
Keep the assignment current when routing, profiles, service restrictions or calendars change.
Local delivery links to a policy or page. Checkout confirms the order’s eligibility. Pickup uses
`{{ mk.pickup_name }}` and `{{ mk.pickup_time }}` from Shopify availability. Select a pickup location when several offer the same variant.
Without a selection the signal shows only a single available location. Missing pickup information stays hidden.
Inventory stays in the theme.

## Theme selectors

Both readers expose a list with `.mk-trust`. Target an individual row using `[data-signal-id="…"]`.
Rows have `.mk-trust__item` and a modifier with the signal type, such as `.mk-trust__item--local-delivery`.
Other modifiers are `shipping-and-arrival`, `ship-from`, `pickup`, `returns`, `free-shipping`, `secure-checkout`,
`payment-methods`, `guarantee` and `custom`. An untyped signal uses `custom`. The text, sentence, detail, link,
icon wrapper, payments and pickup details use `__text`, `__sentence`, `__detail`, `__link`, `__icon-wrap`,
`__payments` and `__pickup`. The pickup panel has `__product`, `__photo`, `__variant`, `__store`, `__store-name`,
`__ready`, `__address`, `__directions` and `__instructions`. The variant image takes priority over the product image.
If neither is available, the product name stands alone. To put the detail under a local delivery link, add this to the host theme.

```css
.mk-trust__item--local-delivery .mk-trust__text {
  display: flex;
  flex-direction: column;
}
```

The app block uses the container width. A grid has two columns on ordinary phones, falling to one at 260px or less.
Override `--mk-columns`, `--mk-icon`, `--mk-pad-top`, `--mk-pad-bottom`, `--mk-trust-gap`, `--mk-trust-row-gap`
and `--mk-trust-spacing` on the host. Set `--mk-trust-dialog-color` and `--mk-trust-dialog-background` together.
Theme editor choices are defaults. Keep existing class names and `data-signal-id` when editing theme code.

## Product selection

Put the picker and the block in the same product section. Use Shopify’s
[product selection event](https://shopify.dev/docs/api/storefront-events-and-actions/events/product-select)
or a cart form with the product ID and current variant. A unique form matching the initial variant can stay linked
until replaced. A failed lookup hides dependent rows. Static rows remain visible. Section refreshes retry once and
stop on removal. A static list has no polling timer.
