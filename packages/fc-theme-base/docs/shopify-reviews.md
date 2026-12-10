# Reviews

The product page's Reviews part, drawn by the theme to the Pen's P/Reviews board. Judge.me, the reviews app, collects
and stores the reviews; the theme draws them.

## Judge.me in the theme

The theme ships with Judge.me turned on: `config/settings_data.json` turns on its app embed, which loads its script on
every page, and `templates/product.json` puts its review widget inside the Reviews block. The store's admin can't
change either for a development theme, because theme dev uploads these files on every sync.

Judge.me's widget stays on the page, hidden. It owns the Write a review form, which opens as a dialog outside the
widget, and its review markup for search engines. Its look and its settings for colors and layout don't show.

## What the theme draws

`blocks/_product-reviews.liquid` reads the data Judge.me keeps on the product, in its `judgeme.review_widget_data`
field: the review count and average, a row per star rating, the first page of reviews and the default sort. It renders
nothing until the product has a review. Its parts are snippets:

- `review-summary`: the eyebrow and heading, the average with `ui-rating` at its large size, a bar per star rating and
  Write a review.
- `review-toolbar`: filter chips, as small `ui-pill` toggles, and the sort, the shared `ui-sort-dropdown` with the reviews' own options. A chip only shows
  when some reviews match it. With photos shows when Judge.me reports review photos.
- `review-card`: one review. Initials, name, a dark `ui-badge` for Verified purchase and the date, then the stars,
  title, text, the options bought, photos and Helpful.

## The script

`assets/product-reviews.js` defines `<product-reviews>`:

- A chip or sort replaces the list with matching reviews from Judge.me's public review API, at
  `https://api.judge.me/reviews/reviews_for_widget`. Star chips send `filter_rating`, and With photos sends Judge.me's
  `with_pictures` sort. The API sends each review's text as HTML in `body_html`, where the product's data has plain text
  in `body`, so the script shows it as plain text.
- Show all loads every matching review. Its count comes from the star rows, so With photos says Show all reviews.
- Helpful sends one vote to Judge.me and remembers it in `judgeme_voted_reviews` in local storage, as Judge.me's
  widget does.
- Write a review clicks Judge.me's own button in the hidden widget.
- Each date shows as a relative one, such as 2 weeks ago. New cards are copies of an empty `review-card` the block
  renders in a template, so every card comes from the same markup.

Judge.me's default sort, set in its admin, decides the first page's order and the sort shown at first.
