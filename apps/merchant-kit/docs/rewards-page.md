# The Rewards page

Built. The design is the Rewards area on the Merchant Kit page of `FencingClubWebsite.pen`. What the settings do is in
[Rewards](rewards.md). The code is in `admin/src/rewards/`, with the reads and saves it shares with the sync Worker in
`shared/rewardsAdmin.ts` and `shared/rewardsShipping.ts`.

## Where it lives

Rewards is the [embedded admin](embedded-admin.md)'s second page, at `/rewards`, listed with Bundle and save under
**Apps > Merchant Kit** in the admin's navigation (`s-app-nav`). It's built from Polaris web components and uses App
Bridge's save bar and product picker.

## Layout

- **Results:** shown once an order has had a reward. A table has a row for free shipping and one for each tier, with
  orders, sales, cost and cost as a percentage of sales over the last 7, 30 or 90 days. See
  [results](rewards.md#results). Above it, two figures sit side by side, stacked on a phone, each a bordered card
  with a label, a large value and a line under it:
  - **Average order value**, with how it compares with the 90 days before Rewards: "Up 8.4% from $144.10 in the 90
    days before Rewards" in green with an up arrow, or starting "Down" in red with a down arrow. When the change
    rounds to 0.0%, the line starts "No change from" and has no arrow. With fewer than 30 orders in the period or the
    90 days before, it says "Too few orders in the last 7 days to compare", and with none before Rewards, "No orders
    before Rewards to compare".
  - **Reward cost**, the table's costs added up, with "3.4% of all sales" under it.

  The figures follow the period menu, and are left out when Shopify's reports can't be read. Under the table, a line
  counts the orders whose cost is unknown, and why: "Cost unknown for 3 orders: 2 used carrier-calculated shipping, 1
  had a gift with no cost." When refunds took any of the period's orders below their tier, another line says "Sales
  are after refunds, which took 2 orders below their tier." with **View orders**, which opens Orders filtered by the
  `Below rewards tier` tag; on a phone the link goes under the text. A period with no rewarded orders says "No orders
  got a reward in the last 7 days." and shows no figures. The period menu sits outside the page's form, so changing it
  doesn't bring up the save bar. A cost the Worker couldn't tell shows as Unknown. On a phone, each reward is a short
  list item: its orders and sales, then its cost and share of sales.
- **Free shipping:** **Offer free shipping**, then the minimum order total, the rate's name, the shipping zones, and the
  section's customers and dates. Unchecked, the fields hide and the rate stays in the shipping settings, turned off.
- **Gifts:** **Offer gifts**, then the section's customers and dates, then the tiers, lowest first, so the list that
  grows comes last. Each tier has the amount the cart reaches, its gifts and **Add gift**. **Add tier** adds one, and a
  tier's trash button removes it. Unchecked, the tiers hide and stay saved, and saving deactivates the Rewards discount.
- **Summary:** beside the sections, or under them on a phone. A Gifts group comes first, with one line for the gifts'
  dates and customer rule when they have them, then a line per tier. A tier with two or three gifts lists them joined
  with "or"; one with four or more says how many. Then free shipping, naming each zone's minimum when they differ, then
  the currency. With nothing set up, it says "No rewards set up yet."

### Customers and dates

- **Customers** is a menu: Everyone, Customers with any of these tags, or Customers with none of these tags. The tags
  field suggests the store's customer tags and warns "No customers have this tag yet" for one nobody has, since a typo
  would quietly change who gets the reward. Under it, a line says where guests stand: "Guests don't qualify because they
  have no tags." or "Guests qualify because they have no tags."
- **Set dates** shows a start and an end, each a date and a time in the store's time zone.
- Gifts also has **Limit to one gift order per customer**: "Customers who get a gift are tagged Rewards gift. Guests
  aren't limited because checkout can't tell who they are."
- Gifts also has **Add custom gifts to orders**, on by default: "Each custom gift a shopper chooses goes on their
  order as a free item, so packing slips and invoices list it." See [custom gifts](rewards.md#custom-gifts).
- A section with dates gets a badge beside its heading: **Scheduled** before it starts and **Ended** after it ends, with
  a line saying when. Its Summary group gets the same badge.

## Saving

Any change brings up the save bar, turning a gift off or on included. **Save** checks the page, saves it and rebuilds
[the storefront copy](rewards.md#the-storefront-copy); the save bar shows it's saving, then a toast says **Rewards
saved**. **Discard** puts the page back. Tiers re-sort by amount when the page saves, not while someone types.

Free shipping and gifts save separately. When one fails, the banner says which, such as "Free shipping saved. Gifts
couldn't be saved.", and the save bar stays for the part that didn't save. Free shipping's rate and its customer rule
save together: when the rule can't save, the rate stays as it was, so a rule never fails open.

Before writing, Save reads the rates again. If they changed in the shipping settings while the page was open, it stops:
"Free shipping was changed in Shipping and delivery. Review it, then save again." The Free shipping section shows the
new values, and gift changes stay as they were.

## First visit

Both boxes are unchecked, and the Summary says there are no rewards yet. Checking **Offer gifts** shows "Add a tier to
start offering gifts." with **Add tier**. After the first save that turns a reward on, the theme banner shows if the
live theme doesn't show rewards yet; see [banners](#banners).

If the shipping settings already have a $0 rate with a minimum, the Free shipping section says so: **You already
have a free rate**, "Free shipping over $100.00 in Domestic. Select Offer free shipping to manage it here."
Checking **Offer free shipping** takes the rate over: the fields fill from it and the save bar appears. When rates
with different names match, the banner says **You have 2 free rates**, and checking the box lists them under it to
choose from, with **Turn off Free shipping in Shipping and delivery** checked for the other one. Left on, the other
rate keeps a warning in the section, "Your Free shipping rate still gives free shipping over $100.00 in
Domestic.", since it gives free shipping below the minimum the bar promises.

## Shipping zones

The zones list has one row per zone name, covering that zone in every profile that has it: "The rate goes in each chosen
zone, in every shipping profile that has it." A zone whose rate has a different minimum in the shipping settings says so
on its row, such as "Minimum is $500.00 in Shipping and delivery", with **Use $375.00** to give it the page's minimum.
Saving leaves that zone's own minimum alone otherwise.

A store with no shipping zones sees a link to **Shipping and delivery** in place of the list. The section's heading
links there too, as **Shipping and delivery**.

## Gifts

Each gift row shows the gift's photo, name, short description, and a line with its type, variant, value and, for a
product, its stock. A custom gift with no value reads just "Custom". A badge beside the name can say:

| Badge | Means |
| --- | --- |
| Off | Kept but not offered |
| Out of stock | Not offered until it's back in stock |
| Not on the Online Store | Not offered until the Online Store sells it |
| Product deleted | Not offered; the row says to choose another product or remove the gift |

The badge carries the state: the row isn't dimmed, and an out-of-stock row doesn't also say "0 in stock". When no
gift in a tier can be offered, the tier's header says "None of these gifts can be offered, so shoppers won't see this
tier." and the Summary leaves the tier out.

The row's menu has **Edit gift**, **Open product** for a product gift that still exists, **Turn off gift** or **Turn
on gift**, and **Remove gift**.

**Add gift** opens a dialog that asks for the gift type first:

- **Product:** **Choose product** opens Shopify's product picker for one variant. The dialog then shows its name,
  variant, price, cost per item and stock, with **Change**. A product with no cost per item says so, since results
  can't price it. A product the Online Store doesn't sell gets a warning with **Open product**.
- **Custom:** a name, a photo, a short description, a value and a cost, "Your cost for the whole gift, used in Results."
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

- Each tier is a group named for its amount, such as "$175.00 tier". Its trash button is "Remove $175.00 tier" and its
  add button "Add gift to $175.00 tier".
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
- Choose an end date after the start date, when dates are set
- Choose an end date in the future, when the dates changed, so an ended reward never blocks other changes
- Enter an amount, for a tier that's empty or $0.00
- Enter an amount no other tier uses
- Add a gift or remove this tier
- Add a tier or deselect Offer gifts

A banner at the top, such as **Fix 2 problems to save**, lists the problems themselves, each linking to its field,
with the tier named where it helps: "$275.00 tier: Add a gift or remove this tier". Focus moves to the banner.

The gift dialog checks its own fields when **Add gift** is pressed, which is never disabled: **Choose a product**,
**Enter a name** for a custom gift, and **This product is already a gift in this tier**. **Product** can't be picked
once the tiers hold 20 product gifts: "You can offer up to 20 product gifts. Remove one to add another."

A save that fails whole keeps the changes and says **Rewards couldn't be saved**. Two store limits get their own
message:

- With 25 active automatic discounts, the Rewards discount can't turn on: **Gifts couldn't be turned on**, "Your store
  has 25 active automatic discounts, the most Shopify allows. Deactivate one, then save again.", with **Open
  Discounts**.
- With every delivery customization the store is allowed already in use, a free shipping customer rule can't save:
  **Free shipping couldn't be saved**, "Your store uses every delivery customization Shopify allows. Delete one in
  Shipping and delivery, then save again.", with **Open Shipping and delivery**.

## Banners

At the top of the page, the first of these that applies:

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

Below it, a banner links each active discount that doesn't combine with Rewards: "Shoppers who use WELCOME10 or
SPRING15 can't get a free gift." Past three, it ends with a count linking to Discounts. It can be dismissed until that
list changes.

In the Free shipping section:

- **Another discount gives free shipping**, linking it, since it can give free shipping below the minimum. It can be
  dismissed the same way.
- When the rate was deleted in the shipping settings, the box unchecks and a note says why.

## Loading

The page loads with a skeleton of its sections and Summary while it reads the shipping profiles and the discount. The
skeleton has a Results card when the store has rewarded orders, which the Worker knows from its own database when it
serves the page. Results load from the Worker on their own, and a new period keeps the table until its rows arrive.
