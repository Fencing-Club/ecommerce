# Trust line

`snippets/ui-trust-line.liquid` is one line of reassurance: an icon beside a short sentence, such as "Club and team
pricing". It's the one implementation of the rows under the collection title, in the cart summary and under the
product page's buy buttons.

- With a detail, the text reads as a title, semibold, and the detail follows it, muted, wrapping under it when the
  line runs out of room.
- The free shipping line prints "Free US shipping over" and the minimum from Theme settings > Cart, through
  `cart-free-shipping`, so it shows only to shoppers the cart gives free shipping and to no one when the minimum is
  blank. See [cart](shopify-cart.md#free-shipping).
- The gift card delivery line reads Delivered by email, with Right after checkout under it, or On your send date, or
  right after checkout while the buy box's Send as a gift is ticked. It shows only on gift cards. See
  [Gift card page](shopify-gift-card-page.md).
- A line takes its text color from where it sits. The small size, for the cart's small print, has a smaller icon and
  text.
- It renders a paragraph, or a list item when the caller lists several lines.

The **Trust line** block (`blocks/trust-line.liquid`) puts it in the theme editor: an icon from a short list, then
the merchant's own text and optional detail, the free shipping line or the gift card delivery line. The collection banner takes Trust line
blocks (see [collection hero](shopify-collection-hero.md)), and so does the list under the product page's buy buttons,
where they line up with the stock line and the ships row (see [product page](shopify-product-page.md#blocks)). A Trust
line block can also go anywhere in the buy box. The cart drawer and the cart page take Trust line blocks in their Trust
lines block under checkout, at the small size (see [cart](shopify-cart.md#editing)). By default those places show the
store's [trust signals](shopify-trust-signals.md) from Merchant Kit instead, drawn the same way.

Storybook: `Components/Trust line` and `Blocks/Trust line`.
