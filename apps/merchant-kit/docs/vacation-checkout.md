# Vacation at checkout

Two functions read the vacation metafield and the store's local date at checkout. Each acts only while the store is
away, and only in its own orders mode. Functions have no `Intl`, so their dates read in English, such as "Jan 6".

## Ship dates on delivery options

When the store keeps taking orders, `extensions/vacation-delivery`, a delivery customization function, renames each
shipping, pickup point and local delivery option to say when it happens:

| Option | Reads |
| --- | --- |
| Shipping and pickup points | "USPS Ground Advantage, ships Jan 6" |
| Local delivery | "Local delivery, from Jan 6" |

The label applies to one shippable group with a compatible dispatch calendar. Split groups keep their original
names. Renaming uses the original option handle, leaves the amount alone and cannot change native delivery
estimates, warehouse operations, cutoff times or pickup readiness. Confirm each location before relying on a date.

Prices stay the carrier's. Checkout puts the carrier's name in front of the new name.

Store pickup keeps Shopify's own wording: the location's name and its expected pickup date, such as "Usually ready in
1 hour". Checkout ignores a delivery customization's rename of a pickup location, so the function leaves pickup alone,
and Shopify lets only Shopify Plus stores generate their own pickup options. Staff can change each location's
**Expected pickup date** under **Settings > Shipping and delivery > Pickup in store** while they're away.

Fencing Club uses calculated carrier rates, whose transit times the app can't change, and Shopify lets only approved
delivery promise partners set the fulfillment delay that would push checkout's own dates back. So the app renames the
options instead, and the setup guide asks staff to turn delivery dates off (**Settings > Shipping and delivery >
Delivery dates**) while they're away, since checkout doesn't count the days away. The Admin API can read that setting
but not change it.

Saving the vacation creates the store's **Vacation ship dates** delivery customization (**Settings > Shipping and
delivery > Delivery customizations**), or turns it back on if staff turned it off. It stays on afterwards, doing
nothing.

## Closing checkout

When orders are paused, `extensions/vacation-checkout`, a checkout validation function, stops checkout for any cart with
something to ship: "Checkout for physical items reopens Jan 5." The rule covers regular and express checkout, including Shop Pay. It does not cover POS, Create Order API or Shopify’s
unsupported pre-order flows. See [validation support](https://shopify.dev/docs/api/functions/latest/cart-and-checkout-validation). Carts with nothing to ship, such as gift cards, check out.

Shopify also runs the rule when items are added to or removed from the cart, and an error there would stop the change.
The rule skips those, so customers can still fill their cart, and the storefront notice and the Ship date block say when
checkout opens.

Saving a paused vacation turns on the store's **Vacation checkout rule** (**Settings > Checkout > Checkout rules**), the
same way.
