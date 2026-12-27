# The Rewards page

The [Rewards settings](rewards.md) control gift tiers and shipping minimums. The editor lives in
`admin/src/rewards/`. The admin and Worker share the [Rewards modules](README.md#what-goes-where).
After a shipping save, the editor reads the settings again. Reordering JSON object keys does not count
as a competing edit. Changing a value or reordering a list does.

## Where it lives

Rewards is the [embedded admin](embedded-admin.md)'s second page, at `/rewards`, listed with Bundle and save under
**Apps > Merchant Kit** in the admin's navigation (`s-app-nav`). It's built from Polaris web components and uses App
Bridge's save bar and product and collection pickers.

## Navigation and checks

The section buttons switch views without changing the URL. A selection menu replaces them when they no longer fit on one line.
Overview lists rewards by amount. Store checks use Shopify’s success and warning colors alongside the status text.
A gift without a photo shows Shopify’s product icon. These admin icons have no effect on the cart or storefront.
Gift rules appear inside the sidebar card. The shipping summary lists shipping zones first, then eligible gift
tiers and the currency note. Amounts follow the draft while it is open.

Select a reward row to edit it. Test thresholds compares a sample eligible subtotal
before discounts with gift tiers and a separate cart total after discounts with shipping. The two inputs are
independent because some items count only for shipping. Both money fields show the store currency. This checks amounts in the store currency, without
placing an order or asserting eligibility. The store checks describe saved settings. Detection of theme code
doesn't establish that the cart and drawer render it.

Gifts, Free shipping and Currencies share a draft. Switching views keeps changes. Refresh and checkout repairs
are disabled until staff save or discard. Before saving, the page checks the shop, currencies, time zone and
settings digest again. Shopify compares that digest when writing settings. A conflict stops the write. Copy edits
before discarding to reload. Shopify rate, function, stock and settings writes are separate operations. After a
partial failure, review the Shopify rate and discount as well as the reloaded draft before retrying.

Staff can inspect gift stock with discount access. Changing a count requires permission to edit discounts.
The Worker compares the original counts in one D1 batch. If a sale or another user changed any of them,
Save stays unavailable until staff discard and reload. Turning off an offer keeps its tier and currency fields
available for editing. Changing the number of items in a gift changes the wording only.

The Worker checks online staff permissions for order results. Without report access it omits store comparisons.
The page and its sections have example stories in `admin/src/rewards`. Run their play functions with
`pnpm --filter merchant-kit exec vitest run admin/tests/rewardsStories.test.ts`.

## Editors and results

- **Results** loads when opened. A failed request has its own retry. A table has a row for free shipping and one for each tier, with
  orders, sales, cost and cost as a percentage of sales over the last 7, 30 or 90 days. See
  [results](rewards.md#results). Above it, two figures sit side by side, stacked on a phone, each a bordered card
  with a label, a large value and a line under it:
  - **Average order value** has a badge for the percentage increase or decrease. A caption gives the average
    in the 90 days before Rewards. Changes that round to zero have no badge. With fewer than 30 orders in the period or the
    90 days before, it says "Too few orders in the last 7 days to compare", and with none before Rewards, "No orders
    before Rewards to compare".
  - **Known reward cost**, the table's costs added up, with "3.4% of all sales" under it.

  The figures follow the period menu, and are left out when Shopify's reports can't be read. Under the table, a line
  counts the orders whose cost is unknown, and why: "Cost unknown for 3 orders: 2 used carrier-calculated shipping, 1
  had a gift with no cost." When refunds took any of the period's orders below their tier, another line says "Sales
  are after refunds, which took 2 orders below their tier." with **View orders**, which opens Orders filtered by the
  `Below rewards tier` tag; on a phone the link goes under the text. A period with no rewarded orders says "No orders
  got a reward in the last 7 days." and shows no figures. The period menu sits outside the page's form, so changing it
  doesn't bring up the save bar. A cost the Worker couldn't tell shows as Unknown. On a phone, each reward is a short
  list item: its orders and sales, then its cost and share of sales.
- **Free shipping with Markets** shows the owning market, delivery option, current minimum and inheriting markets.
  Request read access to see the options, then write access to change a minimum. If access is unavailable, staff
  can still edit gifts. See [Markets recovery](rewards-release.md#market-driven-shipping).
- **Free shipping with profiles:** **Offer free shipping**, then the minimum order total, the rate's name, the shipping zones, and the
  section's dates. Unchecked, the fields hide and the rate stays in the shipping settings, turned off.
- **Gifts** lists saved tiers from lowest to highest amount. **Gift rules** sits beside the tiers on wide screens
  and below them on narrow screens. Use **Add tier** to create a tier. The amount, warning and menu line up in the
  header, with any amount error under the field. Each row shows the gift’s name, type, stock and availability.
  Open the gift to see its description. **Add gift** and **Set dates and customers** sit at opposite ends of
  the footer. The tier menu also offers **Set dates and customers** and **Remove tier**. Saving with **Offer gifts**
  unchecked keeps the tiers and deactivates the Rewards discount.
- **Currencies** appears when the store sells in more than one currency and gifts have a tier. See
  [other currencies](#other-currencies).
- **Summary** appears beside Free shipping, or under it on a phone. Free shipping comes first and lists each zone's
  minimum. Free gifts has one line for the gifts'
  dates and customer rule when they have them, then a line per tier. A tier with two or three gifts lists them joined
  with "or"; one with four or more says how many. A tier with its own rule adds it, such as "At $275.00: Journal or
  Point Protectors, for customers tagged Club member until Dec 24", and an ended tier, or one outside the gifts'
  dates, is left out. The currency note names
  the currencies with amounts of their own: "CAD, EUR and GBP have amounts of their own. Other currencies convert from
  USD." With nothing set up, it says "No rewards set up yet."

### Customers and dates

- **Customers** offers Everyone, Customers with any of these tags, or Customers with none of these tags.
  Enter a tag and press Enter or select Add. Only the tags shown as chips count. An unfinished entry stays
  in the form when you switch sections. Add it or clear the field before choosing Save or Done.
  If the tag is already selected, clear the field. Capitalization makes no difference.
  Guests have no tags, so they qualify under the “none” rule and do not qualify under the “any” rule.
- **Set dates** shows a start and an end, each a date and a time in the store's time zone.
- **Exclude previous gift recipients** excludes signed-in customers who have any of the selected **Customer tags**.
  Saved tags stay selected. The default is `Rewards gift`. Enter tags manually, using the spelling in Shopify.
  Rewards does not load or suggest the store’s customer tags.
  Apply one of the tags manually or with Shopify Flow after a gift order. Before removing a tag, check existing
  recipients and workflows. Customers with only removed tags can qualify again. Guests can still get gifts.
- Gifts also has **Add custom gifts to orders**, on by default: "Each custom gift a shopper chooses goes on their
  order as a free item, so packing slips and invoices list it." See [custom gifts](rewards.md#custom-gifts).
- A section with dates gets a badge beside its heading: **Scheduled** before it starts and **Ended** after it ends, with
  a line saying when. Its Summary group gets the same badge.

### Counts toward tiers

After Gifts' customers, **Counts toward tiers** is a menu: All products, All products except these collections, or
Only products in these collections. Beside it, **Collections** lists the chosen collections as removable chips, with
**Browse**, which opens Shopify's collection picker. On a phone the two stack. The help says "Free shipping still
counts the whole cart." See [what counts toward tiers](rewards.md#what-counts-toward-tiers).

### Dates and customers for one tier

**Set dates and customers** in a tier's menu opens **Dates and customers**: "For the $275.00 tier, on top of the rules
for all gifts." Its Customers menu starts with **Same as all gifts**, then the tags and the dates work as the
section's do. **Done** checks them and applies them when the page saves.

A tier with its own rule shows it under its header, such as "Only customers tagged Club member, Dec 1 to Dec 24, 2026",
with **Edit**. A tier's dates give it a **Scheduled** badge, "Dec 26, 2026 to Jan 1, 2027", or **Ended**, "Ended Dec
24, 2026. Change its dates to offer it again." When a tier's dates miss the gifts' dates, the tier warns "This tier's
dates are outside the dates for all gifts, so shoppers won't see it."

## Saving

Any change brings up the save bar, turning a gift off or on included. **Save** checks the page, sends the stock counts
staff changed to the sync Worker, saves the rest and rebuilds [the storefront copy](rewards.md#the-storefront-copy);
the save bar shows it's saving, then a toast says **Rewards saved**. Starting another edit dismisses that confirmation.
**Discard** puts the page back. Tiers re-sort by amount when the page saves, not while someone types.

Free shipping and gifts save separately. When one fails, the banner says which, such as "Free shipping saved. Gifts
couldn't be saved.", and the save bar stays for the part that didn't save. A save that stops midway requires [shipping recovery](rewards-release.md).

Before writing, Save reads the rates again. If they changed in the shipping settings while the page was open, it stops:
"Free shipping was changed in Shipping and delivery. Review it, then save again." The Free shipping section shows the
new values, and gift changes stay as they were.

## First visit

Both boxes are unchecked, and the Summary says there are no rewards yet. Checking **Offer gifts** shows "Add a tier to
start offering gifts." with **Add tier**. After the first save that turns a reward on, the theme banner shows if the
live theme doesn't show rewards yet; see [banners](#banners).

A free rate with a minimum can be adopted explicitly. Review its profile, zone, method ID and conditions.

## Shipping zones

Each row represents a single profile, location group and zone. Equal names remain separate. Existing minimums
can be retained per zone. Open **Shipping and delivery** to inspect the underlying rates. New customer restrictions
are unavailable because the delivery Function cannot distinguish methods with the same title.

## Other currencies

Choose a currency to see its tier amounts. The list of currencies with custom amounts links directly to each editor.
Leave an amount blank to convert it at checkout. A validation link selects the currency and focuses the tier.
Overrides for currencies the shop no longer sells in stay saved against the same tier ID. A theme may require
explicit amounts to display progress outside the store currency. See [other currencies](rewards.md#other-currencies).

## Gifts

Each gift row shows the gift's photo, name, short description, and a line with its type, variant, value and stock, for
a product or a custom gift that tracks it, such as "Custom, value $12.00, 40 in stock". A custom gift with no value
and no tracked stock reads just "Custom". A badge beside the name can say:

| Badge | Means |
| --- | --- |
| Off | Kept but not offered |
| Out of stock | Not offered until it's back in stock, for a product or a custom gift whose tracked stock is 0 |
| Not on the Online Store | Not offered until the Online Store sells it |
| Product deleted | Not offered; the row says to choose another product or remove the gift |

Each badge explains why its gift is unavailable. If every gift is unavailable, a warning icon appears beside the tier menu.
Hover, focus or tap the icon to see why shoppers can’t see the tier. The explanation groups gifts by reason.
A single available gift clears the warning. An empty tier has its own validation error. The summary omits hidden tiers.

Removing a gift or tier from its menu requires confirmation. Discard restores it before saving.
The row's menu has **Edit gift**, **Open product** for a product gift that still exists, **Turn off gift** or **Turn
on gift**, and **Remove gift**.

**Add gift** opens a dialog that asks for the gift type first:

- **Product:** **Choose product** opens Shopify's product picker for one variant. The dialog then shows its name,
  variant, price, cost per item and stock, with **Change**. A product with no cost per item says so, since results
  can't price it. A product the Online Store doesn't sell gets a warning with **Open product**.
- **Custom:** a name, a photo, a short description, a value and a cost, "Your cost for the whole gift, used in Results."
  After the cost, **Track stock** shows an indented **In stock** count: "Each order with this gift takes one, and a
  cancelled order puts it back. At 0, shoppers can't choose it." See
  [custom gifts' stock](rewards.md#custom-gifts-stock).
  The photo uploads as soon as it's chosen. A file that isn't a JPG, PNG, or WebP under 20 MB isn't sent: "Use a
  JPG, PNG, or WebP under 20 MB." An upload that fails on the way says "club-socks.jpg couldn't upload." with **Try
  again**. While it uploads, **Add gift** shows it's busy and adds the gift once the photo is in. With
  **Add custom gifts to orders** off, a note says: "Custom gifts aren't added to orders. Pack them from the
  shopper's choice under Additional details."

Both types also ask for **Items in the gift**, 1 unless changed, which sets how the cart words the gift. The help shows
this gift's own wording, such as `Shoppers see "a free Training Towel" in the cart.` or `Shoppers see "free Point
Protectors" in the cart.` For a custom gift of more than 1 item, it adds "Write the name as a plural." A custom gift's
name field says "Shoppers see the name exactly as typed. Write it like a product title."

**Edit gift** opens the same dialog without the type, which can't change, and ends with **Done**. For a deleted
product it says so, with **Choose product**, and its footer has **Remove gift**. Changes apply when the page saves.

## Accessibility

- Each tier is a group named for its amount, such as "$175.00 tier". Its menu button is "Actions for $175.00 tier", its
  rule's **Edit** link "Edit dates and customers for $175.00 tier" and its add button "Add gift to $175.00 tier".
- Each Other currencies field is named for its currency and tier, such as "CAD amount for $175.00 tier". **Browse** is
  "Browse collections", and a collection chip's remove button "Remove Sale".
- Each gift's menu is "Actions for" and the gift's name. A zone's minimum button names the zone: "Use $375.00 for
  North America".
- After removing a gift or tier, focus moves to the next row, or to **Add tier** when none is left. Closing a dialog
  returns focus to the button that opened it.
- A field's error is tied to it, and a tier's error to the tier's group.

## Checks

Save checks the page first and marks each problem where it is:

- Enter a minimum order total
- Enter a rate name
- Choose at least one shipping zone
- Enter a tag, when Customers uses tags
- Choose a collection, when only some products count toward tiers
- Use 100 tags or fewer across all gifts and tiers, on the customer rule whose tags go past 100, counting each distinct recipient tag when exclusion is on
- Choose an end date after the start date, when dates are set
- Choose an end date in the future, when the dates changed, so an ended reward never blocks other changes
- Enter an amount, for a tier that's empty or $0.00, or a currency amount that isn't one
- Enter an amount no other tier uses
- Enter more than CA$250.00, the $175.00 tier's amount, for a currency amount at or below a lower tier's own amount
- Add a gift or remove this tier
- Add a tier or deselect Offer gifts

A tier's own customers and dates are checked the same way, in its dialog and again on save, where the problem links to
the tier's rule.

A banner at the top, such as **Fix 2 problems to save**, lists the problems themselves, each linking to its field,
with the tier named where it helps: "$275.00 tier: Add a gift or remove this tier". Focus moves to the banner.

The gift dialog checks its own fields when **Add gift** is pressed, which is never disabled: **Choose a product**,
**Enter a name** for a custom gift, **Enter a whole number, 0 or more** for its stock, and **This product is already a
gift in this tier**. **Product** can't be picked
once the tiers hold 20 product gifts: "You can offer up to 20 product gifts. Remove one to add another."

A save that fails whole keeps the changes and says **Rewards couldn't be saved**. Two store limits get their own
message:

- With 25 active automatic discounts, the Rewards discount can't turn on: **Gifts couldn't be turned on**, "Your store
  has 25 active automatic discounts, the most Shopify allows. Deactivate one, then save again.", with **Open
  Discounts**.
- A failed shipping read blocks rate edits and leaves gifts available. The admin receives `shippingIssue`.
  The diagnostic records only the operation (model, access, profiles or markets) and reason. For `access`,
  check permissions. For `incomplete`, refresh and check for a partial Shopify response. For `changed`, review
  the updated settings. For `transient`, retry after Shopify responds.

## Banners

Checkout, theme and sync problems can appear together. A disabled rule takes priority over the theme notice.

1. **Your theme doesn't show rewards**: a saved reward is on, and the live theme has the Rewards app embed off, no
   Rewards bar or Gift choice block, and no code of its own for Rewards: none that reads the storefront copy or marks
   its cart with `data-rewards-theme`. The page reads the theme when it opens and after each save. "Shoppers can't see their progress or choose a gift until you turn on the Rewards app
   embed. Free shipping still works at checkout." **Turn on app embed** opens the theme editor with it.
2. **Storefront rewards couldn't be updated**, "Shoppers still see your previous rewards.", with **Try again**.
3. **Checkout isn't giving gifts**, "The Rewards discount was deleted.": **Turn gifts back on** makes it again from
   the saved settings.
4. **The Rewards checkout rule is off**, "Checkout won't stop gifts a cart hasn't earned.": the gift validation was
   turned off in **Settings > Checkout**, where Shopify lists it under checkout rules. **Turn on checkout rule** turns
   it on.

With product gifts, a banner links active discounts that may prevent a gift discount. Custom gifts are separate order
edits and don't need the product discount. Past three, the list ends with a count linking to Discounts. It can be dismissed until that
list changes.

In the Free shipping section:

- **Another discount gives free shipping**, linking it, since it can give free shipping below the minimum. It can be
  dismissed the same way.
- When the rate was deleted in the shipping settings, the box unchecks and a note says why.

## Loading

The page shows a skeleton while it reads shipping and discount settings.
The shipping editor distinguishes denied access, incomplete results, concurrent changes and temporary outages.
Only a confirmed missing Markets grant offers a permission request. Leaving the editor or starting a new draft
cancels a pending permission refresh. Gifts remain editable while shipping is unavailable.
After a partial save the page keeps edits to the failed section. A stale settings revision requires a fresh read. Opening Results requests its own report.
Changing the period clears the previous rows and cancels any pending request.
