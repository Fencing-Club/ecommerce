# Shopify Collection Grid

`sections/main-collection-product-grid.liquid` lists a collection's products under its toolbar, with the
[filters](shopify-collection-filters.md) in a sidebar on desktop and a drawer on tablets and phones. Each product is
the shared [product card](shopify-product-card.md).

## Toolbar

`snippets/collection-toolbar.liquid` holds Hide filters, the protection level chips, the product count, sorting, and
the choice of three or four products per row. Hide filters and products per row are desktop only; this browser
remembers both (`assets/collection-page.js`). A remembered row count never applies on tablets or phones, which keep
their own counts. On phones the toolbar becomes Filters and Sort side by side with the chips underneath, and the
count sits below the band. The band sticks under the header on every screen size, so phones keep Filters, Sort and
the chips in reach while scrolling.

## Default sort

Every category collection sorts by Best selling unless a shopper picks another order. A curated list, such as
Featured Products, keeps its manual order, and a new arrivals list would sort newest first. Each collection's default
is its sort order in Shopify, which the [content pack](../content/README.md) sets (`sortOrder` in
`content/collection-changes.json`). The sort control names the default as Shopify does, so it reads Sort: Best
selling.

## Load more

Below the grid, Showing X of Y and a progress bar sit over Load more, which appends the next page.
`assets/collection-load-more.js` fetches it through the section rendering API, adds its products, and swaps in that
page's link, or removes the button after the last page. The link is an ordinary page link, so it still works before
the script runs, and the script follows it if a request fails. The address bar keeps the first page, so a reload
starts from the top of the collection.

## No results

`snippets/collection-no-results.liquid` replaces the grid when it's empty. With filters on, it offers removing one
of up to three filters in use, each a large filter chip (`snippets/ui-filter-chip.liquid`) with how many products
that brings back, then Clear all filters and Ask us to find it, which goes to the section's contact page. Phones
list the chips as full-width rows. The collection's best sellers follow. The script loads the counts
and best sellers through the section rendering API, and leaves them out if a request fails.

A collection with nothing in it at all says new gear is on its way and links one level up the category menu.
