# Gift card's own page

Shopify's gift card email links to the card's own page, `templates/gift_card.liquid`. Shopify requires a Liquid
template here, so it renders one section, `sections/main-gift-card.liquid`, and the theme layout adds the header and
footer. It's built to the Pen's Recipient page boards on the Gift card page.

To see it, open theme dev's **Preview your gift cards** link, or the link in a gift card email from the store.

## Layout

- **Hero**: a dark band (`.surface-inverted`).
  - It holds the card (`snippets/gift-card-face.liquid`, shared with the product page's preview) and the buyer's
    message on a note over it.
  - Under the heading are the code with Copy, a line on where to enter it, Start shopping, Add to Apple Wallet and
    Print.
  - With **Header over this section** on, the header floats over the hero from 990px. Below that, the card comes
    first.
- **Good to know**: four short tips. The last one is the store's email from Settings > Store details. It is left out
  when that email is blank.
- **Where to start**: the first three of Theme settings > Popular collections as photo tiles
  (`snippets/cart-popular.liquid`), with Shop all gear. It is hidden when the list is blank.

## What changes the page

- **Recipient**: when the card was sent as a gift, the heading adds the recipient's first name, and the note reads
  "To" their full name over the buyer's message. Without a message there's no note.
- **Partly spent**: the card shows the balance, with "Left of" and the starting amount above it.
- **Used up, turned off or expired**: the card fades.
  - The code, Apple Wallet, Print and Good to know are hidden. Start shopping and Where to start stay.
  - A turned-off card asks the shopper to email the store with the card's last four characters. An expired card also
    gives the date it expired on.
- **Expiry date**: a card with an expiry date says "Use it by" that date, in place of Never expires.
- Screen readers skip the card and hear the balance as text instead.

## Copy and Print

- `<gift-card-code>` in `assets/gift-card-page.js` copies the code without its spaces.
  - The button reads Copied for two seconds, and a status line announces "Code copied."
  - If the browser blocks the clipboard, the code is selected so the shopper can copy it.
- Print opens the browser's print dialog.
  - The print styles hide the page and show a one-page sheet instead: the crest, the heading, the card, the note, the
    code in a dashed box, and three steps that name the shop's web address.
- Apple Wallet shows Shopify's own badge, and only when the card has a pass.

Shopify's QR code is for its point of sale, which the store doesn't use, so the page leaves it out.

## Stories

`Sections/Gift card/Recipient page` has a story for each state, and `Pages/Gift card recipient page` shows it between
the header and footer.
