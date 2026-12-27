# Offers and the settings panel

Each Bundle and save offer is its own automatic discount. Create one with **Create offer** on [the Offers page](app-home.md)
or under **Discounts > Create discount**, then **Bundle and save** under Merchant Kit. Choose **Automatic
discount**: product pages show only automatic offers, and the panel won't save while **Discount code** is chosen. The
discount's own fields set its title, dates and combinations as for any discount. The settings panel on its page sets
the rest, and the admin saves both together. The panel makes the discount a product discount.

## Packs

A pack is a quantity and a discount on each item: buy 3, save 10%, or buy 5, save $2 each. An offer has at least one
pack, each with a different quantity. Quantities are whole numbers from 2. The panel saves packs from smallest to
biggest.

Select the trash button beside a pack, product, or collection to take it out of the draft. Save the discount to apply the
change, or discard your edits to keep the existing offer.

**Discount type** sets the kind of discount for all of an offer's packs:

- **Percentage**: a whole number from 1 to 99.
- **Fixed amount off each item**: an amount in the store's currency with up to two decimal places.
  Use whole amounts for currencies such as JPY. Checkout converts fixed discounts at the cart rate and rounds
  to the cart currency’s smallest unit. It never takes an item below zero,
  and the panel warns about each pack whose amount makes any product the offer covers free, at that product's lowest
  price.

Changing the discount type clears the packs' values, since a percentage and an amount don't convert.
If a larger pack gives a smaller discount per item, the panel warns before saving. Checkout still uses the
highest quantity the customer reaches. Existing offers keep their pack values.

Give any pack a short label, including **Buy 1**. A label can be a name like **Team pack** or a note like
**Most popular**. Leave it empty to skip the bubble. Labels allow up to 40 characters on one line and have no
effect on the discount. **Preselected pack** sets the starting choice on themes that support preselection.
Each is optional.

## How items count toward a pack

- **Each variant on its own**: 3 of one size make a 3-pack.
- **A product's variants together**: sizes and colors of one product count together, so a medium and two larges make
  a 3-pack.
- **Everything in this offer together**: any mix of the products the offer covers counts together.

New offers count a product's variants together.

## What an offer covers

An offer covers a product that's in one of its collections or is one of its products, unless the product is in one of
its excluded collections or is one of its excluded products. So an offer can cover:

- Collections and products together.
- Collections, less some products.
- Collections, less other collections. A product in both is left out.

**Applies to** has two boxes: **Included**, every product in its collections plus its products, and **Excluded**,
which never get the discount, even in an included collection. Above them, the panel says how many products get the
discount, and warns when exclusions leave none. An offer needs at least one collection or product to apply to. If Shopify can’t return a product or collection, review the selection
before saving. Publish included and excluded collections to the Online Store for storefront display. The Excludes lists appear with **Add exclusions**, or by themselves once an
offer excludes something.

## Preview

Below the product selection, the panel prices each pack for the offer's first eligible product, or the first product in its first
collection, at that product's lowest price, before tax and other discounts. The preview rounds the percentage saving down to the
currency’s smallest unit per item. **Each** is the item's price less its saving, and the total is
that times the pack's count.

The first row, **Buy 1** in grey, is the regular price. Each pack's saving is in a green badge, or a red one when the
pack makes the item free.

## Limits

- Each collection list holds up to 100 collections: Shopify passes at most 100 IDs to the function's collection
  checks.
- The whole offer must fit in 10,000 bytes, or the function can't read it. That's about 250 products across the
  product lists. Use a collection for a long product list.

The panel won't save an offer that breaks a limit or a rule above, and marks what to fix.
If saved settings cannot be read, reload them before editing. The panel blocks saving until they load. A failed
coverage check or a scan that reaches 2,000 products disables automatic removal of overlapping products.

## Codes and other order discounts

An offer's Combinations setting decides whether it stacks with order discounts, such as a code for 10% off the order.
When it doesn't, checkout gives the shopper whichever saves more. Product pages hide Bundle and save while the cart
has an order discount that saves at least as much on the product as the offer's biggest pack; see the theme's
[buy box modules](../../../packages/fc-theme-base/docs/shopify-buy-box-modules.md).

## Offers that overlap

Checkout runs every active offer. Two offers that don't combine on the same product give the customer the bigger
discount, but product pages show only the newest offer that covers it, so the price can change at checkout. The app
finds these products by reading each offer's collections and products, up to 2,000 products. If coverage is incomplete, review the
selection manually. Automatic fixes require a complete scan. Offers whose dates never
meet, such as a sale that starts when a regular offer ends, don't count as overlapping.

- [The Offers page](app-home.md) has a banner when offers share products. Its dialog asks which offer keeps each set
  of shared products, starting with the active one product pages show, shows what changes, and saves every change at
  once, with **Undo** after.
- The panel shows a banner when other offers cover some of the offer's products, with **Remove them from this offer**.
  It changes the form and says how many products it took out; save the discount to keep it.

Keeping products in one offer takes them out of the others:

- A product another offer picked comes off its product list.
- When the kept offer includes a collection and covers every product in it that the other offer covers, the other
  offer excludes the whole collection. Products added to the collection later then stay with the kept offer.
- Any other product goes on the other offer's excluded products.
