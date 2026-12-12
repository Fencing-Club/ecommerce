# Trust line

`snippets/ui-trust-line.liquid` is one line of reassurance: an icon beside a short sentence, such as "Club and team
pricing". It's the one implementation of the rows under the collection title and in the cart summary, and the buy
box's trust notes are moving to it.

- With a detail, the text reads as a title, semibold, and the detail follows it, muted, wrapping under it when the
  line runs out of room.
- The free shipping line prints "Free US shipping over" and the minimum from Theme settings > Cart, through
  `cart-free-shipping`, so it shows only to shoppers the cart gives free shipping and to no one when the minimum is
  blank. See [cart](shopify-cart.md#free-shipping).
- A line takes its text color from where it sits. The small size, for the cart's small print, has a smaller icon and
  text.
- It renders a paragraph, or a list item when the caller lists several lines.

The **Trust line** block (`blocks/trust-line.liquid`) puts it in the theme editor: an icon from a short list, then
either the merchant's own text and optional detail or the free shipping line. The collection banner takes Trust line
blocks (see [collection hero](shopify-collection-hero.md)). The cart's two notes stay theme settings for now (see
[cart](shopify-cart.md)).

Storybook: `Components/Trust line` and `Blocks/Trust line`.
