# Vacation on the storefront

**Vacation announcement** is a section block. Put it where the notice belongs in the theme editor. Existing
**Vacation notice** embeds keep their saved colors and remain a sitewide option. Both use
`snippets/vacation-announcement.liquid`, the saved message and link, and the store's calendar. Inactive dates show
a labeled preview only in the theme editor. During the notice period, the message explains when shipping resumes or
when checkout for physical items pauses. Digital-only purchases remain available.

## One announcement per page

A native announcement marked `data-mk-vacation-notice="native"` takes priority. Otherwise the first placed
announcement wins, followed by the optional embed. The embed keeps a marker in its original wrapper so removing the
block also removes its positioned notice. Only the embed moves. Without JavaScript the embed stays at its source.
Check placement on themes with fixed or unusual headers. A custom renderer without the native marker should leave
the app notice off. Fencing Club's carousel supplies the marker and keeps its own title, link and rotation.

Override `--mk-vacation-background` and `--mk-vacation-text` together for readable contrast. They take priority over
the saved background and text settings. Existing `.mk-vacation-notice` and `.mk-vacation-ship-date` classes remain
available. The ship date also accepts `--mk-vacation-ship-background` and `--mk-vacation-ship-text`.

## Product and cart

Place **Ship date** separately in product and cart templates. While away, it applies to a shippable selected variant
or a cart requiring shipping, including mixed carts. A gift card or digital item alone needs no ship date. A paused
checkout shows the reopening day. A conflicting dispatch calendar shows a delay without guessing a replacement date.
On mixed products the block follows Shopify selection events or a matching product form's variant ID changes.
It hides a date for an unlisted selection. Themes with custom selectors that emit neither event need a section
refresh. Check those selectors on the storefront. A shipping day does not determine when an individual pickup location will be ready.

## Store checks

Vacation reads the current live theme revision, enabled sections and nested blocks, including alternate templates.
A placed notice covers only the templates or groups listed. **Add announcement to header** requires a referenced
header group. Otherwise the link opens the home page for a new app section. The sitewide embed stays optional.
Vacation lists saved notice placements and checks product and cart separately. It ignores unreferenced section groups.
A missing or unreadable theme is unknown. Review the live page after saving, especially with conditional theme code.
Use **Check again** after publishing. Returning to the page also rechecks the theme without resetting the draft.

Native declarations are per live theme ID and surface. The old shop-wide booleans no longer count as proof.
Confirm each native placement in the published theme. Existing schedules and saved editor settings are unaffected.
When a target doesn't support app blocks, use a compatible section in the editor or the optional notice embed.
Shopify translations drive storefront text with English as the default. Dates follow shop-local calendar days.
The notice and return calculations use noon to cross ordinary daylight saving changes safely.
