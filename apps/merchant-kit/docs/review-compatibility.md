# Product review compatibility

Audited 17–18 December 2026. Stamped rechecked 24 December 2026. An installed pass
applies to the configuration tested. A local pass describes a particular widget shape. It cannot establish a vendor's
settings, the source of a script, sync freshness or merchant demand.

## Where to invest

1. **Start with Judge.me and Loox.** Together they account for 520,032 of 727,718 detections (71.46%) in
   the ranking below. Keep Okendo’s populated widget in regression coverage. Verify Stamped’s field sync
   after reconnection. **Yotpo is supported** when its visible product rating and count match Shopify’s standard
   review fields. The [free account](https://www.yotpo.com/pricing/reviews/) lacks Shopify field sync.
2. **Use the shared path first.** Klaviyo with sync enabled, Fera with sync enabled and Junip together add
   18,642 detections (2.56%). All three use the same Shopify fields. The installed tests confirmed Klaviyo sync,
   Fera display and Junip’s response to changing values. Verify who writes the fields before promising sync.
3. **Keep Ryviu’s numeric layouts and both Air and Ali summaries.** Air and Ali both populated standard fields
   on isolated test products. Air also supplied a separate product pair. Ali's widget updated before Shopify.
   Investigate Trustpilot product usage separately. Its total includes merchants who may only show service reviews.
4. **Keep the REVIEWS.io widget in regression coverage.** Its fields synced before its badge loaded.
   Check the visible count against the accessible label. Vitals passed the duplicate check on a draft
   with its search markup disabled. Keep its scope limited to coexistence.
5. **Leave the rest demand-driven.** Reconsider a provider when a qualified merchant needs it, a vendor publishes a
   reusable contract or adoption rises. Use one shared regression suite for standard fields. Retest a custom widget
   on a relevant change or a reported failure. Skip routine installation sweeps for the long tail.

These priorities weigh observed adoption, overlap with Ilana and the work needed to maintain a trustworthy data
source and visible summary. There is no sales or conversion data here.
A smaller provider tied to paying merchants can outrank a popular bundle.

## How to read the inventory

[Ilana Davis's published matrix](https://www.ilanadavis.com/blogs/articles/review-apps-supported-json-ld-seo/)
lists 39 unique names across both categories. This inventory retains 32 with a current product and a usable
listing or vendor setup guide. **Both** means Klaviyo with and without sync or Yotpo with and without rich
snippets. Ilana's limited integration and Merchant Kit's duplicate suppression are different capabilities.
Preserving someone else's markup does not establish that Merchant Kit can publish an aggregate.

**Replay** means the provider has a local adapter and synthetic tests. **Verify** means the specified configuration
can use the shared path if the storefront shows a supported product summary. A different widget may need a matcher.
**Build** requires new mapping or matching work. **Inspect** means the field pair or product identity remains
unconfirmed. Check those before writing code. **Hold** means no dedicated maintenance. Missing data is unknown.

**Local status** applies to the listed configuration. ✅ Done means implemented and tested locally. 🟡 Partial means
only the shared path or a limited layout is covered. 🛠️ In progress means work is underway. 📋 Queued means work
has yet to start. ⏭️ Skip means no dedicated work unless merchant demand changes.

**Shared** means Merchant Kit can use Shopify’s `reviews.rating` and `reviews.rating_count` when both are in sync
and a supported theme summary visibly confirms them for the same product. **Yes + adapter** also covers specific
vendor widgets. **Unknown** means the field pair is unconfirmed. Duplicate suppression applies independently.

## Installed checks

We tested 13 installed review apps and a manual Yotpo integration on an unpublished development theme.
We temporarily disabled the theme’s schema to check individual blocks and identify other publishers.
After testing, we restored the theme setting and removed the test section, the manual loader and widgets,
all 13 review apps and the temporary Klaviyo email integration.
The table separates installed results from the local implementation status in the adoption tables below.
Of the 14 providers, 12 have support for the configurations described here, including Vitals for coexistence
only. Stamped needs reconnection and Trustpilot needs sandbox access. Yotpo’s populated display passed local tests only.

| Provider | Store result | Evidence and remaining check |
| --- | --- | --- |
| Vitals | ✅ Coexistence only | Disabling its extra script left one correct aggregate per rated product and none on the unrated control. |
| Judge.me | ✅ Preview badge | One accurate aggregate before and after loading all seven reviews. Two products with conflicting counts and one unrated product had none. |
| Fera | ✅ Rating widget | Three accurate Merchant Kit aggregates on separate products and none on the unrated control. Checked mobile too. Field ownership remains unverified. |
| Junip | ✅ Dynamic summary | On three products the aggregate matched the initial visible summary, then disappeared when Junip cleared the stars. No aggregate for the demo values or unrated product. Sustained display from Junip’s own catalog remains unverified. |
| Loox | ✅ Populated badge | Seven test reviews. Both field pairs and the badge showed 4.3. Merchant Kit emitted one 4.3 rating with a count of 7 and none on the other three products. Check for competing scripts when theme schema is active. |
| Stamped | ⏸️ Reinstall blocked | Four empty badges produced no rating on the development store. The [populated badge replay](#stamped-follow-up) passed. Live field sync remains unverified. |
| Ryviu | ✅ Custom format | One four-star test matched both data sources and produced one aggregate. Deleting it withdrew the rating. The standard layout with the average enabled needed a local fix for adjacent count and unit labels. |
| Air Reviews | ✅ Standalone badge | One four-star test populated both field pairs. The spoken score, count and star fills matched. Merchant Kit emitted one 4.0 rating from 1 and none on five controls. |
| Ali Reviews | ✅ Populated badge | One four-star test populated the badge before Shopify’s standard fields. Merchant Kit emitted one 4.0 rating from 1 after the badge loaded, none on five controls and none alongside two external ratings on the main theme. |
| REVIEWS.io | ✅ Draft candidate | Shopify and the vendor fields matched 4.00 from 1. The updated package waited for the badge and published one matching rating on desktop and mobile. With vendor snippets on, only the vendor rating remained. |
| Okendo | ✅ Populated badge | Seven test reviews imported on the free plan. One 4.3 rating from 7 matched the hydrated badge. Three controls had none. The app-owned field pair was absent, so only the display path was verified. |
| Klaviyo Reviews | ✅ Draft candidate | One four-star test synced to Shopify. The [manual loader](https://help.klaviyo.com/hc/en-us/articles/360020342232) populated the badge. The packaged fix produced one matching rating after load on desktop and mobile, with none on the control. The shared preview still lacked this fix at test time. |
| Trustpilot | ⏸️ Sandbox requested | The installed app offered no product widget. Testing requires the [Product Reviews add-on](https://business.trustpilot.com/features/product-reviews). |
| Yotpo | 🟡 Empty state only | The free account published a test review. Its catalog showed 3.0 from 1 for the exact Shopify product ID. Both manual widgets still showed zero on desktop and mobile after [four hours](https://support.yotpo.com/docs/reviews-widget-troubleshooting-guide-troubleshooting-we-are-investigating-this-issue). Merchant Kit withheld the rating. [Shopify Metafields Sync](https://support.yotpo.com/docs/yotpo-reviews-rich-snippets) requires a higher plan. |

**Vitals passed the duplicate check only.** With its own product schema enabled alongside the theme, two aggregates
appeared. Merchant Kit emitted neither. Turning off Vitals’ star ratings in search for the draft left one matching
aggregate on each of three rated products and none on an unrated product. Keep one publisher active.

Installing multiple apps coincided with zero counts on three products whose average scores stayed unchanged.
Record a baseline before each install and check the fields immediately afterward. A draft isolates theme changes,
but product fields are shared across themes. [Loox describes potential conflicts between writers](https://help.loox.io/support/solutions/articles/501000353558-shopify-standard-metafields-for-loox-reviews).

### Stamped follow-up

On 24 December, Stamped confirmed an account upgrade. The app had been removed on 18 December and the
[Shopify listing](https://apps.shopify.com/product-reviews-addon) no longer offered installation. The development
store had 24 products with a standard rating and 205 with a count. Its unstructured product fields included
neither `stamped.reviews_average` nor `stamped.reviews_count`. The standard fields already existed before reconnection.

On [Stamped’s demo store](https://stamped-demo-store.myshopify.com/), the visible count and accessible score
matched the main widget for Cleansing Bar (3.6 from 8), Every Day SPF 15 Sunscreen (3.6 from 16), Face Serum
(4.2 from 5) and Gel Moisturizer (5.0 from 3). A local browser replay used their product markup, reconstructed
badges and simulated field values. All 22 checks per product passed on desktop and at 390 px. Merchant Kit
withheld ratings before the badge loaded, on conflicting values and after removal. It preserved existing ratings.
The demo theme’s Product had no `@id`, so Merchant Kit left it alone. With a matching canonical `@id` or no
theme Product, matching fields and a visible badge produced one rating.

Two collection cards showed 3.625 while their badges showed 3.6. Merchant Kit withheld the rating when the
replay supplied 3.625. After reconnecting, check both [Shopify field pairs](https://stampedsupport.stamped.io/hc/en-us/articles/8868043217947-Shopify-Metafields)
after a scheduled sync. Compare the actual precision and count against a published test review and an unrated control.

## Top 25 by detected installations

[StoreCensus, 18 December 2026](https://www.storecensus.com/stats/most-popular-shopify-product-reviews-apps)
reports 727,718 installations across these 25 entries. Shares below are calculated against that total. A shop can
install several apps. The category includes service reviews, importers and suites. These figures measure neither
unique merchants nor verified product-review use. The linked live table changes over time.

The eight providers with populated rating checks account for 603,811 detections (82.97%). That includes
the Klaviyo and REVIEWS.io draft candidates. The estimate depends on the detector. Ali Reviews moved from 5,645 on December 13
to 25,111 on December 18. Confirm demand with merchants before treating that change as sales growth.

| Rank | App | Installs | Share | Ilana | Local status | Shared | Merchant Kit decision |
| ---: | --- | ---: | ---: | --- | --- | --- | --- |
| 1 | Judge.me | 454,710 | 62.48% | Auto | ✅ Done | Yes + adapter | Verified the preview badge and delayed review cards. Check conflicts with existing snippets. |
| 2 | Loox | 65,322 | 8.98% | Auto | ✅ Done | Yes + adapter | Verified a half-star display and rounded fields. Check older sync settings separately. |
| 3 | Yotpo | 27,501 | 3.78% | Both | ✅ Done | Yes + adapter | **Supported** with matching Shopify fields and a visible star button or score panel. The free store test covered the empty state. |
| 4 | [Trustpilot](https://apps.shopify.com/trustpilot) | 26,726 | 3.67% | No | 🟡 Partial | Conditional | Replay. Require a Shopify product token first, independent fields and readable product values outside an iframe. |
| 5 | Ali Reviews | 25,111 | 3.45% | No | ✅ Done | Yes + adapter | Standard fields synced after publication. Require the [star widget](https://help.alireviews.io/en/article/manually-add-star-rating-by-copying-code-u6b6fs/) to match the current product ID and handle. |
| 6 | [Ryviu](https://docs.ryviu.com/en/articles/34-add-review-rich-snippets-for-your-shopify-product-page) | 22,101 | 3.04% | Auto | ✅ Done | Custom mapping | Custom format verified. Require the visible numeric average and count. |
| 7 | Okendo | 11,286 | 1.55% | Auto | ✅ Done | Yes + adapter | Badge verified. Check the app-owned fields and product groups separately. |
| 8 | [AG / Air Reviews](https://apps.shopify.com/air-reviews) | 11,130 | 1.53% | Auto | ✅ Done | Yes + adapter | Standard fields synced. Use [Air’s fields](https://docs.avada.io/air-reviews/display-reviews/star-rating/add-star-rating-to-product-card/) for a standalone Shopify summary. |
| 9 | Reputon Google Reviews | 8,930 | 1.23% | No | ⏭️ Skip | Out of scope | Hold. Business reputation. |
| 10 | EC Google Reviews | 8,641 | 1.19% | No | ⏭️ Skip | Out of scope | Hold. Business reputation. |
| 11 | [Klaviyo Reviews](https://help.klaviyo.com/hc/en-us/articles/23730830399515) | 8,313 | 1.14% | Both | ✅ Done | Yes + adapter | Verified sync and the loaded star badge on the draft candidate. Check that the onsite script loads on the target theme. |
| 12 | [REVIEWS.io / Reviews.co.uk](https://support.reviews.io/en/articles/9184882-shopify-metafields) | 5,838 | 0.80% | Auto | ✅ Done | Custom mapping | Both pairs synced. Verify the badge after loading and preserve the vendor’s optional markup. |
| 13 | Areviews | 5,573 | 0.77% | No | ⏭️ Skip | Unknown | Inspect imported versus published totals on demand. |
| 14 | Covet Instagram Feed & Reviews | 5,466 | 0.75% | No | ⏭️ Skip | Unknown | Hold. Confirm product reviews are in use before assessing widgets. |
| 15 | [Fera](https://help.fera.ai/en/articles/6342895-shopify-review-metafields) | 5,190 | 0.71% | Auto | ✅ Done | Yes + adapter | Verified display against existing fields. Check sync ownership separately. |
| 16 | [Junip](https://help.junip.co/en/articles/5544190-adding-junip-to-your-2-0-theme) | 5,139 | 0.71% | Auto | ✅ Done | Yes + adapter | Verified dynamic display and removal. Check sustained display with a populated catalog. |
| 17 | [LAI AliExpress Reviews](https://apps.shopify.com/lai-reviews) | 4,539 | 0.62% | Auto | ⏭️ Skip | Unknown | Inspect the field pair and displayed count after imports. |
| 18 | [TrustShop](https://apps.shopify.com/trustshop) | 4,376 | 0.60% | Auto | ⏭️ Skip | Unknown | Inspect the review module separately from referrals. |
| 19 | Debutify Product Reviews | 3,670 | 0.50% | No | ⏭️ Skip | Unknown | Inspect product binding if requested. |
| 20 | [Bazaarvoice](https://apps.shopify.com/bazaarvoice-reviews-photos-social) | 3,573 | 0.49% | Limited | ⏭️ Skip | Unknown | Inspect syndication, product scope and native markup before custom work. |
| 21 | [Opinew](https://apps.shopify.com/photo-reviews) | 3,281 | 0.45% | Auto | ⏭️ Skip | Unknown | Inspect sync and displayed imported totals. |
| 22 | [WiseReviews](https://apps.shopify.com/wise-reviews) | 3,066 | 0.42% | Auto | ⏭️ Skip | Unknown | Inspect the product widget and published count on demand. |
| 23 | [Trustify Google Reviews](https://apps.shopify.com/google-reviews-importer) | 2,900 | 0.40% | No | ⏭️ Skip | Out of scope | Hold. Separate from Trustify Product Reviews below. |
| 24 | G:Customer Testimonials Slider | 2,868 | 0.39% | No | ⏭️ Skip | Out of scope | Hold. Testimonials alone cannot establish a product average. |
| 25 | ValuedShops / WebwinkelKeur | 2,468 | 0.34% | No | ⏭️ Skip | Unknown | Hold until product-specific use is established. |

## Other entries in Ilana's matrix

The individual StoreCensus pages below use different dates in 2026 and different store populations. Counts are
directional and excluded from the top-25 denominator. A missing count does not mean zero installs.

| Provider | Ilana | Other detections | Local status | Shared | Decision |
| --- | --- | ---: | --- | --- | --- |
| [Stamped.io](https://apps.shopify.com/product-reviews-addon) | Auto | [19,948 on Dec 2](https://www.storecensus.com/stats/app/product-reviews-addon) | ✅ Done | Yes + adapter | Populated badge replay passed. Check stored precision and live sync after reinstall. |
| [Vitals](https://help.vitals.app/article/326-product-reviews-rich-snippets) | Auto | [21,701 on Nov 24](https://www.storecensus.com/stats/app/vitals) | ✅ Done | Duplicate checks only | Installed coexistence verified with Vitals schema off and theme ratings on. No dedicated rating import. |
| [Trustoo.io / CWILL](https://apps.shopify.com/sealapps-product-review) | Auto | [2,237 on Aug 31](https://www.storecensus.com/stats/app/sealapps-product-review) | ⏭️ Skip | Unknown | Inspect under the current name. Avoid a second adapter for the former brand. |
| [Doran](https://apps.shopify.com/doran-reviews-questions) | Auto | [2,092 on Dec 16](https://www.storecensus.com/stats/app/doran-reviews-questions) | ⏭️ Skip | Unknown | Inspect the product count separately from Q&A. |
| [Trustify Product Reviews](https://apps.shopify.com/trustify) | Auto | [1,659 on Dec 16](https://www.storecensus.com/stats/app/trustify) | ⏭️ Skip | Unknown | Inspect on demand. Do not combine with the Google app. |
| [Rapid Reviews](https://apps.shopify.com/rapid-reviews) | Auto | [278 on Jun 17](https://www.storecensus.com/stats/app/rapid-reviews) | ⏭️ Skip | Unknown | Hold. Refresh the older estimate if requested. |
| [Dadao](https://apps.shopify.com/dadao-reviews) | Auto | [23 on Dec 17](https://www.storecensus.com/stats/app/dadao-reviews) | ⏭️ Skip | Unknown | Hold dedicated work given low detected adoption. |
| [Automizely / AfterShip Reviews](https://apps.shopify.com/automizely-reviews) | Auto | [No detectable sample](https://www.storecensus.com/stats/app/automizely-reviews) | ⏭️ Skip | Unknown | Inspect current AfterShip widgets on demand. |
| [BayEngage](https://apps.shopify.com/bayengage) / [TargetBay](https://apps.shopify.com/targetbay-reviews) | Auto | Unknown | ⏭️ Skip | Unknown | Inspect the product review app separately from email installs. |
| [EggViews](https://apps.shopify.com/eggviews) | Auto | Unknown | ⏭️ Skip | Unknown | Inspect product reviews separately from site reviews and Q&A. |
| [Kudobuzz](https://apps.shopify.com/kudobuzz-testimonials) | Auto | Unknown | ⏭️ Skip | Unknown | Inspect product scope before accepting a social or store widget. |
| [Proviews](https://apps.shopify.com/proviews) | Auto | Unknown | ⏭️ Skip | Unknown | Inspect published reviews separately from questions. |
| [ReviewXpo](https://apps.shopify.com/products-review-app) | Auto | Unknown | ⏭️ Skip | Unknown | Inspect standard sync and visible widget on demand. |
| [Rivyo](https://apps.shopify.com/rivyo-product-review) | Auto | Unknown | ⏭️ Skip | Unknown | Inspect separately from Rivo and Ryviu. |
| [Seguno Reviews](https://apps.shopify.com/seguno-product-reviews) | Auto | Unknown | ⏭️ Skip | Unknown | Inspect the review product separately from email usage. |
| [Trust Reviews](https://apps.shopify.com/trustreviews) | Auto | Unknown | ⏭️ Skip | Unknown | Inspect the published subset of imported reviews. |
| [Shopper Approved](https://help.shopperapproved.com/en/articles/9789391-shopper-approved-reviews-shop-app-configuration) | Limited | Unknown | ⏭️ Skip | Unknown | Inspect the product widget separately from seller ratings. |

## Evidence and limits

- [Klaviyo Reviews](https://apps.shopify.com/klaviyo-reviews) offered installation and
  [Klaviyo still documents onboarding](https://help.klaviyo.com/hc/en-us/articles/15937542819355).
  Limit the queue to currently available products with ongoing support. Drop a provider when a sunset is announced.
- [StoreInspect's separate sample](https://storeinspect.com/blog/best-shopify-review-apps) puts Judge.me,
  Loox and Yotpo first and also records Stamped. It sees Fera on 0.23% and Ryviu on 0.22% of its full cohort.
  The order can change with the detector. Do not compare those percentages directly with top-25 shares.
- [Shopify's standard definitions](https://shopify.dev/docs/apps/build/metafields/list-of-standard-definitions)
  describe a pair of fields. The [Dawn product section](https://github.com/Shopify/dawn/blob/main/sections/main-product.liquid)
  separates the accessible score from the displayed and spoken counts. The shared matcher requires the same product,
  visible stars and count, a supported scale and consistent values. It does not identify which app wrote the fields.
- [Implementation and evidence rules](structured-data.md#review-providers) describe each supported configuration.
  Before claiming support for a configuration, compare source and rendered schema, same-product fields, visible
  and accessible values, delayed updates, recommendations and removal on an authorized store. Record the tested
  configuration. Never infer a publisher from a selector or count a withheld duplicate as a working data import.
