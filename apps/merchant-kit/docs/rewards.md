# Rewards

Built. Checkout's three functions and the settings they read are in `shared/rewards.ts`,
`shared/rewardsCheckout.ts` and `extensions/rewards-*`. [The Rewards page](rewards-page.md) and
[the sync Worker](sync-worker.md) keep the storefront copy in step, [the theme app extension](rewards-storefront.md)
shows it, and the Worker records the orders that [results](#results) add up (`shared/rewardsResults.ts` and
`worker/src/rewardResults.ts`).
This page is the spec for what Rewards does; [the Rewards page](rewards-page.md) covers the admin page staff set it on.

Rewards gives shoppers free shipping or a free gift once their cart reaches an amount. Staff set both on one Rewards
page, with dates and customer rules if they want them, and see what each reward costs against the sales it brings.
Free shipping is a rate in the store's own shipping settings, kept in step both ways. Gifts come from a discount the
app makes. The app also keeps a copy of both for the storefront to show progress. Nothing is built in: every amount,
zone, gift and word comes from the store.

## Free shipping

Free shipping is a $0 rate in **Settings > Shipping and delivery**, with a minimum order price, in each zone it covers.
The Rewards page edits that rate, and a change made in the shipping settings shows on the Rewards page, so the two
never disagree.

- **Minimum order total:** the rate's price condition. Shopify compares it with the cart total after discounts and
  before tax, so a code can take a cart below it.
- **Rate name:** what shoppers see at checkout, such as Free shipping.
- **Shipping zones:** the zones in the store's shipping profiles, each with its countries.

A store can have more than one shipping profile. Rewards puts the rate, with the same name, in the chosen zones of
every profile. Shopify adds rates with the same name together across profiles, so a cart with products from two
profiles still ships free. A price condition compares the whole cart's total.

### Keeping in step

- The page reads the rates from the shipping profiles each time it opens. A minimum, name or zone changed in the
  shipping settings shows there.
- A zone whose minimum was changed in the shipping settings keeps it. Its row on the page shows the difference and
  offers the page's minimum instead.
- Deleting the rate from every zone in the shipping settings turns free shipping off on the page, with a note saying
  why.
- On first visit, the page looks for $0 rates with a minimum already in the shipping settings. Turning free shipping
  on takes them over instead of adding a second free rate.
- Turning free shipping off makes the rates inactive, keeping their minimum and zones for next time.

## Gifts

A tier is an amount and the gifts a shopper can choose from once the cart reaches it. Each tier the cart reaches earns
one gift, so a cart past two tiers gets two. A tier with one gift needs no choice; with two or more, the shopper picks
one.

Each gift is either a product or a custom gift, and has:

- **Short description:** one line, such as what's in a set.
- **Items in the gift:** how many things it is, 1 unless set, so the storefront words it right. One reads "a free
  Journal"; more read "free Point Protectors", with the name written as a plural.
- **On or off:** an off gift is kept but not offered. A tier with no gift on offer isn't offered either.

Tier amounts are in the store's currency, to the cent, and each tier's is different.

**Offer gifts** turns gifts off and on as a whole. Off deactivates the Rewards discount and keeps the tiers.

### Product gifts

Staff pick a product variant. Its name, photo and price come from the product, and Shopify tracks its stock, so a gift
that's out of stock isn't offered until it's back. Any product can be a gift, whether the store also sells it or not.
A product given only as a gift must still be published to the Online Store, or the cart can't add it, so it isn't
offered until it is. A gift whose product is deleted isn't offered either; the app keeps the gift's name so the page
can still say which one it was.

The storefront adds a product gift to the cart as its own line, with the line property `_reward` set to the tier's ID.
Checkout makes that line free, so the order shows the gift and its stock goes down. A unit of the same product without
the property is a normal purchase.

### Custom gifts

