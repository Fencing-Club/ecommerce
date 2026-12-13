# Structured data

The structured data embed tells search engines about the store in schema.org JSON-LD: who it is, how to reach it, its
return policy, how its orders ship and when it's open. Google uses it for the store's knowledge panel and for return
and shipping details beside its products. It's an app embed in the page head, in the app's one theme app extension
(`extensions/storefront/blocks/structured-data.liquid`), so it adds nothing to the theme's code and leaves nothing
behind when it's turned off.

## What it writes

One `OnlineStore` node, with the `@id` `{shop.url}/#organization`, on every page. Being on every page lets a theme's
product offers point at its policies by `@id`.

- **Identity, from Shopify:** name, URL, logo and description from Brand, the cover image (or the logo) as `image`,
  its social links as `sameAs`, and the store email and phone. A phone that isn't international, or a 10-digit US or Canadian number, is left out.
- **`contactPoint`:** customer service with the store email and phone, and support hours when they're set, then the
  other contacts.
- **A place to visit:** when staff give visiting hours, the node is also a `Store`, with the store address, its
  coordinates and `openingHoursSpecification`. Coming closures and a vacation are added as closed days. Without
  visiting hours, the address stays private.
- **`hasMerchantReturnPolicy`** (`#return-policy`): the return window, countries, methods, fees, restocking fee, label,
  conditions and refund types in Google's terms, and Shopify's refund policy page as `merchantReturnLink`. A store that
  takes no returns says only that.
- **`hasShippingService`** (`#shipping`): the handling time, with the shipping days, the cutoff in the shop's current
  UTC offset and Shopify's fulfillment time, and one set of conditions for each rate in each zone, with its order
  total range and the zone's transit time. A zone whose rates are all worked out at checkout, by a carrier or from the
  order's weight, gives its countries and transit time.

During a closure or a vacation, the handling time counts the shipping days until orders ship again, or Monday to Friday
when staff haven't given shipping days.

Store facts staff haven't entered are left out. Before anyone opens the page, the node carries only what Liquid reads
from Shopify. See [store facts](store-facts.md) for where each value comes from.

## Beside the theme's own markup

The embed owns the store node and its policies. A theme should write its products, pages and articles and point them
at the embed's `@id`s, and not describe the store again. A theme that does, such as one with its own Organization
markup, gives search engines two descriptions to choose from. Product markup with its own return policy or shipping
details is worse: Google uses it ahead of the store's.

So the page checks the live storefront through [the sync Worker](sync-worker.md) (`shared/storefrontCheck.ts`). It
reads the JSON-LD on the home page and one product page, outside the embed's own script
(`id="merchant-kit-structured-data"`), and warns when:

- the embed's script is missing, so the embed is off;
- another node describes the store, rather than only pointing at it by `@id`;
- a product's offer carries its own return policy or shipping details.

A store behind a password is checked with the password staff entered on the Issues page. Without one, or with a
wrong one, the page says it can't check the store.

## Testing it

- `tests/structuredDataEmbed.test.ts` renders the embed with LiquidJS against sample facts and checks the JSON-LD.
- On a store, turn the embed on in the theme editor (App embeds), then paste a page's source into Google's
  [Rich Results Test](https://search.google.com/test/rich-results). A store behind a password can't be tested by URL.
