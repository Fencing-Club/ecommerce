# Shopify Meta Tags

`layout/theme.liquid` writes the page's title, description, icons and canonical link. `snippets/meta-tags.liquid`
writes the Open Graph and X tags that link previews use. [Structured data](shopify-structured-data.md) has its own
page.

## Title and description

- A product's title is its name, then its brand and type, then the shop's name, leaving out any that's blank. An SEO
  title written in Shopify replaces it as written, unless it only repeats the product's name, as a product import
  fills it in.
- Any other page's title is its title, then the tags it's filtered by, the page number past the first, and the shop's
  name when the title doesn't already include it. `snippets/meta-title.liquid` builds both.
- The description is the one Shopify gives the page, as plain text. A product without an SEO description gets the
  start of its own description instead, cut at a whole word to fit a search result, with an ellipsis unless a sentence
  ends there. A collection or blog without one gets a sentence from `snippets/meta-description.liquid`: a collection
  names how many products it shows and up to three brands, and a blog names its latest article. A description written
  in Shopify, in the SEO fields or the page's own text, always wins.
- `snippets/plain-text.liquid` turns a description's HTML into text: a space where each paragraph, heading, list item
  or line ends, and entities decoded. The meta tags escape that text once; structured data uses it too.
- Link previews use the same description, or the shop's description on pages without one.

## Link previews

- `og:image` is the page's image at 1200px wide, or its own width when it's smaller, with its alt text, else the page's
  title, as `og:image:alt`. A variant link (`?variant=`) shows that variant's photo when it has one.
- On a product, `og:price:amount` is the chosen variant's price as a plain decimal, with no thousands separator.

## Robots

Shopify's automatic vendor and type pages (`/collections/vendors?q=…`, `/collections/types?q=…`) carry
`noindex, follow`: search engines follow their links but leave them out of results, since they have no description
and compete with real collections. Every other page is indexable.

## Icons and social

- The favicon is served at 96px for search results and 180px for phones' home screens.
- `twitter:site` reads the handle from the X profile link in the theme settings, on twitter.com or x.com.

`tests/seo-liquid.test.js` checks the titles, the descriptions and their plain text, the preview's price and photo, and
the X handle.
