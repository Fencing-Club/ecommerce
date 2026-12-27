# Structured data

The structured data embed tells search engines about the store in schema.org JSON-LD: who it is, how to reach it, its
return policy, how its orders ship and when it's open. Google uses it for the store's knowledge panel and for return
and shipping details beside its products. It's an app embed in the page head, in the app's one theme app extension
(`extensions/storefront/blocks/structured-data.liquid`), so it adds nothing to the theme's code and leaves nothing
behind when it's turned off.

## Launch checklist

**Structured Data and Issues are complete in Merchant Kit.** Contoso Camp verification finished on
December 20, 2026. Three checks remain open for launch.

- [ ] **Verify both Google integrations with live data.** Use an authorized Shopify store with a matching
      Merchant Center website, processed listings and a verified Search Console property. Connect both services
      through Shopify. Compare a real variant with Shopify, its storefront offer and the processed listing.
      Check a URL inspection and impressions against Search Console for the same dates. Verify refresh,
      reconnection and independent disconnection using [Google comparisons](google-comparisons.md).
      Contoso covered sign-in and the no-match case. Its listing comparison used simulated Google data.
- [ ] **Complete Google OAuth verification and publishing.** Review the production consent screens, domains,
      callbacks and scopes for the separate [Merchant Center](google-comparisons.md#configure-and-operate-the-worker)
      and [Search Console](search-console.md#googles-setup) projects. Complete Google's required verification,
      publish both consent screens and confirm that a merchant outside the tester list can connect and refresh.
- [ ] **Recheck Shopify compatibility and permissions after the app split.** Review the standalone app's
      [required and optional permissions](installation.md#permissions-and-release-decisions), staff access
      and Shopify compatibility declarations. Verify installation, embed behavior, market shipping, permission
      loss, uninstall and reinstall on a development store. Confirm that Shopify settings survive removal.

## Storefront coverage

Open Coverage and enter a storefront path to inspect its current HTML. Check page also compares public pages
with a browser sample when the shop, theme, market and markup can be verified. Each group shows a subject and its properties.
From Issues, choose View page coverage in an affected page’s menu. Script numbers follow document order. Filter by property, type or displayed value. Matching and conflicting values
appear separately from ownership. Check the product, market and seller before changing another publisher's settings.
Compare conflicting values pairs each price, availability, rating or barcode with its declaring script.
For linked offers, this can differ from the script that defines the product.
Filter by barcode or GTIN to see identifiers and gaps. Product and offer headings retain a single numeric Shopify variant selector on the checked product’s URL so you can distinguish variants. An ISBN or a GTIN on every linked offer also counts.
Only add an identifier the manufacturer assigned. Coverage lists up to 25 comparisons.
The report separates Already provided, Missing, Filled by Merchant Kit and Couldn’t verify. It identifies our
markup even when it cannot prove a gap. Only a comparison with a verified earlier gap can establish
that we filled it. A missing field in HTML may appear after scripts run. Inline signals without reliable ownership
stay unverified. A check here does not change the saved Issues report or send alerts.

On canonical product pages, the embed passes an inert candidate to a deferred script even before store approval.
Without a current approval the script keeps only public catalog fields on the product, variants and offers.
It leaves out the seller, policies, shipping, store information and other page markup. Other page types
require a current approved identity. The rendered marker identifies embeds that support this split.
Shopify supplies product, variant, offer and article data through its Liquid structured_data filter.
The home page, collections, blogs and pages use the Shopify title and canonical URL. The script checks the
document for existing markup before adding a separate JSON-LD script. It removes its own supplement if another
publisher appears. Complex contexts, malformed scripts, inline markup and ambiguous product evidence block additions.
It never edits a theme or another script. The candidate limit is 65,535 characters. For one product with a matching
name, canonical URL and stable fragment ID, a separate fragment can supply an absent image, description, brand or
rating. Shopify's root-relative product IDs and equivalent absolute IDs refer to the same subject.
When both the candidate and published product have IDs, they must resolve to the same fragment on the
canonical page. A featured product with its own URL and matching fragment ID does not block the main
product. A second description of the main product stops supplementation. The supplement leaves an existing offer alone.

Breadcrumbs require a visible labeled trail ending on this page. A collection can describe visible product links in
its product grid. A page can describe one explicitly marked `data-faq` section with visible `data-question` and
`data-answer` siblings. A store-written section titled “Q&A” or “Questions and answers” follows the same rules.
Each question must have one answer. A customer submission form, extra answers or a product page prevent
automatic FAQ publication. An existing QAPage can use suggested answers. A labeled FAQ section can also use native `details` and `summary` elements with simple
text answers. A shopper must be able to expand each answer. Hidden content, duplicate questions, ambiguous sections
and unrelated accordions prevent publication. Unrecognized templates stay as they are.

Ratings need a matching, visible product summary. The Shopify reviews fields are the common adapter for apps that
sync them. Loox, Stamped, Judge.me and Okendo can also supply product values directly. Okendo's app-owned rating
includes the scale. Judge.me can supply a number or a Shopify rating. A disagreement between sources withholds
the aggregate. The Judge.me, Loox, Yotpo and Okendo adapters
require the widget's own product ID, average and count to agree with the product data and a visible summary.
A star graphic can supply a score alongside a visible review count. Loox can display a near-perfect score as
five filled stars. The exact average still has to agree across the product metafields and the widget.
Loox can label a whole badge and mark its visible stars and count as decorative. The badge label,
displayed count and saved count must agree. In a count-only Loox badge, “1,234 reviews” and “(1,234)”
both mean 1234. Scores can still use decimal commas. When Okendo only shows stars, the stars need an accessible
score and scale beside a visible count. A recommendation badge for another identified product stays
out of the comparison. A badge with an ambiguous owner cannot establish a match.
Merchant Kit supports Yotpo’s rating button and separate score and count panels. When the button announces the score
through screen-reader text, Merchant Kit checks the visible count and the fill of all five stars against
the product fields. A count beside unlabeled stars cannot verify an average.

For a manual Yotpo installation, add the [Reviews Widget loader](https://support.yotpo.com/docs/adding-the-reviews-widget-to-shopify)
once and use separate instance IDs for the reviews panel and [star rating](https://support.yotpo.com/docs/shopify-installing-the-yotpo-star-rating-on-product-pages).
Both need the same Shopify product ID. Only the public loader key belongs in a theme. The widget can display
reviews without populating Shopify’s product fields. [Yotpo’s Shopify Metafields Sync](https://support.yotpo.com/docs/yotpo-reviews-rich-snippets)
requires a connected Shopify store on Starter or higher. Check the fields separately. Merchant Kit withholds
the rating if it has no matching product data or if another publisher already provides an aggregate.

Stamped can identify the product on its badge or the surrounding product container. If both are present,
they must agree. A hydrated badge needs matching star and caption values and a visible count.
On themes without a main landmark, a summary must sit inside an article or section and identify the same
product as Shopify’s page metadata. A conflicting Shopify product ID or resource type prevents a
rating on any theme. Generic summaries cannot supply that evidence.
The other widget selectors use a product-bound textual summary.
An explicit scale such as “4.5 / 5” or “4.5 out of 5” distinguishes the maximum score from a second count.
A generic label inside a provider badge cannot override the badge’s product or rating checks.
Merchant Kit checks again when a widget or script changes. Even a partial JSON-LD fragment with
`ratingValue`, `ratingCount` or `reviewCount` can indicate another publisher and blocks a new aggregate.
Conflicting counts, unsupported scales, unrecognized summaries and hidden widgets leave ratings out.
No review text or customer details are required.

To add a provider, register a selector and a summary matching strategy in `reviewAdapters` in
`extensions/storefront/assets/structured-data.js`. Choose a badge, separate labels, an accessible summary or
a textual score with its scale and count. A custom matcher receives the visible widget and the verified score
and count. Declare its product owner, identity attribute and any extra attributes to watch. The registry feeds
the mutation observer. Use the shared product guard and leave publication to the common rating function.
Providers that sync Shopify's standard reviews fields need no Liquid change. For a separate product source, add
one score, count and scale tuple to `structured-data-candidates.liquid`. Test a positive match, disagreement,
related products, loading and removal. Never infer a rating from a provider name or installation alone.

### Review providers

See the [compatibility inventory](review-compatibility.md) for adoption, provider status and priorities.
The shared theme matcher supports Dawn-style ratings when visible stars have an accessible score and scale
and the visible and spoken counts agree. Product widgets can show an explicit score and count such as
“4.5 / 5 (17 reviews)” or “4.5 (17)”. A visible star graphic with an accessible score and scale can also
confirm a visible count. An empty widget or a count alone cannot supply a rating.

The following configurations use the same publication and duplicate checks.

| Provider | Product fields | Widget evidence |
| --- | --- | --- |
| [Klaviyo](https://help.klaviyo.com/hc/en-us/articles/23730830399515) | Standard Shopify rating and count with sync enabled | Match the [star widget](https://help.klaviyo.com/hc/en-us/articles/16318951826331) by `data-id`. For the labeled badge, check the spoken score and count, the visible count and all five full, partial or empty stars. An unloaded widget supplies no evidence. |
| [Fera](https://help.fera.ai/en/articles/6342895-shopify-review-metafields) | Standard Shopify rating and count with sync enabled | Match `data-product-id` in the app block or `data-product_id` in the manual container. The exact score can be transparent screen reader text. Require five visible star fills that match the score and a visible count that matches the spoken count. |
| [Junip](https://help.junip.co/en/articles/5544190-adding-junip-to-your-2-0-theme) | Standard Shopify rating and count | Match the product ID and both summary attributes when supplied. A labeled star group can expose the exact average and count beside a visible count. |
| [Ryviu](https://docs.ryviu.com/en/articles/34-add-review-rich-snippets-for-your-shopify-product-page) | The first two parts of `ryviu.product_reviews_info` give count then average | Match [the widget](https://docs.ryviu.com/en/articles/108-install-ryviu-widgets-for-shopify-vintage-theme) by `product_id`, `reviews_data` and visible values. Turn on **Show average rating** or use a custom format such as `{rating} / 5 ({count})`. Star colors alone cannot confirm an exact average. |
| [Air Reviews](https://docs.avada.io/air-reviews/display-reviews/star-rating/add-star-rating-to-product-card/) | Shopify fields and `air_reviews_product.review_avg` and `review_count` | Match both badge attributes and require a product ID on the badge or container. A single standalone Shopify summary without an ID needs matching Shopify page metadata and Air’s own pair. Check the visible count, spoken score and each star’s fill. |
| [Ali Reviews](https://help.alireviews.io/en/article/manually-add-star-rating-by-copying-code-u6b6fs/) | Shopify fields can update after the widget. Wait for a matching product score and count. | Match the star widget’s `product-id`, `product-handle` and displayed summary. The installed badge repeats the same values in its accessible label. Withhold ratings when the two disagree. Preserve [existing rich snippets](https://help.alireviews.io/en/article/does-ali-reviews-integrate-with-google-rich-snippets-1vwolkb/). |
| [REVIEWS.io](https://support.reviews.io/en/articles/9184882-shopify-metafields) | Use the product’s `reviewscouk.rating` and `reviewscouk.total` together. Check any standard score and scale for agreement even if the standard count is absent. | Match the product ID and handle at the end of the app block’s SKU list or the start of the [manual snippet](https://support.reviews.io/en/articles/9184834-manually-installing-shopify-widget-snippets). The button’s accessible name must agree with the visible count and five quarter-star icons. The count may be hidden from screen readers when the button announces it. Preserve existing widget schema. |
| [Trustpilot](https://apps.shopify.com/trustpilot) | Requires an independent score and count for this product. Standard sync is unconfirmed. | Only the [Shopify product ID first layout](https://namastudio.it/en/blogs/blog/come-integrare-il-widget-trustpilot-nel-tuo-negozio-shopify) with a readable numeric summary in the page qualifies. Exclude embedded frames and service ratings. |
| [Vitals](https://help.vitals.app/article/326-product-reviews-rich-snippets) | No dedicated field mapping. | Preserve existing native markup and withhold duplicate ratings, including when the markup appears later. |

Provider guidance checked December 15, 2026. A provider's default describes a setting. Only the storefront can
establish whether a matching rating is present for this product. An existing rating takes precedence. Inspect
both the response and the rendered page before recommending a configuration change.

| Provider | Product data and visible evidence | What can already publish a rating |
| --- | --- | --- |
| [Judge.me](https://judge.me/help/en/articles/8394936-displaying-product-ratings-and-review-counts-with-judge-me-metafields) | Shopify rating fields or app-owned `review_average_rating` and `review_count`. Match the preview badge to its product. | [Rich snippets](https://judge.me/help/en/articles/8409296-displaying-product-ratings-in-google-search-results) are enabled by default. |
| [Loox](https://help.loox.io/support/solutions/articles/501000353558-shopify-standard-metafields-for-loox-reviews) | Shopify fields or `loox.avg_rating` and `loox.num_reviews`. Check the badge, visible count, spoken count and marked half stars against the stored score. Keep the stored precision. | [Loox SEO](https://help.loox.io/support/solutions/articles/501000162493) adds snippets when enabled. Check for another product rating before enabling theme schema. |
| [Yotpo](https://support.yotpo.com/docs/yotpo-reviews-rich-snippets) | Use Shopify fields when Metafields Sync is active. Match the product summary, visible count and supported accessible score. | Eligible plans enable automatic snippets by default. Check field sync separately. |
| [Stamped](https://stampedsupport.stamped.io/hc/en-us/articles/8868043217947-Shopify-Metafields) | Shopify fields or `stamped.reviews_average` and `stamped.reviews_count`. Require the badge or parent to identify the product and the summary to display a score and count. | The [main widget guide](https://stampedsupport.stamped.io/hc/en-us/articles/10098081315483-Google-Rich-Snippets) calls for a manual snippet. Check other schema sources before adding one. |
| [Okendo](https://docs.okendo.io/docs/on-site/storefront-metafields/product-metafields) | Shopify fields or the app-owned `average_rating` object with its scale and `review_count`. Check the product-specific star summary. | [Okendo](https://support.okendo.io/en/articles/3813081-set-up-google-rich-snippets-for-product-ratings) enables rich snippets for new customers by default and documents separate setup for an existing graph. |

A matching widget is evidence for the displayed value. Its selector cannot prove who emitted a script.
Local replay covers the listed configurations and the shared theme layout.
See [installed checks](review-compatibility.md#installed-checks) for the configurations tested on a development store.
If the saved value, displayed score, count or product identity disagrees, withhold the aggregate. Keep checking
other product properties independently. After changing a provider setting, recheck the same product, including
late-loaded markup and any product recommendations.

Browsers with the Navigation API recheck the supplement on history changes, including changes that do not
reload the page. Moving to a different path or query withdraws it. Going back rechecks the current evidence.
Other browsers rely on page, history traversal, form and relevant document changes.

The scheduled HTTP checker sees the original HTML. A candidate alone cannot prove a browser added markup or Google processed
it. Run Check page after a theme change. A server-rendered product remains preferable
for rapidly changing prices and availability.

### Offer eligibility

For new product graphs the embed matches every Shopify offer to a unique variant URL, up to 50 variants.
If the product and offer identify different variants, the embed skips the graph and offer links.
Above 50 variants it can link policies to existing offers. It skips creating a replacement product graph.
Variant metafields override product defaults. Use `structured_data.condition` (new, used, refurbished)
and `structured_data.lifecycle_status` (preorder, backorder, discontinued). The first two require a buyable
variant and the last requires an unavailable one. Missing values leave Shopify's availability alone.
Quantity rules add minimum and maximum units to eligibleQuantity. The price stays the unit price.
Non-unit steps, quantity pricing, B2B and uncertain matches suppress the new graph. A required selling plan on
even one variant also blocks the new graph, including products with a mix of subscription and one-time options.
Existing offers stay untouched.

### Visible content hooks

Inside main, mark one visible container per type. Use visible text for all labels. The embed skips
incomplete content and types already supplied by the theme or an app. These hooks require theme setup.

- `data-mk-program` needs `data-program-name`, `data-description` and one or more `data-tier` elements.
  Give each tier a unique HTML ID, a `data-tier-name` and either a visible member pricing benefit
  (`data-member-price`) or a positive integer in `data-points-per-unit` for points per currency unit.
  A visible `data-tier-description` can describe each tier. The program links to the store organization. Private balances and personalized prices stay out.
- `data-mk-recipe` needs `data-name`, an image and one element per ingredient (`data-ingredient`)
  and instruction (`data-step`) in reading order.
- `data-mk-video` needs `data-name`, a video with a poster and a time element with the
  publication date in its datetime attribute (YYYY-MM-DD). Use a public HTTPS URL on the video’s `src` or on one nested `source`.
  Add `data-description` to the visible video description. The embed skips multiple sources, media conditions and competing video markup.

## What it writes

After approval, one `OnlineStore` node with the `@id` `{shop.url}/#organization`, on every page. Being on every page lets a theme's
product offers point at its policies by `@id`.

- **Identity, from Shopify:** name, URL, logo and description from Brand, the cover image (or the logo) as `image`,
  its social links as `sameAs`, and the store email and phone. The sync accepts international numbers and normalizes US and Canadian national numbers to +1.
- **`contactPoint`:** customer service with the store email and phone, and support hours when they're set, then the
  other contacts.
- **A place to visit:** when staff give visiting hours, the node is also a `Store`, with the store address, its
  coordinates and `openingHoursSpecification`. Only explicit visitor closures are added as closed days. Without
  visiting hours, the address stays private.
- **`hasMerchantReturnPolicy`** (`#return-policy`): the return window, countries, methods, fees, restocking fee, label,
  conditions and refund types in Google's terms, and Shopify's refund policy page as `merchantReturnLink`. A store that
  takes no returns says only that.
- **Shipping service** uses the existing shop URL with the #shipping fragment. Only reviewed, supported zones
  include a rate and estimated days. A dispatch vacation changes the handling estimate without closing the shop.

## Publication and evidence

Opening the page refreshes [store facts](store-facts.md). Publishing store details requires an explicit review.
Unconfirmed details, a different market domain or a changed name suppress the store description.
Public product markup can still run on matching canonical product pages. Keep the head embed enabled.
Staff can approve publication only after the home page returns a single active embed marker.
The nightly sync checks for that marker and the matching published store node. If either disappears on a
verified canonical home page, the sync withdraws publication and keeps the saved draft.

## Offer links

A compatible theme sets `merchant_kit_offer_links` and `structured_data_enabled` to true. Its product template
publishes offers with the canonical product URL followed by `?variant=<id>#offer` and delegates policy links
to the embed. The embed writes a separate JSON-LD graph in the initial response. It links only the policies
it publishes. Shipping requires a matching currency and a physical variant. Subscription-only variants and
business buyers are excluded. Switching off the embed or withdrawing approval removes definitions and links together.

For a destination with no common rate, a compatible theme can link a verified profile price to the exact
variant. The embed writes the destination and price directly in that offer's `shippingDetails`. This requires
a matching product profile, destination and currency. A profile price never becomes the store's shipping service.

Shopify wraps rendered app snippets in HTML comments, even when all rates are withheld. The embed strips
those comments from the captured shipping conditions before deciding whether to publish a shipping service.
The [shipping rules](store-facts.md) preserve price and weight conditions and restrict each market's rates
to the right destination. If no public rate qualifies, the return policy and its offer links can still appear alone.

If the theme doesn't define the link setting, Merchant Kit checks the page in the browser. It can supplement
a single matching product or group with up to 250 verified variants. Existing offers need a local ID and an
unambiguous variant URL. It preserves existing policies, leaves other sellers alone and skips competing
products. Compatible themes get policy links in the original HTML in batches of up to 50. For other themes
with 51 to 250 variants, Liquid sends just variant IDs and shipping eligibility to the browser. All variants
must match before links appear. If Shopify returns an incomplete collection or more than 250 variants,
the embed skips offer links. When Merchant Kit supplies a missing product it links its eligible offers directly. An explicit
false setting disables automatic links. Other publishers may still supply their own. Check Issues after
a theme change. To resume after withdrawal, enable the embed and select **Review details** on **Overview**.

A store behind a password is checked with the password staff entered on the Issues page. Without one, or with a
wrong one, the page says it can't check the store.

A competing description withdraws publication while preserving the draft. An unavailable page cannot extend
shipping freshness. The marker reports template, country and locale. A separate script supplies the store node when confirmed.
The theme may link to the existing organization, return-policy and shipping identifiers. Keep intentional offer
exceptions. Compare the same entity before changing an app setting.

The Worker checks the home page and up to three distinct public products on that origin. A missing catalog,
unreachable sample or unknown template limits the evidence. These server responses cannot establish what a
client script later adds. Use the theme editor to verify placement and inspect the published markup separately.

The storefront embed publishes its approved store record in the script with ID `store-schema-publisher`.
The theme and the page inspector both check the `data-store-schema` marker before attributing any details
to the embed. The marker identifies the source of the markup. It does not authorize publication.
