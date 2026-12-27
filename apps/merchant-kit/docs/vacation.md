# Vacation mode

While the store is away, nothing it shows should promise a date it can't meet. Staff plan the time away on the
**Vacation** page, under **Apps > Merchant Kit** in the admin's sidebar, and choose what happens to orders placed
meanwhile:

- **Keep taking orders:** orders come in as usual and wait in Unfulfilled. Checkout adds the ship date to each shipping
  and local delivery option for a single eligible shipment. Eligible online orders can receive a dispatch email.
- **Pause orders:** checkout closes for carts with something to ship, saying when it opens again. Gift cards and other
  items that don't ship still check out.

Either way, a notice on the storefront says what's happening, and the Ship date block says it on product pages and the
cart. See [vacation at checkout](vacation-checkout.md), [vacation on the storefront](vacation-storefront.md) and
[the vacation email](vacation-email.md).

## The settings

The page saves the vacation as JSON in the app-owned shop metafield `$app:vacation`, declared in `shopify.app.toml`:

```json
{
  "version": 1,
  "startsOn": "2026-12-24",
  "endsOn": "2027-01-04",
  "shipsOn": "2027-01-06",
  "timeZone": "America/Los_Angeles",
  "orders": "keep",
  "notice": { "daysBefore": 7, "message": "Traveling to our factories", "link": "/pages/shipping" },
  "email": true
}
```

| Field | Means |
| --- | --- |
| `startsOn` | The first day the store can't ship orders. |
| `endsOn` | The last day away. It can be the first day too. |
| `shipsOn` | The day orders placed while away ship. It's after the last day away. Pausing orders ignores it. |
| `timeZone` | The store's time zone when the page saved, for readers that don't have the store's settings. |
| `orders` | `keep` takes orders as usual; `pause` closes checkout. |
| `notice.daysBefore` | How many days before the first day the notice starts showing, from 0 to 30. |
| `notice.message` | A short line the notice shows before the dates. It can be blank. |
| `notice.link` | Where the notice's Learn more link goes. Blank hides the link. |
| `email` | Whether orders placed while away get the email. |

Dates are calendar dates in the store's time zone (**Settings > General**). `shared/vacation.ts` reads and checks the
JSON for every part, filling in defaults, and refuses any other `version`, so a reader never guesses at a shape it
doesn't know. Storefront access is `public_read`: a theme reads it as `shop.metafields['app--<app ID>'].vacation.value`.

## When each part acts

`vacationPhase` in `shared/vacation.ts` places a date against the vacation, and every part uses it:

| Phase | From | What changes |
| --- | --- | --- |
| Upcoming | Until the notice starts | Nothing. |
| Soon | `notice.daysBefore` days before the first day | The notice says what's coming. |
| Away | The first day through the last | The notice, the Ship date block, checkout and the email all act. |
| Over | The day after the last | Nothing. The vacation can stay; it does nothing. |

## The page

Staff choose the first and last day away and, when taking orders, the ship date. The return is midnight after the
last day in the store’s time zone. The schedule and previews follow the draft. The badge describes the saved vacation.
A pause requires confirmation, including when checkout closes immediately. Gift cards and digital-only carts still work.
The app does not place fulfillment holds or change carrier prices. A merchant-selected dispatch day takes
precedence over the ordinary cutoff while away. Choose a day that matches Store facts. New conflicting dates
are rejected and existing conflicts suppress dispatch claims. A schedule is store-wide. Review each origin,
local delivery area and pickup location separately. The staff session must have the corresponding checkout
validation or delivery customization permission for schedule changes.

- Save and Discard use App Bridge. The Worker exchanges the signed session for an online staff token. It rereads the
  shop, date, time zone and saved version, validates the form, prepares the checkout function and writes the metafield
  with Shopify’s compare digest. An out-of-date form keeps its edits until staff reload. Check again refreshes store
  checks without losing a draft.
- Store checks distinguishes detected blocks in the published theme from custom theme choices. Confirm each custom
  placement on the storefront. The notice, product and cart checks are independent and tied to the published theme. Changing a selection does
  not edit theme files. Review delivery dates and pickup times in Shopify before leaving and on return.
- Cancel vacation removes a future schedule. End vacation sets yesterday as the last day or clears the schedule on
  day one. Neither action enables checkout functions. Shopify’s delete operation has no compare digest, so avoid
  simultaneous edits during cancellation.
- While away, the first day is fixed. Order counts and order links use the same shop-local interval, including daylight
  saving changes. Email history loads separately. After return, review the previous vacation and plan another.

## Permissions

- `read_orders` and protected customer data, for the email: see [the vacation email](vacation-email.md#permissions).
- `read_shipping` reads the delivery dates setting.
- `write_delivery_customizations` and `write_validations` turn on the two checkout functions.
- `write_themes`, which covers reading themes, lets the setup guide check whether the live theme has the notice and the
  Ship date block.
