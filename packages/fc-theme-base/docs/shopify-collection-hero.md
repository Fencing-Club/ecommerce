# Shopify Collection Hero

`sections/main-collection-banner.liquid` opens a collection page: breadcrumbs, the heading, the collection's
description, a How to choose link to the [buying guide](shopify-buying-guide.md), short trust lines, and tiles for the
categories under this one.

- The heading is the collection's Page heading metafield (`custom.page_heading`), such as Fencing clothing for the
  collection named Clothing. Without one it's the collection's title. The title stays the short name in breadcrumbs,
  tiles and menus, and the search result title is Shopify's own SEO title, so each can be worded for its place.

- The description shows in full on desktop. Phones clamp it to three lines with Read more
  (`assets/collection-page.js`), which only appears when the text is cut off.
- The breadcrumbs are a static Breadcrumbs block, which follows the main menu, so a collection three levels down reads
  Home, then each level above it, named as the menu names them. A collection that isn't in the menu shows Home and its
  title. See [collection categories](shopify-collection-categories.md).
- Trust lines sit beside the title: a Trust signals block, with up to four signals set to Collection pages in Merchant
  Kit ([trust signals](shopify-trust-signals.md)), and any [Trust line](shopify-trust-line.md) blocks, up to four
  blocks in all. Phones leave them out, along with the guide link.
- The tiles are the children of this collection in the main menu, each with its photo and product count. They wrap onto
  more rows on tablets and small laptops, and become a sideways row of pills on phones. With a mouse, which can't
  swipe, the pills wrap in a narrow window too, and so do the level chips. See
  [collection categories](shopify-collection-categories.md).

Link to the buying guide and Show categories turn those parts off for collections without a guide or a menu branch.
