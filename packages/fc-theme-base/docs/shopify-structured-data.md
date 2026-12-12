# Shopify Structured Data

The theme writes JSON-LD for search engines from Shopify data. **Enable custom structured data** in the theme settings
turns it all on or off; turn it off only when an app writes the store's JSON-LD instead.

## Where it comes from

- `snippets/structured-data.liquid`, in the layout's head: the page node (WebPage, ItemPage, CollectionPage, AboutPage
  or ContactPage), with the page's meta description as plain text, and the page's main entity: Product or
  ProductGroup, Blog, BlogPosting. The homepage adds the
  WebSite and the store (OnlineStore) with its return policy, shipping service and every social profile the theme
  settings link. Collection pages and the collection list render it from their sections instead, so it can list the
  products or collections that page shows.
- `snippets/ui-breadcrumbs.liquid`: every visible breadcrumb trail writes the same trail as a BreadcrumbList, so the
  breadcrumbs in search results always match the page. A page without visible breadcrumbs has none. Render the trail
  once per page.

## Products

A product with variants is a ProductGroup with a Product for each variant; one without is a single Product. Either
carries the `@id` the page node points to, the canonical URL plus `#product`. The language sits on the page node, not
on the product.

- **Description:** the product's own text as plain text, with its paragraphs kept apart. Variants share the group's.
- **Photos:** the product's first ten. Each variant shows its own photo, else the product's first.
- **Options:** an option's name sets its property: Size, Color or Colour, Material and Pattern, which the group lists
  in `variesBy`. Hand and every other option go in `additionalProperty` with the option's name. For an option whose
  name names none of those, the `structured_data.schema_option_properties` product metafield, one entry per option in
  order, can name one. Each property names one option; a second option for it goes in `additionalProperty`.
- **Availability:** a variant on pre-order (Shopify tracks its stock, none is left, and it keeps selling) is PreOrder;
  otherwise it's InStock while it can be bought and OutOfStock when it can't. The `structured_data.lifecycle_status`
  product metafield (preorder, backorder or discontinued) overrides that for every variant.
- **Offers:** the store, the OnlineStore node, is the seller. When the store has a return policy and a shipping
  service, each offer points to them by `@id`; the homepage describes them in full, and Google reads the references
  from any page. Offers carry no shipping rate of their own.
- **Rating:** once a product has reviews, its `aggregateRating` comes from the `reviews.rating` and
  `reviews.rating_count` metafields Judge.me keeps.

Judge.me, the reviews app, can write its own rating markup as a separate node. The theme writes the rating on the
product instead, so in Judge.me, under **Settings**, **Google, SEO and AI**, **SEO Rich Snippets**, turn the JSON-LD
snippets off, and microdata too.

## Articles

An article written from the shop's own account, or with no author, credits the store. Any other author is a person.

## Policies

The return policy and shipping service link to the page set in the `structured_data` shop metafields, else the theme's
own policy pages (`/pages/refund-policy`, `/pages/shipping-policy`), else Shopify's legal policies. A policy with no
page gets no markup.

Return windows and fees come from the same metafields. Without them the snippet uses fallback facts at its top, which
must match what the return policy says.

The shipping service's times are the theme's **Shipping** settings, which the product page's ships row reads too: the
same-day cutoff in the store's time zone, handling from the same day up to the partner warehouse's slowest dispatch,
and US delivery days. Shopify's shipping settings can't be read from the theme, so these must match the US rate's
delivery time in Settings > Shipping and delivery. The shipping policy states the longest it takes; deliveries often
arrive sooner. Rates are calculated at checkout, so the markup gives no shipping cost.

## Checking

Run a page through Google's Rich Results Test after changing the snippets. `tests/seo-liquid.test.js` checks the
markup's logic: valid JSON with any mix of policies, breadcrumbs that match the visible trail, the product's `@id`,
description, photos, rating, option properties, availability and offer references, article authors and the collection
list.
