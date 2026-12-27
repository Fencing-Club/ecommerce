# Rewards release and recovery

## Market-driven shipping

Check the shop feature flag before rollout. The [Shopify upgrade guide](https://shopify.dev/docs/apps/build/orders-fulfillment/market-driven-shipping/upgrade-your-app)
describes the switch. A store keeps its profile IDs and separate market selections. Switching models never maps
rates by name. If Shopify cannot confirm the model, leave shipping in Shopify. Gift settings remain available.

Staff can grant read access to inspect Markets. Managing thresholds requires write access, which also permits reads.
Check access for both staff and the Worker. Verify the selected owner, inherited markets, option ID and existing minimum.
Only active regional owners with a single verified rate group, no collection filter and the shop currency qualify.
Flat, weight, order value and carrier options retain their paid rates. Ambiguous inheritance excludes its possible
owners. Rewards and Trust Signals advertise a minimum only for a flat option whose single group covers every
active online fulfillment location with inventory levels. The check compares Shopify location IDs on each
refresh. An empty origin list, missing location or inventory access, a partial list (including more than 50
origins in one group), or an unverified delivery customization can suppress the message. Weight, value and carrier
options remain manageable in Shopify and Rewards without a blanket storefront promise.

Saving captures the original minimum, including a blank one. A future schedule leaves that value in place.
The five-minute job applies the promotion and restores the original at expiry. Turning it off or removing an
option also restores that value. If access changes or the market, option or minimum no longer matches, inspect
Shopify before retrying. Recovery can finish an exact result or release an unchanged reservation after two
minutes. For mixed results, review each rate in Shopify and release management without overwriting other edits.
Shopify does not offer an atomic compare and swap across market updates. Avoid concurrent rate edits during a save.

Verify both storefronts after a model change. A published minimum expires within 15 minutes without renewal.
If a grant lapses, a scheduled change can stall. Check the actual checkout rate in Shopify. Results omit market
shipping attribution because the order's opaque shipping handle cannot verify a managed option ID.

## Checking market reads

The initial read requests ten markets per page. Each market starts with two parents and two delivery options.
Additional pages follow each cursor separately. A save reads the full graph before the first write and after the
last. Between writes it checks the selected owners, inheriting descendants and the first overrides. A different
relationship version stops the save. Every mutation still checks the model, grants, shop, currency, settings
digest and reservation. The graph stays local to that save. Each full read also requests locations in pages
of 50. The table includes one location page for each full read.

The single-option fixtures in `tests/rewardsMarkets.test.ts` measure these Admin API request counts. Save counts
include the mutations and model and scope checks inside `writeMarkets`. They exclude the journal callback.

| Markets | Owners edited | Initial read | Save |
| ---: | ---: | ---: | ---: |
| 1 | 1 | 2 | 7 |
| 10 | 3 | 2 | 15 |
| 50 | 5 | 6 | 32 |
| 100 | 10 | 11 | 62 |

Before rollout, repeat with a controlled development store. Record only the operation name, request count and
Shopify's [requested and actual query costs](https://shopify.dev/docs/api/usage/limits) from `extensions.cost`.
Local fixtures cannot measure Shopify's cost or throttling. Check nested pagination and missing permissions.

## Interrupted shipping saves

The decision in `shared/rewardsJournal.ts` uses the saved plan, current rates and time. It cannot issue writes.
The adapter in `shared/rewardsAdmin.ts` verifies the current store and rates before applying the decision.

A reservation in the app's `rewards-shipping-save` shop metafield prevents concurrent saves. After two minutes,
refresh Free shipping. For profile shipping, recovery reads the profiles again. If nothing changed, release the reservation and retry.
If every intended change to known methods can be verified, finish recording those changes. Recovery never
replays a profile write.

For any other result, compare the current methods in **Shipping and delivery** with the intended changes.
Releasing management leaves the rates themselves untouched, including any active rates. Resolve unwanted
methods in Shopify, then explicitly select each method to manage again. A newly created ID after a timeout
always needs this review. A matching name, price and minimum cannot identify its creator. Restricted rates
must be inactive before releasing them. Never clear the reservation by editing private app data.

## Release holds

- Inventory existing customer restrictions before changing the delivery Function. Keep the prior release
  active until each restricted method has been positively identified and deactivated or replaced with a
  verified equivalent. The new Function cannot distinguish methods by title. Confirm paid, pickup, split,
  translated and renamed options at checkout. Bind existing scheduled methods to verified profiles and
  location groups before enabling scheduled changes.
- Generic `_reward` lines and amount-based attributes can belong to another program. Never bulk-delete,
  discount, convert or block them. Hold rollout while outstanding gift carts or cached writers could create
  paid surprises. Identify them from independent merchant evidence, have shoppers review their carts and
  reselect gifts, and confirm old tabs and outstanding checkouts are resolved. If that cannot be established,
  keep the hold. There is no reliable automatic inference from the old fields.
- Preserve settings, IDs, currency overrides, stock, pending writes, outstanding custom packing instructions
  and event history. Reconcile queued orders and returns before retiring choices. A delayed event sees current
  definitions. Review unrecognized choices, failed order edits and last-unit conflicts manually before packing.

## Coordinated change

Back up exact app and theme versions, settings, checkout configurations, rate IDs, bindings, conditions and
activation states. Quiesce gift writes during the transition. Keep the storefront disabled until matching
Worker, discount, validation and Bundle readers are ready. Regenerate checkout settings for the existing IDs,
verify the validation is enabled and inspect the persisted attribute variables and exact product choices.
Publish the variant reference definition and verify the exact IDs in Liquid for each market.
Confirm the discount and validation agree before enabling the new extension and native theme writers together.
Check the cart, drawer, checkout and staff order views with test data. Verify a decline, a removal, a competing
discount, concurrent stock loss and an unrelated paid item. Check all intended markets and B2B catalogs.
Test direct cart links and stale tabs. Stop if any choice becomes a paid item or an unrelated option changes.

For rollback, pause new selections, reconcile outstanding orders and carts, and restore compatible readers,
settings and writers as a set. Compare current shipping IDs and conditions against the backup first. Preserve
concurrent merchant edits and the stock ledger. Leave any uncertain method for explicit review.

## Packing review

Filter Shopify Orders by `Merchant Kit - review gift before packing` before picking gifts. The Worker adds this
tag for an unresolved custom choice, a stock conflict, an uneditable order with an outstanding gift or a delayed
free product claim with uncertain settings. It preserves the original tier and choice IDs under Additional details
or on the product line. Compare those IDs with the shop's saved definitions from order time and the free items
already on the order. Resolve missing stock and reconcile any manual additions before removing the tag.
Never substitute a current gift solely because its amount or name matches.

This flag requests staff review. It cannot stop automated fulfillment. An installation without historical
definitions needs a separate merchant record to resolve a retired choice. If order tag writes fail, investigate
the failed event before fulfillment. The Worker retries failed writes. It never uses order tags to grant gifts.
