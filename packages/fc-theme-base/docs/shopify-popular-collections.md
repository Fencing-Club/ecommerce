# Popular collections

Theme settings > Popular collections is one list of real collections that suggests where to shop next wherever a
shopper has nothing in front of them. Every place reads the same list, in its order, so the merchant sets it once:

- The empty cart, in the drawer and on the cart page (`snippets/cart-popular.liquid`): photo tiles of the first
  three.
- The search page when nothing matches ([search page](shopify-search.md)): pills for the first six.
- Search suggestions before the shopper types, and when a query finds nothing
  (`snippets/predictive-search-categories.liquid`): rows for the first five, each with its product count. In the
  header, the Search block sets the heading and how many show before the shopper types, or turns them off
  ([header menu](shopify-header-menu.md#search-and-localization)).

It's a collection list, not a menu, so each entry is a collection with its image and product count, and a blank list
hides the suggestions everywhere. The theme ships the cart's three first, then the main menu's other collections.

On the cart drawer, the cart page and the search page they come through the private Popular collections block
(`blocks/_popular-collections.liquid`), a static block holding the heading over them. Hiding it hides them in that
place, and in the theme editor a blank list shows the heading over a note saying where to choose them.

Storybook: `Sections/Cart/Cart drawer` and `Sections/Cart/Cart page` (Empty), `Sections/Search/Results` (No results)
and `Components/Predictive search`.
