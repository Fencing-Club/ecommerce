# Vacation

While the store is away, Merchant Kit's Vacation page holds the dates: the first and last day away, the day orders
ship, whether orders keep coming in or checkout closes, and how many days ahead the notice runs. The theme reads them
from the app-owned `vacation` shop metafield and draws vacation with its own parts, so Merchant Kit's notice embed and
Ship date block stay off. On the Vacation page's setup guide, choose **Use your theme's notice** and **Use your theme's
ship date** so those steps count as done. The rules and phases are Merchant Kit's (`apps/merchant-kit/docs/vacation.md`).

`snippets/vacation-phase.liquid` gives where today falls: upcoming, soon (the notice runs ahead of the first day),
away, or over. `snippets/vacation-text.liquid` gives the words each part shows, with the dates written the short way,
and nothing outside their phases.

| Part | When | Keep taking orders | Pause orders |
| --- | --- | --- | --- |
| Announcement bar | Soon | "Orders placed Dec 24 to Jan 4 ship Jan 6." | "Checkout closes Dec 24 to Jan 4." |
| Announcement bar | Away | "Orders placed now ship Jan 6." | "We're closed. Checkout opens again Jan 5." |
| Product page ships row | Away | "Ships Jan 6 / We're closed" | "Checkout opens Jan 5 / We're closed" |
| Cart's Shipping row | Away | "Shipping, ships Jan 6" | "Checkout opens Jan 5" |
| Product page pickup row | Away | "Pick up in Woodinville / Ready Jan 6" | Hidden |
| Product page local delivery row | Away | "Local delivery within 8 miles / From Jan 6" | Hidden |

Each date keeps a no-break space between month and day, so a line never wraps between them.

## The announcement

An **Announcement** block set to show **Vacation** fills in its line from the vacation and keeps its own title and
link. Before the store is away it leads the bar's rotation, and while the store is away it's the only announcement, so
no one misses it. The carousel (`assets/fc-carousel.js`) puts a slide marked `data-carousel-first` first and shows
only a slide marked `data-carousel-only`; the bar's styles hide the others and the arrows until it runs.

## The ships row and cart

While the store is away, the ships row under the buy buttons says when an in-stock variant ships, with no countdown,
or when checkout opens again. A variant on pre-order keeps its own ship date. The cart's Shipping row shows only when
shipping is free, as at other times, and its label carries the ship date.

## Pickup and local delivery

While the store is away and orders keep coming in, the pickup row and the Store details drawer say pickup is ready on
the ship date, and the local delivery row that it runs from then. Merchant Kit's checkout dates local delivery the same
way, but Shopify won't let an app rename pickup there, so checkout keeps the location's expected pickup time. Staff can
change it under **Settings > Shipping and delivery > Pickup in store** while they're away. With orders paused, both rows
stay hidden: nothing can be ordered, and the ships row already says when checkout opens.