A gift that isn't a product, such as a sticker pack, has a name, a photo, which the page uploads to the store's Files,
a value, shown struck through beside Free, and what the whole gift costs, for [results](#results). Only the name is
required. Its name reads like a product title, such as Club Socks, since the cart shows names as typed.

The storefront saves the shopper's choice as a cart attribute named for the tier, and the order shows it under
Additional details. Packing slips and invoices don't show Additional details, so with **Add custom gifts to orders**
on, as it is by default, [the sync Worker](sync-worker.md) adds the gift to the order as a free item when the order
comes in (`orders/create`). The item has the gift's name, isn't taxed and ships with the order, so whoever
packs the order sees it with the rest. With the setting off, they add the gift from Additional details.

- The Worker adds a gift only when the attribute for its tier names one of that tier's custom gifts, since shoppers
  can set cart attributes themselves.
- One order edit adds all of an order's gifts, and doesn't email the shopper.
- A gift the order already has as a custom item isn't added again, so an event the queue delivers twice adds it once.
- Shopify won't let apps edit some orders, such as cancelled or archived ones. Those orders get no gift item, and the
  gift stays under Additional details. The Worker logs a warning with Shopify's reason and doesn't try again, since a
  retry can't help. Any other failure leaves the event in the queue, to be tried again.
- The event carries only the order's ID. The Worker reads the order from the Admin API and keeps nothing.

### Custom gifts' stock

Staff can track a custom gift's stock with **Track stock** and how many are **In stock**, a whole number from 0. The
count lives in [the sync Worker's database](database.md), not in the settings, and the page sends only the counts staff
changed, so a save never undoes what orders took meanwhile.

- A new order (`orders/create`) whose tier attribute names a tracked gift takes one, whether or not the gift is added
  to the order as an item. An order takes a gift once, however often its event comes, and never below 0.
- A cancelled order (`orders/cancelled`) puts back what it took, once.
- At 0 the gift isn't offered: checkout's settings leave it out, the storefront copy marks it unavailable, and the page
  shows it out of stock. A tier whose gifts are all out isn't offered. When a gift runs out or comes back, the Worker
  writes checkout's settings and the storefront copy again.
- Untracking a gift drops its count and the orders that took from it, so a later cancellation puts nothing back.
- The Worker keeps only the order's ID and the gift it took, and drops them when Shopify erases the order with its
  customer's data (`customers/redact`). A shop that tracks no stock reads nothing more of its orders.

## Dates

Free shipping and gifts can each have a start and an end, in the store's time zone, or run until turned off. Outside
its dates a reward doesn't show on the storefront and checkout doesn't give it.

- **Gifts:** the Rewards discount's own start and end dates.
- **Free shipping:** shipping rates have no dates, so [the sync Worker](sync-worker.md) makes the rates active at the
  start and inactive at the end, within five minutes. The storefront checks the dates itself, so the bar is exact.
- **One tier:** a tier can have dates of its own, on top of the gifts' dates, from **Set dates and customers** in its
  menu. Functions can't read the time and the validation's input query has no room for a date check per tier, so the
  sync Worker writes checkout's settings again within five minutes of a tier's start or end, with no gifts for a tier
  outside its dates. The storefront checks a tier's dates itself. A tier whose dates fall outside the gifts' dates is
  never offered, and the page says so.

## Customers

Each reward is for everyone, for customers with any of a list of tags, or for customers with none of them, such as
leaving out wholesale. Checkout only knows a signed-in customer's tags, so a guest counts as having no tags.

- **Gifts:** the Rewards discount reads the customer's tags. A tier can also have a rule of its own, on top of the
  gifts' rule, such as a tier only for customers tagged Club member. A customer needs to pass both.
- **Free shipping:** a delivery customization, from a third function, hides the free rate from customers the rule
  leaves out.

Gifts can also be limited to one order per customer. When an order with a gift comes in, the sync Worker tags the
customer `Rewards gift`, and the discount leaves out customers with that tag. A guest can't be limited, since checkout
can't tell who they are.

## How the cart counts

Each reward counts what checkout counts for it, and the storefront counts the same way:

- **Free shipping:** the cart total after discounts and before tax, as Shopify does for every rate.
- **Gifts:** the cart's subtotal before discounts, leaving out gift lines, gift cards and products that don't count
  toward tiers. Gifts ship with the order, so a gift card alone doesn't earn one. Neither function can see an order
  discount such as a code, so this is the only total checkout can check for a gift.

So a code can take a cart below free shipping but never below a gift tier. A store that doesn't want a large code to
earn a gift too sets that code not to combine with product discounts; the shopper then picks the code or the gift.

### What counts toward tiers

**Counts toward tiers** decides which products count toward gift tiers: all products, all products except those in
some collections, such as Sale, or only products in some collections. Free shipping still counts the whole cart, since
its rate's price condition does.

- Both functions ask whether each line's product is in any of the collections with `inAnyCollection`.
- The storefront knows the collections of the products on the page from Liquid, and asks
  [the app proxy](rewards-storefront.md#following-the-cart) about products added since. While the cart has a product
  that doesn't count, a note under the bar's message says which collections do or don't, such as "Sale items don't
  count toward free gifts."
- A collection deleted from the store drops out of the rule.

### Other currencies

Staff set amounts in the store's currency. Where the store sells in other currencies, each tier can also have an
amount of its own in each, in the page's **Other currencies** section, such as CA$250.00 for the $175.00 tier. A cart
in a currency with its own amount compares its subtotal with that amount as it is. A blank amount converts at the rate
Shopify uses for that cart, so the bar and checkout agree:

- The discount and the validation compare the subtotal with a tier's own amount in the cart's currency, from
  `cart.cost.subtotalAmount.currencyCode`, or convert the tier's amount with the input's `presentmentCurrencyRate`.
- Free shipping always converts: Shopify sets a rate's minimum in the store's currency, and converts it for each
  market itself.
- The storefront uses the tier's own amount, or converts with the cart's rate from Shopify, never a rate of its own.
- After a refund, Results measure the order the way checkout did. See [refunds](#refunds).

The page lists the store's enabled presentment currencies. In each currency a tier's own amount must be more than that
of the nearest lower tier with one. An amount for a currency the store no longer sells in drops out on the next save.

## At checkout

Free shipping needs nothing at checkout beyond the rate itself.

For gifts, the app makes one automatic discount, Rewards, from the `rewards-discount` function on the
`cart.lines.discounts.generate.run` target. It exists while at least one tier does. It reads what checkout needs from
the discount's `$app` `rewards-configuration` metafield. For each tier the counted subtotal reaches, it takes 100% off
one unit of the first line whose `_reward` names that tier and whose variant is one of its gifts that's on. A customer
the gifts' rule leaves out, or one tagged `Rewards gift` when gifts are one order per customer, gets none, and a
customer a tier's own rule leaves out gets none from that tier.

The same metafield holds the input variables both functions' queries use: `tags`, every tag the rules name, for one
`hasTags` on the customer, and `collectionIds`, the counting collections, for `inAnyCollection` on each line's product.

The discount combines with product, order and shipping discounts. Bundle and save leaves gift lines out of its pack
counts, so a free gift never completes a pack.

A cart and checkout validation, the `rewards-validation` function, stops checkout when a gift no longer earns its
place:

- a gift line whose cart dropped below the tier, whose gift was turned off, that holds more than one unit, or that
  isn't free, such as when a code that doesn't combine with Rewards replaced it, or the dates or customer rule leave it
  out. A line is free when its discounts cover it. That's the Rewards discount, or another discount that makes the gift
  free just as well; telling them apart would take each discount's metafield, which the input query can't afford.
- a custom gift's cart attribute set while the cart is below that tier, the gift is off or out of stock, the dates have
  passed or a rule leaves it out. Shoppers can change cart attributes themselves, so checkout checks them too. The
  attribute is named for the tier's amount, such as `Free gift at $175`, and the copy gives each tier's name.

It checks only checkout, never the cart, so a shopper can always change the cart to fix it. Its message names the
gift and asks the shopper to remove it, or the code. Messages are in English for now. The storefront removes such
gifts itself when the cart changes, so the validation is a backstop.

Free shipping's customer rule is a delivery customization, the `rewards-delivery` function, which hides the rate by
its name from customers the rule leaves out. It exists only while free shipping has a rule.

The page keeps the discount, the validation and the delivery customization in step with the settings on each save.
If someone deletes the discount or turns the validation off, the page doesn't undo it by itself; it shows a banner
instead.

## Results

The Rewards page shows what each reward cost against the sales it came with, over the last 7, 30 or 90 days. Two
figures set the rewards against the whole store:

- **Average order value:** across all the store's orders in the period, against the 90 days before Rewards started,
  which is when the Worker recorded its first rewarded order. It compares only when the period and the 90 days before
  each have at least 30 orders.
- **Reward cost:** what every reward in the period cost, the sum of the table's Cost column, as a percentage of the
  store's net sales: all its orders after discounts and refunds, before shipping and tax.

The Worker reads both from Shopify's reports with ShopifyQL, which needs the `read_reports` scope. When it can't read
them, as before the store approves that scope, the page shows the table alone. Then, for free shipping and for each
tier:

- **Orders:** orders that got the reward.
- **Sales:** those orders' sales, after refunds.
- **Cost:** what the store gave away.
- **% of sales:** cost as a percentage of sales.

A gift's cost is Shopify's cost per item for a product gift's variant, or the cost entered for a custom gift.
Free shipping's cost is what the order would have paid without it: the cheapest other rate in its zone for that order,
worked out from the zone's own rates. Carrier-calculated rates can't be priced after the fact, and some gifts have no
cost, so the page says how many orders it couldn't price, and why.

[The sync Worker](sync-worker.md) records each order that got a reward when it comes in (`orders/create`): its ID,
date, sales, what gift tiers count from it, the rewards it got, and each one's cost and amount at the time, in
[its own database](database.md). It keeps no customer details, and a cancelled order (`orders/cancelled`) drops out, as
does one Shopify erases with its customer's data (`customers/redact`). Results start when Rewards does.

### Refunds

When a rewarded order is refunded (`refunds/create`), the Worker reads it again and keeps its amounts as they now
stand. Its rewards and their costs stay as they were. An order refunded in full stays in Results with what's left of
its sales.

When refunds take an order below the amount a reward it got needed, the Worker tags it `Below rewards tier`. Under the
table, Results count the period's orders refunds took below their tier, with a link to Orders filtered by the tag. Each
reward is measured its own way, as at checkout: a gift's tier by the subtotal before discounts, without gift lines,
gift cards and products that don't count toward tiers, and free shipping by the subtotal after discounts. Whether an
order is below its tier is worked out when Results are read, from the order's amounts and each reward's amount at the
time.

What counts toward tiers is decided once, when the order comes in. With a counting rule, the Worker asks the Admin API
whether each line's product is in any of the rule's collections, and keeps the lines that didn't count. A refund then
counts the rest, even if staff have changed the rule or the collections since.

An order paid in another currency is measured in that currency when its tier had an amount of its own in it, as checkout
did: what's left of the subtotal in that currency against the tier's own amount when the order came in. The Worker keeps
the order's currency, what gift tiers count in it, and the tier's own amount, so a later change to the amount or the
exchange rate doesn't move it. A tier without its own amount in that currency is measured in the store's currency, and
so is an order recorded before the Worker kept them.

### How the Worker tells

It reads the order once, with the Rewards settings saved at the time, and finds only what the app wrote:

- **Free shipping:** a $0 shipping line, not from a carrier, named like one of the free shipping rates the settings
  manage.
- **A product gift:** a line marked with its tier's `_reward` property, for one of that tier's product gifts, whose
  discount covers its price.
- **A custom gift:** the tier's cart attribute naming one of its custom gifts.

**Sales** are the order's subtotal after discounts and refunds, before shipping and tax, in the store's currency. A
row's **% of sales** sets the cost it knows against all its orders' sales.

Free shipping's amount is the minimum order total of the free rate in the order's zone, the highest across its
shipping profiles. An order recorded before the Worker kept that amount is never counted below it.

Free shipping's cost comes from the shipping profiles of the order's shipped items. In each, the Worker finds the zone
for the order's country and province, and the rates that are on, other than the free one, whose price and weight
conditions the order meets. When the order is too big for every paid rate, as when they stop where free shipping
starts, it takes the one that goes highest. Shopify adds same-named rates together across profiles, so the cost is the
cheapest name every profile has. A cost is unknown when a zone has a carrier-calculated rate, when no other rate fits,
or when a gift has no cost.

Results group tiers by their amount at the time, so a changed tier starts a new row. A row shows only once an order in
the period got its reward.

## Where the settings live

| Where | Holds | Read by |
| --- | --- | --- |
| The free shipping rates in the shipping profiles | The minimum, the rate's name and its zones | The Rewards page and the sync Worker |
| `$app` `rewards-settings` shop metafield, declared in `shopify.app.toml`, admin only | The gift tiers, off gifts included, each product gift's name, custom gifts' costs, both rewards' dates and customer rules, what counts toward tiers, each tier's own amounts, dates and customer rule, whether custom gifts are added to orders, and the IDs of the free shipping rates | The Rewards page and the sync Worker |
| The three functions' `$app` `rewards-configuration` | Only what checkout needs: each tier's ID, amount, own amounts and customer rule, product gift variants and custom gifts on offer, customer rules, the counting rule and the free rate's name | The functions |
| The sync Worker's database | Each order that got a reward, for [results](#results), and custom gifts' stock with the orders that took from it | The Rewards page, through the Worker |
| `$app` `storefront-rewards` shop metafield, declared in `shopify.app.toml` | [The storefront copy](#the-storefront-copy) | The app's embed and block, and the Fencing Club theme |

The rates are the source for free shipping and the shop metafield for gifts. The page writes the functions' settings
from the shop metafield on each save, so deleting the discount loses nothing.

## The storefront copy

The storefront can't read discounts or shipping settings, so the app keeps a copy of the rewards in a JSON shop
metafield, `storefront-rewards`, in the app's own namespace. The app declares it in `shopify.app.toml`, so every store
that installs the app has it, whatever its theme. Bundle and save's `custom.bundle_offers` relies on the Fencing Club
content pack to define it instead, which other stores don't have.

```json
{
  "freeShipping": {
    "startsAt": null,
    "endsAt": null,
    "customers": null,
    "minimums": [{ "minimum": 375, "countries": ["US"] }]
  },
  "gifts": {
    "startsAt": "2026-12-01T08:00:00Z",
    "endsAt": "2027-01-01T08:00:00Z",
    "customers": { "match": "none", "tags": ["Wholesale"] },
    "oncePerCustomer": false,
    "counting": {
      "mode": "except",
      "collections": [
        { "id": "450123456789", "handle": "sale", "title": "Sale" },
        { "id": "450123456790", "handle": "clearance", "title": "Clearance" }
      ]
    },
    "tiers": [
      {
        "id": "t1",
        "minimum": 175,
        "amounts": { "CAD": 250, "EUR": 160 },
        "startsAt": null,
        "endsAt": "2026-12-25T08:00:00Z",
        "customers": { "match": "any", "tags": ["Club member"] },
        "attribute": "Free gift at $175",
        "gifts": [
          {
            "id": "g1",
            "type": "product",
            "handle": "point-protectors",
            "variantId": "45012345678901",
            "description": "Three in a pack",
            "count": 3
          },
          {
            "id": "g2",
            "type": "custom",
            "name": "Club Socks",
            "image": "https://cdn.shopify.com/s/files/1/0001/files/club-socks.jpg",
            "description": "One pair, one size",
            "count": 2,
            "value": 12,
            "available": true
          }
        ]
      }
    ]
  }
}
```

- `freeShipping` is `null` while free shipping is off. `minimums` has one entry per minimum, usually just one; zones
  can differ after an edit in the shipping settings. `countries` holds the zones' ISO country codes, and `*` for a Rest
  of world zone.
- `gifts` is `null` while gifts are off or the Rewards discount is missing, so the storefront never promises a gift
  checkout won't give. `tiers` runs lowest first and holds only gifts that are on; a tier with none is left out.
- `startsAt` and `endsAt` are UTC times or `null`. The storefront checks them itself, as it does an offer's.
- `customers` is `null` for everyone. Otherwise `match` is `any`, for customers with any of the `tags`, or `none`, for
  customers with none of them; a guest has none. With `oncePerCustomer`, a signed-in customer tagged `Rewards gift`
  sees no gifts.
- Amounts are decimal numbers in the store's currency, so 375 is $375.00 and 12.5 is $12.50, never cents. The
  storefront converts them for a cart in another currency. Variant IDs are numeric strings, as Liquid has them; tier
  and gift IDs are the app's own and stay the same when an amount or name changes.
- A product gift carries its handle and variant ID; the theme reads its name, photo, price and stock from the product.
  A custom gift carries its own `name` and `image`, and `value` is `null` when it has none.
- `count` is the gift's items in the gift, which only changes how the storefront words it.
- `attribute` is the cart attribute that holds a shopper's custom gift for the tier, which checkout checks.
- `counting` is `null` when every product counts toward tiers. Otherwise `mode` is `except`, for every product but
  those in the `collections`, or `only`, for only those. Each collection has its numeric ID, as Liquid has it, its
  handle and its title, which the storefront names in its note. A deleted collection is left out.
- A tier's `amounts` are its own amounts in other currencies, by currency code, as decimals; a currency without one
  converts from `minimum`. Its `startsAt` and `endsAt` work as the gifts' do, and its `customers` is a rule on top of
  the gifts' rule, `null` for the same as all gifts.
- A custom gift's `available` is `false` once its tracked stock runs out, as a product gift out of stock isn't
  available.

## When it updates

The app rebuilds the copy from the free shipping rates, the Rewards discount and the gift settings, and writes it when
it changed:

- when anyone opens the Rewards page, and after each save there;
- through the sync Worker, when a custom gift's stock runs out or comes back;
- through [the sync Worker](sync-worker.md), when any discount changes (`discounts/create`, `discounts/update`,
  `discounts/delete`) or any shipping profile changes (`profiles/create`, `profiles/update`, `profiles/delete`);
- and once a day, which catches a change no event reported.

## On the storefront

A theme shows Rewards in one of two ways, and both read [the storefront copy](#the-storefront-copy):

- **Its own code**, as the Fencing Club theme does. Its rewards bar is one of its own components, with its own stories.
- **The app's blocks**, for any other theme, since an App Store app can't rely on one theme. They ship with Rewards and
  look like the Fencing Club bar unless the merchant changes them.

The Rewards page reads the live theme, and warns when it has the app embed off and no code of its own for Rewards.

### What both do

Whichever draws it, the bar behaves the same, so it agrees with checkout and with results:

- Free shipping counts the cart total after discounts. Gift progress counts the subtotal before discounts, leaving out
  gift lines, gift cards and products that don't count toward tiers.
- It checks each reward's and each tier's dates and customer rule. It uses a tier's own amount in the cart's currency,
  or converts amounts at Shopify's rate.
- The message names the next reward, worded by its gifts and their `count`:

  | The tier has | The message reads |
  | --- | --- |
  | One gift of 1 item | Add $48.13 to unlock a free Journal |
  | One gift of more than 1 | Add $48.13 to unlock free Point Protectors |
  | Two gifts | Add $48.13 to unlock a free gift: Journal or Point Protectors |
  | Three gifts | Add $48.13 to unlock a free gift: Journal, Point Protectors, or Club Socks |
  | Four or more gifts | Add $48.13 to unlock a choice of 4 free gifts |

  Gift names show exactly as the merchant typed them, never lowercased, so brand names survive. A marker's tooltip
  and the hidden sentence for screen readers use the names alone.
- When a tier the cart reaches has more than one gift, the shopper picks one in the cart. A chosen product gift shows
  as a free line in the cart, with **Change gift** when its tier has a choice. The gift choice doesn't repeat the
  bar's next reward.
- A product gift goes in the cart as a line with `_reward`, and comes out when the cart drops below its tier. A custom
  gift is a cart attribute, as today. Checkout and results read both.

### The Fencing Club theme

The theme reads the copy instead of its own settings and entries. Only the snippets that read reward data change:

- `cart-free-shipping` reads the minimum for the shopper's country from the copy, in place of the
  `cart_free_shipping_threshold` theme setting and its US-only check. The setting goes, and so does the hand-made free
  shipping discount.
- `cart-gift-tiers` reads the tiers from the copy, in place of `shop.metaobjects.cart_gift`. The gift name lookups
  (`cart-gift-options`, `cart-gift-lines`, `cart-gift-tier-name`, `cart-gifts`) read gifts from the copy too. The
  Cart gift metaobject definition and its entries go, with the `item_count` field the theme added for wording.
- `ui-reward-progress` keeps drawing the bar in the buy box, the cart drawer and the cart page.

### The app's blocks

Merchant Kit's theme app extension has these; [Rewards on the storefront](rewards-storefront.md) covers how they
work:

- an app embed, **Rewards**, which puts the bar at the top of the theme's cart drawer and cart page, and the gift
  choice under the cart's items. It finds them in Online Store 2.0 themes such as Horizon and Dawn, and updates when
  the cart changes. Its theme editor help says what to do when it can't: "If rewards don't show in your cart, add
  the Rewards bar and Gift choice blocks to your cart page." A cart drawer that the embed can't find and that takes
  no app blocks shows neither; shoppers see them on the cart page.
- an app block, **Rewards bar**, for any section that takes app blocks, such as the product page's buy box or the cart.
- an app block, **Gift choice**, for a cart section, where shoppers pick a gift or add a product gift.

A theme with its own code marks the cart it draws with `data-rewards-theme`, and with that mark on the page the
extension does nothing, so the Fencing Club theme never shows two bars or two sets of gift lines with the embed on.
The Rewards page finds a theme's own code by looking for `storefront-rewards` in the live theme's files, with theme
access (`write_themes`).

Their default look is the Fencing Club bar: a pale green panel with 12px corners, a gift or truck icon beside the
message, a 6px track, 32px gift and truck markers with each amount centred under its marker, marker tooltips, and the
hidden sentence. The gift choice looks like the Fencing Club cart's, and text uses the theme's fonts. Theme editor
settings change the panel, text, accent and track colours and the corner radius, starting at Fencing Club's values,
and the embed can be turned off for the cart drawer or the cart page. The embed and the blocks can't share settings,
so each block's help says "Use the same settings as the Rewards app embed."

- Amounts are in the cart's currency, written as the shopper's language writes it. In a cart in another currency, the
  message adds the currency code, such as "Add $65.94 CAD to unlock a free gift", while the marker amounts stay short.
- The extension ships locale files for its own words. Gift names show as typed in every language.
- The embed's script is small and deferred, and never blocks the page from drawing, to stay within Built for Shopify's
  limit on how far an app can lower a store's Lighthouse score. The gift script loads only once the cart has items.

The Rewards area of the Pen draws the settings and the blocks in a cart drawer before and after a gift is chosen, a
product page, a cart in another currency and a cart with every reward unlocked. The bar's other states are the "Reward
progress states" board on the Cart page.

## Limits

- Up to 20 product gifts across all tiers: Liquid looks up at most 20 products by handle on a page.
- Up to 10 tiers: the validation reads each tier's cart attribute by name, one input variable each.
- The function's settings must fit in 10,000 bytes, as for an offer. Custom gifts' names, photos and descriptions stay
  out of them, since checkout doesn't need them.
- Up to 100 collections decide what counts toward tiers, and the customer rules name up to 100 tags together, the
  `Rewards gift` tag included: Shopify passes at most 100 items in a list input variable.
- The validation's input query costs Shopify's limit of 30, so a field added to it needs another to go.
- The Rewards discount uses one of Shopify's 25 active automatic discounts. Free shipping uses none, though a customer
  rule uses one of the store's delivery customizations.

## Scopes

Rewards adds:

- `write_shipping`, for the free shipping rates and the profile events;
- `write_delivery_customizations`, to hide the free rate from customers a rule leaves out;
- `write_validations`, to make the validation;
- `write_files`, to upload custom gift photos;
- `read_inventory`, for product gifts' stock and cost per item;
- `read_customers`, for the customer tags the page suggests, until `write_customers` covers it;
- `write_themes`, which covers reading themes, to check the live theme shows rewards, with the theme app extension;
- `read_orders` and `write_order_edits`, to add custom gifts to new orders, and `read_orders` for results, which
  read where an order ships only by country and province;
- `write_orders`, to tag an order refunds took below a reward it got;
- `read_reports`, for the store's average order value and net sales in results;
- `write_customers`, to tag customers who got a gift.

The order and refund events need Shopify's approval for protected customer data, and ShopifyQL needs it at level 2,
for names, addresses, phone numbers and emails, though results read only totals. The app keeps only what results and
stock need from an order, with nothing that names the customer. The product and collection pickers need nothing new,
and neither does reading the store's currencies.

## Open questions

- Check that `profiles/update` fires for a change to a zone or rate inside a profile, not only to the profile itself.
- Shopify is moving shipping profiles to shipping options by market. Check how the rate API changes for stores that
  have moved.
- Check on a Basic development store that the validation runs, as the Functions docs say for public apps.
- Check on a development store that the validation's input lists the Rewards discount's allocation on a gift line,
  which is how it tells the line is free.
- Confirm on a development store the Liquid that reads the storefront copy: from the app's theme extension, where the
  docs show the `$app` prefix, and from the Fencing Club theme's own code, which the docs don't cover.
- How the zones list shows zones with the same name but different countries in two profiles.
- Check that Shopify converts a rate's price condition for markets in other currencies.
- Check on a development store that a free shipping line's title is the rate's name, and how a zone's provinces read
  for countries whose provinces Shopify doesn't list.
- Check whether `read_inventory` is enough to read a variant's cost per item.
- Try the app embed in Horizon, the default theme for new stores, and the other free themes, to see how often it finds
  the cart drawer without help.
- Check on a development store that the app proxy's Liquid sees the shopper's cart, which the storefront asks for the
  collections of products added since the page was drawn.

## Later

- Products suggested when a shopper is close to the next tier.
- A preview of what a sample cart would get.
