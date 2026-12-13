# Vacation on the storefront

The app's theme app extension, `extensions/storefront`, gives any Online Store 2.0 theme two vacation blocks. Both read
the vacation metafield in Liquid, so they need no script, and both render nothing outside their phases. Staff add them
in the theme editor; the Vacation page's setup guide links there.

## The notice

`blocks/vacation-notice.liquid` is an app embed: a bar at the top of every page while the notice runs, from
`notice.daysBefore` days before the first day through the last day away. It can't be closed, so every visitor sees it.

| Orders | Before the first day | While away |
| --- | --- | --- |
| Keep taking orders | "Orders placed Dec 24 to Jan 4 ship Jan 6." | "Orders placed now ship Jan 6." |
| Pause orders | "Checkout closes Dec 24 to Jan 4." | "We're closed. Checkout opens again Jan 5." |

`notice.message` shows before the line, and `notice.link` adds **Learn more**. Its background and text colors are the
embed's settings.

## The Ship date block

`blocks/vacation-ship-date.liquid` is an app block for product pages and the cart page. While the store is away it says
"Ships Jan 6 / We're closed", or "Checkout opens Jan 5 / We're closed. You can add to your cart now." when orders
are paused. It takes the theme's font and text color, so it can stay on the page all year.

## Dates in Liquid

`snippets/vacation-phase.liquid` gives the phase as one word, and `snippets/vacation-date.liquid` writes a date the
short way, "Jan 6". Liquid reads dates in the store's time zone, as `shared/vacation.ts` does. Both count from noon, so
a daylight saving change can't move a date to the day before.

## Themes that draw their own

A theme can read the metafield and draw vacation with its own parts, and leave the embed off. Fencing Club's theme
(`packages/fc-theme-base`, its `docs/shopify-vacation.md`) does: its announcement block has a vacation source, which
leads the bar before the store is away and is its only announcement while away; its product page's ships row counts
from `shipsOn`; and its cart's Shipping row reads "Shipping, ships Jan 6". The Vacation page's setup guide has **Use
your theme's notice** and **Use your theme's ship date** for these themes, which count the embed's and the block's
steps as done. See [the page](vacation.md#the-page).
