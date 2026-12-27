# Bundle and save

Open **Apps > Merchant Kit > Bundle and save**. **Create offer** opens Shopify’s automatic discount form. Select an
offer to edit its dates, combinations, packs, and eligible products. Shopify saves the form and its
[settings panel](offers.md) together. If the embedded form is unavailable, open **All discounts**.

Select **Offers** or **Check a product** below the page title. When the buttons don’t fit, choose a section from
the **Bundle and save** menu. Returning to **Offers** keeps your search, status filter and page.

## Find an offer

Select the active or scheduled total to filter the list. Search matches every word in an offer’s title in any order.
The status filter also finds expired offers and offers that need setup. The newest offer comes first. Each row lists
its scope, packs, counting rule, dates in store time, and usage. Usage can lag orders. Shopify’s 25 active automatic
discounts include other apps and Shopify discounts.

The status badge shows **Active**, **Scheduled**, **Expired** or **Needs setup**. Open an offer marked **Needs setup**
to review its settings. If offers may have changed, select **Reload offers** before making another change.
Shopify shows a critical banner if the list or product check fails to load.

Use the row menu to activate, deactivate, or delete an offer. Activation starts the discount immediately. Deletion
asks for confirmation. If Shopify cannot confirm a change, reload the list before acting again.

## Check a product

Search for a product to estimate prices using its lowest variant price. **Choose a variant** opens Shopify’s picker
for the exact price and available online quantity. Untracked stock or continued selling has no hard stock limit.
Use **View product** beside the product details to open its public page when available. If a variant check
fails, **Try again** checks the same variant. Enter a whole number from 1 to 999,999 to see the current pack
and the next threshold. A stock warning leaves the estimate visible. The estimate assumes one item type, before tax or
other discounts. It uses store currency. Cart contents, local prices, rounding, eligibility, and other discounts can
change checkout totals.

## Review store checks

- Review missing theme support, unavailable checks, and conflicts with Rewards. A Rewards gift is a product discount.
  Under **Affected offers**, select an offer to edit it. Expand the list if more than three offers are affected.
  Select **Review Rewards** and check **Combinations** on both discounts. Gift lines never increase a pack count. Shipping conflicts are shown
  separately.
- Theme detection checks the published theme’s product templates for an enabled [app block](bundle-storefront.md)
  or an active native module. Check each assigned template. Open the editor to preview a listed product and
  add the block to a compatible section or an Apps section. A template match can’t confirm the shopper’s
  selected variant, conditional visibility or quantity linkage. Confirm the product page and checkout.
  Without an Online Store or a published product, a public preview may be unavailable.
- Product coverage loads after offers. At 2,000 products, the app stops the scan and disables automatic overlap fixes.
  The product check reads all the selected product’s collection pages separately.
- For [overlapping offers](offers.md#offers-that-overlap), choose which keeps each shared group. The change persists
  beyond the overlap dates. Confirm the listed exclusions. Each save updates at most 25 offers together. Shopify
  checks the saved version on both save and **Undo**. Before saving, the app also checks the offers keeping the
  products. Reload if someone edited the offers or a change failed.
- If storefront updates fail, retry. The [storefront copy](storefront-copy.md) is separate from checkout. The
  [sync Worker](sync-worker.md) also refreshes it after discount events and daily. No customer messages are sent.
