# The discount function

`extensions/bundle-discount` runs at checkout for each Bundle and save discount, on the
`cart.lines.discounts.generate.run` target. It reads the offer from the discount's `$app` `function-configuration`
metafield, and takes nothing off unless the offer is valid and the discount is a product discount.

## How it counts

1. It keeps the cart lines whose product the offer covers. See [what an offer covers](offers.md#what-an-offer-covers).
2. It groups those lines by the offer's count setting, by variant, by product or all together, and adds up each
   group's quantities. See [how items count](offers.md#how-items-count-toward-a-pack).
3. Each group gets the biggest pack its count reaches, and that pack's discount comes off each of the group's lines:
   its percentage, or its amount off each item. A group below the smallest pack gets nothing.

An amount is in the store's currency. The function converts it to the cart's currency with the input's
`presentmentCurrencyRate`, then rounds once to the currency’s minor unit. For example, a converted amount
uses whole yen, cents in USD and three decimal places in KWD.

Checkout labels each discount with its pack, such as "Buy 3, save 10%" or "Buy 5, save 2.00 USD each".

## Collections

A function can't list a product's collections; it can only ask whether the product is in some. The offer's metafield
is also the function's input variables (`input_variables` in the extension's config), so its `includeCollectionIds`
and `excludeCollectionIds` lists feed the query's two `inAnyCollection` checks. Those config keys must match the
query's variable names.

Each field in the input query spends part of Shopify's query cost limit, and `inAnyCollection` and metafields cost the
most. Add a field only when the rules need it.
