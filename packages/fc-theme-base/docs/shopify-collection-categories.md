# Shopify Collection Categories

`snippets/collection-category-tree.liquid` draws a page's place in the store's categories from the main menu, which
nests up to three levels. Every style reads the same place, so breadcrumbs, tiles, the tree and Shop all always agree.

## Finding the place

- A menu item stands for the collection its link goes to. `snippets/collection-link-handle.liquid` takes the handle
  from the link, so a locale prefix, a query or a full address still matches. A link to anything else is no category.
- A column heading that links to the same collection as the item above it, like Masks under Masks or Weapons under
  Weapons, is that item drawn as a heading. It adds no level, and its items count as the item's own.
- A collection sits at its place in the menu. A product sits under the deepest menu collection holding it. When two
  places are as deep, the first in the menu wins.
- A collection that isn't in the menu shows no categories, and its breadcrumbs read Home and its title.

## Styles

- **Tiles**, in the [hero](shopify-collection-hero.md): the categories one level under this collection.
- **Tree**, at the top of the [filters](shopify-collection-filters.md): a link up to all equipment, then this
  collection's whole top-level branch. The branch holding this collection starts open; others open with their arrow.
- **Parent**, in an empty collection: one Shop all link to the level above, or to all products from the top level.
- **Breadcrumbs**, in the hero and above a product: Home, then each level above the page, named as the menu names
  them. A product's trail ends with its menu collection, then the product. When the trail won't fit on one line, as
  on phones, the levels between Home and the page fold into …, which opens a menu of them.

Each category shows its product count. Categories with no products are left out, unless one is the current page.

## Menu rules

The content pack's build checks the main menu (`content/collections.mjs`):

- A heading that links to its parent's collection has its parent's title. A heading meant as its own category needs a
  collection of its own.
- Each collection has one place in the menu. Uniforms for kids and gear for kids are separate collections for this
  reason.

The build also lists products that sit in two menu collections at the same depth, so the catalog can settle which one
their breadcrumbs follow. Menu titles can be shorter than collection titles, like Foil under Masks for Foil Masks.
