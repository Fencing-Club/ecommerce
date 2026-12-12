# Shopify Collection List

`sections/main-list-collections.liquid` is the page at `/collections` that lists every collection on the store
(`templates/list-collections.json`).

- The page's heading is a static header group, as on the homepage sections, set to the theme's page title look.
- Each collection is a category card through `ui-category-tile` in its card layout, as in the homepage's Shop by
  category: the collection's photo over its name, which is a level 2 heading under the page's level 1. A collection
  without its own photo shows its first product's.
- **Sort collections** orders them by name, date or product count. **Columns** sets the columns on wide screens and
  **Mobile columns** below 990px. **Image ratio** crops the photos square or portrait, or keeps each photo's own shape.
- The page lists 30 collections at a time, or 28 when that fills whole rows, with `ui-pagination` under the grid.
- With structured data on, the page lists the collections it shows, as a collection page lists its products.

The page has no breadcrumbs.
