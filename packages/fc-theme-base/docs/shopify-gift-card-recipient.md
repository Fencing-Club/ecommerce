# Gift card recipient

A gift card's product page lets the shopper email the card to someone else, as the Pen's Product page draws it in its
Gift card states row. Shopify sends the card; the theme collects who gets it and when.

## The form

- `snippets/product-gift-recipient.liquid`: a Send as a gift checkbox above the buy row. The Buy buttons block renders
  it inside the product form for gift card products (`product.gift_card?`), on whichever template the product uses.
  Ticking it opens a muted panel with Recipient email, Recipient name, Message and Send on.
- Recipient email is the only required field. Message stops at Shopify's 200 characters, with its count under it, and
  Recipient name at 255. Send on is a date field with a calendar icon that runs from tomorrow to 90 days out in the
  shopper's own time zone. Left blank, Shopify sends the card right after checkout, as the hint under it says.
- The fields are Shopify's recipient line item properties: `Recipient email`, `Recipient name`, `Message` and
  `Send on` (yyyy-mm-dd), with `__shopify_send_gift_card_to_recipient` set to `true` and `__shopify_offset`, the
  shopper's time zone offset in minutes (`new Date().getTimezoneOffset()`). Shopify's
  [gift card recipient guide](https://shopify.dev/docs/storefronts/themes/product-merchandising/gift-cards) defines
  them.
- Unticked, the fields are disabled, so the add sends none of them and Shopify emails the card to the shopper. Shopify's
  express checkout button can't send a recipient, so it hides while the box is ticked.
- `<gift-recipient>` (`assets/product-gift-recipient.js`) opens the panel, counts the message, sets the dates and keeps
  the tick and what was typed when another amount reloads the buy box (`data-keep-state`). Each change sends a
  `gift-recipient:change` event, which the [gift card page](shopify-gift-card-page.md)'s preview follows.

## Errors

- Add to cart checks the product form's required fields first (`assets/product-form.js`). With no email, the field
  says Enter the recipient's email; with a malformed one, Enter a valid email address. The field takes focus and nothing
  is added. The error goes once the email is valid.
- Shopify turns some adds down field by field, such as an email it can't send to or a date more than 90 days out.
  `<gift-recipient>` hears them through the cart error event and shows each on its field, with focus on the first. The
  product form's own error line shows only Shopify's plain errors.

## In the cart

`snippets/cart-line-item.liquid`, in the drawer and on the cart page, names the recipient (To, their name and email)
and the send date (Sends and the day) under the amount. The message and the underscore properties stay out of the cart.
Each recipient gets their own line, since their properties differ. Gift card lines count toward free shipping but
earn no free gifts ([Rewards](shopify-cart.md#rewards)).

## Store setup

Any gift card product shows the form. Variants made through the Admin API come with tracked inventory and no stock, so
they show sold out: turn tracking off for a gift card's variants.

## Stories

`stories/components/product-gift-recipient.stories.js` covers the closed checkbox, sending as a gift, unticking, a
missing or malformed email and Shopify's field errors. `cart-line-item.stories.js` covers the gift card line, with and
without a name and date.
