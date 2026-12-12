# Reviews

The product page's Reviews part, drawn by the theme to the Pen's Product Page. Judge.me, the reviews app, collects and
stores the reviews; the theme draws them.

## Judge.me in the theme

The theme ships with Judge.me turned on: `config/settings_data.json` turns on its app embed, which loads its script on
every page, and `templates/product.json` puts its review widget inside the Reviews block. The store's admin can't
change either for a development theme, because theme dev uploads these files on every sync.

Judge.me's widget stays on the page, hidden. It owns the Write a review form, which opens as a dialog outside the
widget, and its review markup for search engines. Its look and its settings for colors and layout don't show.

## What the theme draws

`blocks/_product-reviews.liquid` reads the data Judge.me keeps on the product, in its `judgeme.review_widget_data`
field: the review count and average, a row per star rating, every review with photos, the first page of reviews and the
default sort. Everything sits in one column at the text's width, like Overview's text. Its parts are snippets:

- The part's heading, Reviews, sits above the rest, as on Specifications, Care and Questions. The section's links and
  the row on phones add the count, such as Reviews (126).
- `review-summary`: the average with `ui-rating` at its large size, Write a review under it, and a bar per star
  rating beside them. Phones leave out the bars, and Write a review spans the sheet.
- Stars, here and wherever `ui-rating` draws them, fill one by one, and the last one fills by its share across the
  star's own width: 4.3 fills the fifth star's shape 30% of the way.
- `review-toolbar`: filter chips, as small `ui-pill` toggles, and the sort, the shared `ui-sort-dropdown` with the
  reviews' own options. A chip only shows when some reviews match it. With photos shows how many reviews have photos.
- `review-card`: one review, in one column. The reviewer's name and Verified purchase sit on the top line with the
  date at the right; on phones Verified purchase sits under the name. Then the stars, the title, the text cut off at
  four lines, the options bought, three photos and a tile for the rest, Helpful, and the store's reply. The options
  come from the variant's title, such as M / Right, paired with the product's option names; when they don't line up,
  the title shows as Bought.

Review photos open in the shared photo viewer (`snippets/photo-viewer.liquid`), the one the product's own photos use.
Under each photo are the review's stars, name and Verified purchase, then its title, or its text when it has no title,
cut to two lines. A card's photo opens that review's photos.

Under three reviews there's nothing to filter or sort, so the star bars, chips and sort drop out. With no
reviews yet the part asks for the first one, with Write a review. Without Judge.me's block there's no way to write
one, so a product with no reviews has no Reviews part.

## The script

`assets/product-reviews.js` defines `<product-reviews>`:

- A chip or sort replaces the list with matching reviews from Judge.me's public review API, at
  `https://api.judge.me/reviews/reviews_for_widget`. Star chips send `filter_rating`, and With photos sends Judge.me's
  `with_pictures` sort. The API sends each review's text as HTML in `body_html`, where the product's data has plain text
  in `body`, so the script shows it as plain text.
- Show all loads every matching review. Its count comes from the star rows or the count of reviews with photos.
- Helpful sends one vote to Judge.me and remembers it in `judgeme_voted_reviews` in local storage, as Judge.me's
  widget does.
- Write a review clicks Judge.me's own button in the hidden widget.
- Each date shows as a relative one, such as 2 weeks ago. Read more shows when the text runs past four lines and
  opens it in place. New cards are copies of an empty `review-card` the block renders in a template, so every card
  comes from the same markup.
- A review photo fills the photo viewer with the photos and a caption for each, copied from a template the block
  renders, and opens it.

Judge.me's default sort, set in its admin, decides the first page's order and the sort shown at first.
