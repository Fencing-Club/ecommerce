# Rewards on the storefront

Merchant Kit's theme app extension, `extensions/storefront`, shows Rewards in any theme that has no Rewards code of its
own. What the bar and the gift choice do, and the default look, are in [Rewards](rewards.md#on-the-storefront); this
page covers how the extension does it.

## The pieces

- **Rewards**, an app embed (`blocks/rewards.liquid`), puts the bar above the cart's items in the theme's cart drawer
  and cart page, and the gift choice below them. Its settings turn it off for either.
- **Rewards bar** (`blocks/rewards-bar.liquid`) and **Gift choice** (`blocks/gift-choice.liquid`), app blocks for any
  section that takes them, such as the product page's buy box or a cart section.
- `snippets/rewards-data.liquid` prints what the script needs as JSON: the storefront copy, the cart, the words and the
  icons. Every block prints it and the script reads the first.
- All three blocks share `assets/rewards.js`. It draws the bar and follows the cart. Theme Check limits the script
  to 10,000 bytes, including comments. When gifts are enabled, the script loads `assets/rewards-gifts.js` for gift
  selection and cart updates as soon as the cart has items or the theme editor opens.
- `assets/rewards.css` is the Fencing Club look, in px since themes set different root font sizes. Each block's colour
  and corner radius settings set its CSS variables, and text keeps the theme's font and colour unless one is set.

## What Liquid decides

The snippet checks each reward's customer rule, and each tier's own, against the signed-in customer's tags, and any selected gift recipient
tag (default `Rewards gift`), so no customer tags reach the page. The shipping minimum must be unexpired.
For Markets, the [verified flat rate](rewards-release.md#market-driven-shipping) must match the localization
market ID and shop currency. For profiles, Liquid checks the shopper's country
and then the Rest of world zone. It reads each tier's own amount in the cart's currency, in cents, as `own`. It reads
each product gift's name, photo, price, stock and online store status from its product; a gift whose product can't be
found is left out, and a custom gift is available as the copy says. The browser checks the reward and tier dates,
since a page can be cached.

Shopify can wrap rendered app snippets in HTML comments. The extension strips these wrappers from captured
eligibility flags, product exclusions and styles before using those values in comparisons, JSON or CSS.

When only some products count toward tiers, `snippets/rewards-skip.liquid` marks each product in the cart, and the
page's own product, with whether it's left out, by matching its collections against the copy's. Unresolved collection IDs or unpublished handles prevent an offer.
The app writes `$app/rewards-variants` as a list of exact product variant references together with the public copy.
Neither cart spends the theme's 20 unique `all_products` handles or searches the first 250 variants. Missing
references and subscription-only variants cannot be selected. Up to 20 product gifts can be configured.

Set **App proxy path** on each placement to the same shop path, including any custom prefix and subpath.
Rewards uses `/apps/merchant-kit` for blank or invalid settings and prepends the localized storefront root. Only a successful same-origin response can establish collection
membership for a newly added product. Missing entries, redirects and failed reads leave the product uncounted.

The storefront copy keeps tier and custom gift IDs for disabled choices. The extension clears a recognized
unavailable choice after confirming the cart is unchanged. FC offers removal in the cart. Unknown IDs stay
untouched and confer no gift. Staff review unresolved orders before packing.

## Following the cart

Use the explicit bar and choice blocks on the cart page. Verify the drawer separately. The optional embed
attempts placement only at supported containers. A product bar, a comment or an enabled embed alone cannot
prove that a shopper can choose a gift. Mark a native container with `data-rewards-theme` to leave it alone.

For native rendering, place `data-mk-rewards-slot="page-bar"`, `page-choice`, `drawer-bar` or `drawer-choice`
on a wrapper immediately around a static Liquid render. For example,
`<div data-mk-rewards-slot="page-choice">{% render 'bonus' %}</div>`. The renderer must exist.
For conditional drawers, add `data-mk-rewards-if="setting_id:enabled_value"` to the section markup.
Use `data-rewards-theme` on the native cart to keep the optional embed out. Unrecognized drawers stay unverified.

Shopify's `shopify:cart:lines-update`, `shopify:cart:attributes-update`, `shopify:cart:discount-update`
and `shopify:cart:view` events trigger a refresh after the latest operation settles.
The extension refreshes on mount, page restoration, section loads and cart events (`cart:update`, `cart:updated`,
`cart:change`). Custom themes can dispatch `rewards:refresh` on the document. The extension
keeps the latest cart read and replaces only changed Rewards content. It leaves global requests and unrelated
form fields alone. Use `--mk-panel`, `--mk-text` and `--mk-radius` on the host to override editor defaults.
For a dark panel, pair `--mk-panel` with `--mk-text`. Gift tiles use a separate
`--mk-tile`, `--mk-tile-text` and `--mk-tile-accent` for the price and unreached icons.
Pair `--mk-accent` with `--mk-on-accent` for reached markers and gift badges. Feedback uses
`--mk-error` on `--mk-error-panel`. Choose foregrounds with sufficient contrast against their respective surfaces.
Crowded markers give way to a text summary.

All choices are opt-in, including one-gift tiers. **Change gift** offers removal. Product lines use
`_mk_rewards=<tier-id>:<gift-id>` and must match the configured variant. Custom choices use
`mk_rewards:<tier-id>=<gift-id>`. Unrelated lines and attributes stay untouched. See [release checks](rewards-release.md).

## In the theme editor

The bar shows with an empty cart, so staff see it after adding the block, and the gift choice shows the first tier
with a choice. Nothing changes the cart there. With Rewards off, the blocks say to turn it on in Merchant Kit.

When changing to a product gift, the widget asks Shopify to add it before clearing the previous choice.
If Shopify refuses an out-of-stock replacement, the previous choice stays in place. After a network failure
the widget reloads the cart or redraws its last available state and enables the controls. Only the latest cart
read updates the widget. A failed script download can retry on the next cart change.

## Tests

`tests/rewardsEmbed.test.ts` checks the byte size of the shared script and runs both scripts without a page. It checks the
stops, the fill and the next reward, tier dates and own amounts, products that don't count, the note and what the
proxy's answer teaches, the gift wording, and the cart changes that keep gifts in step. The look and the
theme hooks are checked in a browser on a development store. A theme app extension holds only assets, blocks,
locales and snippets, so the tests stay outside it.
