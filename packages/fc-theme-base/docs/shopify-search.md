# Search page

`sections/main-search.liquid` is the search template's one section (`templates/search.json`), and only that template
can add it. It shows one of three states:

- **Before a search**: the page header over the search form.
- **Results**: the result count, the matching products with the filter drawer and sort, then pages and Journal
  articles. Shopify drops pages and articles once a product filter is on, so a notice says so, with a link that
  clears the filters.
- **No results**: a heading that names the query, a hint, the popular collections, a help prompt with a link to the
  contact page, and a Support band block that starts hidden.

## Editing

- **Page header**: a static Group block holding a level 1 Heading, Search results, as the homepage sections' headers
  are built. Merchants can restyle it or add an eyebrow, text or a button. An Extra large heading in it keeps the page
  title's size (`assets/section-main-search.css`).
- **Popular collections**: the static Popular collections block, the one the cart's empty state uses, rendered with
  `pills: true`: its heading as a small label over the first six collections in Theme settings > Popular collections,
  as pills. Hiding the block hides them. (`style` is a reserved `content_for` argument, so the block takes `pills`.)
- **Support band**: see [support band](shopify-support-band.md).
- **Section settings**: filters and sort, Show result count, Results per page (products, pages and articles count
  together, up to 50), Show add button and the add button's label, and the copy of each state: the product and
  content labels, the filter notice and its link, the article link label, the hint, the help prompt and the contact
  link label. The no results heading names the query, so it stays a translation.

The add button adds a product that has one variant from the card. A product with options links to its page instead;
search cards have no quick view.

Storybook: `Sections/Search/Results` (every state, and the settings that switch parts off) and `Pages/Search page`.
