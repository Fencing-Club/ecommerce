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
- `assets/rewards.js` draws the bar and follows the cart. It stays under the 10KB Theme Check allows an app block's
  script, so it loads `assets/rewards-gifts.js`, the gift choice and gift line upkeep, only once there are gifts and
  the cart has items, or in the theme editor.
- `assets/rewards.css` is the Fencing Club look, in px since themes set different root font sizes. Each block's colour
  and corner radius settings set its CSS variables, and text keeps the theme's font and colour unless one is set.

## What Liquid decides

The snippet checks each reward's customer rule, and each tier's own, against the signed-in customer's tags, and gifts'
one order per customer tag, so no customer tags reach the page. It picks free shipping's minimum for the shopper's
country, or a Rest of world zone's, and each tier's own amount in the cart's currency, in cents, as `own`. It reads
each product gift's name, photo, price, stock and online store status from its product; a gift whose product can't be
found is left out, and a custom gift is available as the copy says. The browser checks the reward and tier dates,
since a page can be cached.

When only some products count toward tiers, `snippets/rewards-skip.liquid` marks each product in the cart, and the
page's own product, with whether it's left out, by matching its collections against the copy's. Liquid sees only
collections the Online Store sells, so a collection that isn't on the Online Store counts at checkout but not in the
bar.

## Following the cart

The script reads the cart the page was drawn with, then draws again after any cart change the theme makes. It hears
them by watching `fetch` and `XMLHttpRequest` calls to `/cart/add`, `/cart/change`, `/cart/update` and `/cart/clear`,
then reads `/cart.js`. A theme that redraws its cart drawer removes the embed's bar with it, so the script watches the
page and puts the bar back.

After each change it brings the cart in step with what it has earned, as checkout expects:

- A reached tier with one gift gets it: a product gift as a line with `_reward` set to the tier's ID, a custom gift as
  the tier's cart attribute holding its name.
- A tier the cart no longer reaches loses its gift line and its attribute, without a notice; the bar shows the
  distance back.
- A gift line keeps one unit, a tier keeps one gift, and lines and attributes of tiers that are gone are removed.

A product added since the page was drawn isn't marked yet, so it counts until the gift script asks the app proxy,
`/apps/merchant-kit/rewards-cart`, which answers with a Liquid template giving each cart product's collection IDs.
Shopify renders it with the shopper's own cart, so the Worker reads nothing. The script then draws again with the products
that don't count left out, and the bar's note names the collections, such as "Sale and Clearance items don't count
toward free gifts." or "Only Weapons and Uniforms items count toward free gifts." The note shows only while the cart
has a product that doesn't count.

It stops after three rounds of changes in a row, so a cart that won't change can't loop. After changing the cart
itself, it tells the theme through Horizon's `cart:update` event and Dawn's `cart-update` publish, so the theme's cart
shows the gift line, and fires `merchant-kit:rewards-cart` with the cart for other themes.

When a reached tier has a choice, the gift choice asks the shopper to pick one, and shows the chosen gift with **Change
gift** once picked. A chosen custom gift shows there even without a choice, since a theme's cart doesn't list cart
attributes. Picking replaces the tier's gift line or attribute. If that fails, the choice goes back and a message
under it says which gift couldn't be added.

## Themes with their own code

A theme that draws Rewards itself, as the Fencing Club theme does, marks its cart with `data-rewards-theme`. With that
mark anywhere on the page, the script does nothing, so the theme keeps its own bar and its own gift line upkeep even
with the embed on.

## In the theme editor

The bar shows with an empty cart, so staff see it after adding the block, and the gift choice shows the first tier
with a choice. Nothing changes the cart there. With Rewards off, the blocks say to turn it on in Merchant Kit.

## Tests

`tests/rewardsEmbed.test.ts` runs both scripts without a page and checks what they work out: the
stops, the fill and the next reward, tier dates and own amounts, products that don't count, the note and what the
proxy's answer teaches, the gift wording, and the cart changes that keep gifts in step. The look and the
theme hooks are checked in a browser on a development store. A theme app extension holds only assets, blocks,
locales and snippets, so the tests stay outside it.
