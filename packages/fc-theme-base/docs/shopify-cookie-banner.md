# Cookie banner

The theme's own cookie banner is built but switched off until it ships.

## What's built

- `snippets/cookie-consent.liquid`: the banner, with Accept, Decline and Manage preferences, and the preferences
  dialog with a choice for each optional kind of cookie. Its text is English written into the snippet, and it links
  the store's privacy policy (see [Policy pages](shopify-policy-pages.md)).
- `assets/cookie-consent.js` defines `<cookie-consent>`. It applies the shopper's choice through Shopify's Customer
  Privacy API, so Shopify's pixels and checkout follow it, and opens the dialog from any footer link to
  `#cookie-preferences`.
- `assets/component-cookie-consent.css` styles both.
- The `Components/Cookie banner` stories show it with a stand-in for the Customer Privacy API.

## Switched off

`layout/theme.liquid` leaves the `{% render 'cookie-consent' %}` tag commented out and doesn't load the stylesheet or
the script, so no page downloads them. To switch the banner on:

1. Render the snippet where the comment is, after the footer group.
2. Load `component-cookie-consent.css` with the other stylesheets in the head, and `cookie-consent.js` with the other
   deferred scripts.
3. Turn off Shopify's own banner under Settings > Customer privacy, so only one shows.

Before it ships, its heading, text and policy link should become editable in the theme editor and use translation
keys, as a section in the Overlays group (`sections/overlay-group.json`) after the cart drawer, with a `sectionSelect`
entry in `assets/theme-editor.js` that shows it (see [theme editor](theme-editor.md)).
