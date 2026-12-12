# Offers and the settings panel

Each Bundle and save offer is its own automatic discount. Create one with **Create offer** on [the Offers page](app-home.md)
or under **Discounts > Create discount**, then **Bundle and save** under FC Bundle Discounts. Choose **Automatic
discount**: product pages show only automatic offers, and the panel warns while **Discount code** is chosen. The
discount's own fields set its title, dates and combinations as for any discount. The settings panel on its page sets
the rest, and the admin saves both together. The panel makes the discount a product discount.

## Packs

A pack is a quantity and a percent off: buy 3, save 10%. An offer has at least one pack, each with a different
quantity. Quantities are whole numbers from 2, and percents whole numbers from 1 to 99. The panel saves packs from
smallest to biggest.

A pack can carry a badge, such as "Most popular", of up to 20 characters. **Preselected pack** picks the pack product
pages select when they open.

## How items count toward a pack

- **Each variant on its own**: 3 of one size make a 3-pack.
- **A product's variants together**: sizes and colors of one product count together, so a medium and two larges make
  a 3-pack.
- **Everything in this offer together**: any mix of the products the offer covers counts together.

## What an offer covers

An offer covers a product that's in one of its collections or is one of its products, unless the product is in one of
its excluded collections or is one of its excluded products. So an offer can cover:

- Collections and products together.
- Collections, less some products.
- Collections, less other collections. A product in both is left out.

An offer needs at least one collection or product to apply to. A collection or product deleted from the store drops
out of the offer the next time it's saved.

## Preview

The panel prices each pack for the offer's first product, or the first product in its first collection, at that
product's lowest price, before tax and other discounts.

## Limits

- Each collection list holds up to 100 collections: Shopify passes at most 100 IDs to the function's collection
  checks.
- The whole offer must fit in 10,000 bytes, or the function can't read it. That's about 250 products across the
  product lists. Use a collection for a long product list.

The panel won't save an offer that breaks a limit or a rule above, and marks what to fix.

## Offers that overlap

Checkout runs every active offer, and Shopify's discount combination settings decide which discounts apply together.
Two offers that don't combine on the same product give the customer the bigger discount. Product pages show only the
newest offer that covers a product; see [the storefront copy](storefront-copy.md). The panel and the Offers page warn
when offers cover the same products.
