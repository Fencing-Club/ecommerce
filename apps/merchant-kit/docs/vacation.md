# Vacation mode

While the store is away, nothing it shows should promise a date it can't meet. Staff plan the time away on the
**Vacation** page, under **Apps > Merchant Kit** in the admin's sidebar, and choose what happens to orders placed
meanwhile:

- **Keep taking orders:** orders come in as usual and wait in Unfulfilled. Checkout adds the ship date to each shipping
  and local delivery option, and each order that has something to ship gets an email saying when it ships.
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

The page is `admin/src/vacation/` in [the embedded admin](embedded-admin.md), and its form saves through the admin's
save bar. Saving also turns on what the orders setting needs: checkout's ship dates while orders keep coming in, or the
Vacation checkout rule while they're paused. Each is installed the first time and switched back on if staff switched
it off; a banner says so when one is off while it's needed.

- **Setup guide:** each step is checked against the store: the vacation saved, the notice switched on in the live
  theme, the Ship date block in the product template, and, while orders keep coming in, Shopify's delivery dates
  turned off. Its buttons open the theme editor with the block added, or shipping settings.
- **Themes that draw their own:** a theme can draw the notice or the ship date itself, as Fencing Club's does, so its
  steps can't find the app's blocks. **Use your theme's notice** saves `$app:vacation_theme_notice` and **Use your
  theme's ship date** saves `$app:vacation_theme_ship_date`, each `true`, and the step counts as done. **Use the app's
  notice instead**, in the notice section, and **Use the app's block instead**, under the done Ship date step, delete
  them again.
- **Before the vacation**, **Cancel vacation** deletes the metafield.
- **While away**, the first day is fixed, and the page shows how many orders have come in, how many got the email,
  and the [vacation emails sent](vacation-email.md#the-emails-sent). **End vacation** makes yesterday the last day, or
  deletes the vacation on its first day.
- **After**, the page shows how the vacation went, with its emails sent, and reminds staff to turn delivery dates back
  on.

## Permissions

- `read_orders` and protected customer data, for the email: see [the vacation email](vacation-email.md#permissions).
- `read_shipping` reads the delivery dates setting.
- `write_delivery_customizations` and `write_validations` turn on the two checkout functions.
- `write_themes`, which covers reading themes, lets the setup guide check whether the live theme has the notice and the
  Ship date block.
