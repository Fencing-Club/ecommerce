# Shopify Recently Viewed

`sections/recently-viewed.liquid` shows the products this shopper looked at last, newest first. The list lives in
their browser (`assets/recently-viewed.js`), so it needs no account.

Product pages add to the list: the main product section renders `<recently-viewed-product>` with the product's
handle, and `assets/recently-viewed.js` puts it at the front. The section reads each product's current title, photo and price from Shopify's
product JSON, so a changed price shows correctly, and drops products that no longer exist. It stays hidden until
there's something to show, leaves out the product being viewed, and Clear empties the list. In the theme editor,
while the list is hidden, a placeholder under the heading says what shows there, so the merchant can see the section
and select it ([Theme editor](theme-editor.md)). The section fetches nothing until the shopper scrolls near it.

Products to show is a section setting, four by default. The section can go on collection, product and search pages; the theme puts it
on collection pages and leaves it off product pages. **Muted background** puts it on a muted band with white items. Names wrap to three lines, two on phones, before they're cut off. On phones the prices
line up under names of either length.
