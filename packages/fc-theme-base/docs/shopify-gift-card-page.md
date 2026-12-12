# Gift card page

A gift card has its own product template, `templates/product.gift-card.json`, built to the Pen's Gift card page. Give
the gift card product the **product.gift-card** template in Shopify admin. It reuses the product page's sections (see
[product page](shopify-product-page.md)), and each part below changes only for gift cards (`product.gift_card?`).

## Top of the page

- **Preview** (`snippets/product-gift-preview.liquid`): the gallery block shows it in place of photos. The card shows
  the chosen amount over a sheet that says what arrives. Unticked, the sheet says the card is emailed to the shopper
  right after checkout. With Send as a gift ticked, it shows what the recipient gets as the shopper types: their first
  name in the label, then their full name, the message, and the email address and send date it goes to. The card is
  `snippets/gift-card-face.liquid`, shared with the [gift card's own page](shopify-gift-card-template.md). It's
  decoration, so screen readers skip it. `<gift-card-preview>` in `assets/product-gift-recipient.js` follows the
  recipient form's `gift-recipient:change` event, and takes the amount from the section that reloads with each
  variant.
- **How it works** (`snippets/product-gift-steps.liquid`): three steps under the preview. On phones it moves under
  the buy box.
- `assets/section-gift-card.css` styles both, and loads only on gift cards.

## Buy box

- Title and the `custom.subtitle` line, the price, the amounts and the buy buttons with the
  [recipient form](shopify-gift-card-recipient.md). There are no rewards, buy bar or back-in-stock form.
- The amount picker reads Amount, whatever the store calls the option (Shopify names it Denominations), and leaves out
  the chosen amount, which the price and preview already show.
- The price has no "Shipping calculated at checkout" line, since nothing ships. The line shows only for variants that
  need shipping.
- Under the buttons, two [trust lines](shopify-trust-line.md), one line each like the product page's: **Gift card
  delivery** (Delivered by email, right after checkout or on the send date once Send as a gift is ticked) and Never
  expires.

## Below the buy box

- **Questions** from the product's `custom.questions` ([Questions](shopify-questions.md)). With no other parts on the
  page, they show on phones too, with no row to open and no On this page links.
- **Gift ideas for fencers**: Journal highlights with its Articles setting on The product's articles, so it shows the
  first three Journal articles in the product's `custom.articles`. With none linked, the section is left out.

## Stories

`Pages/Gift card page`, `Components/Product gift preview`, `Components/Product gift steps`, the gift card stories in
`Blocks/Trust line`, and the product article stories in `Sections/Home/Journal highlights`.
