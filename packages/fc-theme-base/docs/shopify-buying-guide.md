# Shopify Buying Guide

`sections/collection-buying-guide.liquid` closes a collection page with how to choose. Its id is always `BuyingGuide`:
the hero's How to choose link and the toolbar's level help both point at `#BuyingGuide`, so there's no anchor to keep
in step, and a page holds one buying guide. Removing the section from a collection template should come with turning
off the hero's Link to the buying guide.

- **Levels** are Protection level blocks (`blocks/_guide-level.liquid`), one row per level: its badge, what it means,
  where it's worn, and a Shop link. Merchants add, remove and reorder them in the theme editor. The link defaults to
  this collection filtered to that level, built from the badge label, so 800N FIE adds both the rating and the FIE
  filter. Shopify wraps each block in its own element, which a `<table>` can't hold, so the levels table is built
  from table roles and its rows lay out as a table's, with the wrappers left out of the layout.
- **Questions** are the [Question entries](shopify-questions.md) the collection links, shown as plain FAQ items with
  FAQPage structured data for search engines.
- **Popular** links come from a menu picked in the section, for curated filtered pages.
- **Brands** are the logos of the brand entries matching this collection's vendors. A vendor without a brand entry or
  logo is left out. Each logo links to the [brand's page](shopify-brand-pages.md).

Popular links and brands leave their column out when there's nothing to show. On phones the level rows become
cards.
