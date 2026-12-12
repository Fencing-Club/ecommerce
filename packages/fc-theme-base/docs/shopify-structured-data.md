# Shopify Structured Data

The theme writes JSON-LD for search engines from Shopify data: its pages, products, articles and breadcrumbs. The store
itself comes from Merchant Kit's [structured data app embed](../../../apps/merchant-kit/docs/structured-data.md), which
describes it on every page. The theme points at the store by `@id` and never describes it, so search engines get one
description of the store. **Enable custom structured data** in the theme settings turns the theme's own markup on or
off; turn it off only when another app writes products, articles and breadcrumbs instead.

## Where it comes from

- `snippets/structured-data.liquid`, at the end of the layout's body: the page node (WebPage, ItemPage,
  CollectionPage, AboutPage or ContactPage), with the page's meta description as plain text, and the page's main
  entity: Product or ProductGroup, Blog, BlogPosting. The homepage adds the WebSite, which the store publishes.
  Collection pages and the collection list render it from their sections instead, so it can list the products or
  collections that page shows. The snippet takes its template's indentation out, which is a large share of a product
  with many variants.
- `snippets/ui-breadcrumbs.liquid`: every visible breadcrumb trail writes the same trail as a BreadcrumbList, so the
  breadcrumbs in search results always match the page. A page without visible breadcrumbs has none. Render the trail
  once per page.

## The store

Merchant Kit's embed writes the store as one OnlineStore with the `@id` `{shop.url}/#organization`, its return policy at
`#return-policy` and its shipping service at `#shipping`, from Shopify and the app's
[store facts](../../../apps/merchant-kit/docs/store-facts.md). Turn it on in the theme editor under **App embeds**. The
theme's markup points at it:

- The store is the seller of every offer, the WebSite's publisher, and the author of an article the shop account wrote.
- Each offer points at the return policy with `hasMerchantReturnPolicy`, and at the shipping service with
  `shippingDetails` holding only `hasShippingService`. That's how Google gives each product the store's policies.
- The theme reads the store facts (`shop.metafields['app--459324915713'].store_facts`) and points at a policy only
  when the embed writes it: the return policy once staff have entered it, the shipping service once the store has a
  shipping zone. Facts of a version the theme doesn't know count as none.

With the embed off, the store's `@id` points at nothing; Merchant Kit's Structured data page warns when it's off.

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
- **Offers:** the store sells each one, under its return policy and shipping service (see [The store](#the-store)).
  Offers carry no shipping rate of their own.
- **Rating:** once a product has reviews, its `aggregateRating` comes from the `reviews.rating` and
  `reviews.rating_count` metafields Judge.me keeps.

Judge.me, the reviews app, can write its own rating markup as a separate node. The theme writes the rating on the
product instead, so in Judge.me, under **Settings**, **Google, SEO and AI**, **SEO Rich Snippets**, turn the JSON-LD
snippets off, and microdata too.

## Articles

An article written from the shop's own account, or with no author, credits the store. Any other author is a person.

## Checking

Run a product page through Google's [Rich Results Test](https://search.google.com/test/rich-results) after changing the
snippets, with Merchant Kit's embed on. A store behind a password can't be tested by URL, so paste the page's source in
code mode. `tests/seo-liquid.test.js` checks the markup's logic: valid JSON, no store on any page, the offers'
references with and without store facts, breadcrumbs that match the visible trail, and the product, article and
collection list nodes.
