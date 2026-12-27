# Bundle and save on product pages

Add **Bundle and save** to a product template in the theme editor. Choose a section that supports app blocks.
Use one block per product. If your theme already has the Fencing Club bundle module, use that module on its own.
Preview each template with an eligible product. The discount runs at checkout even without a storefront block.

## Choose how the block works

- Set a heading or keep the translated default. Show or hide pack labels and prices. Custom labels appear as entered.
  The block omits exact prices when variants have different prices, offers overlap, or other pricing rules
  can change the total. Fixed amounts
  appear only in the shop currency. A conflicting order discount can hide the block.
- Turn off quantity linking to show a price list. With linking on, the block needs a single matching cart form
  in its section with an editable number input named `quantity`. It checks the selected variant ID and any product ID
  on the form, including after a variant change. An ID missing from the block’s variant data leaves the list unlinked.
  It follows the input’s minimum, maximum and step. If the form is ambiguous or there aren't two usable choices,
  shoppers use the theme's quantity controls. The same price list works without JavaScript.
- The theme controls the starting quantity by default. Enable preselection in the block to apply an offer’s
  preselected pack once to a linked, unchanged quantity of one. The block leaves the theme's quantity field,
  variant picker, cart and checkout buttons in place. The
  [Fencing Club module](../../../packages/fc-theme-base/docs/shopify-buy-box-modules.md) also supports preselection,
  mixing variants, variant-specific prices and optionally hiding its own linked quantity control.

Product page and admin messages use English defaults when no translation is supplied. Custom labels stay as typed.
Admin dates use the shop time zone, falling back to UTC if Shopify can't return it. Product previews preserve the
published product URL, including the locale prefix and query parameters. The block omits exact totals for currencies
with zero or three decimal places.

## Style a pack

Both renderers use `.mk-bundle`. Override these properties in your theme CSS.

```css
.mk-bundle {
  --mk-bundle-label-background: #183829;
  --mk-bundle-label-color: white;
  --mk-bundle-label-padding: 0.4em 1em;
  --mk-bundle-label-radius: 0.5em;
  --mk-bundle-label-gap: 0.75em;
  --mk-bundle-label-offset: 1rem;
  --mk-bundle-label-align: center;
}

.mk-bundle .mk-bundle__pack[data-pack-quantity="4"] .mk-bundle__save {
  font-weight: 700;
}
```

Use `.mk-bundle__heading` and `.mk-bundle__packs` for the section. Each `.mk-bundle__pack` has a
`.mk-bundle__choice`, `.mk-bundle__radio`, `.mk-bundle__text`, `.mk-bundle__line` and `.mk-bundle__name`.
Optional parts are `.mk-bundle__save`, `.mk-bundle__each`, `.mk-bundle__total` and `.mk-bundle__label`.
Labeled packs also have `.mk-bundle__pack--labeled`. Use `:has(:checked)` on a pack to style the current choice.
Keep the keyboard outline visible and allow long labels to wrap.

For the app block alone, target `.mk-bundle--app` and set `--mk-bundle-gap`, `--mk-bundle-radius`,
`--mk-bundle-border`, `--mk-bundle-accent` or `--mk-bundle-selected`. The linked block has `data-linked` and its chosen pack has
`data-selected`. Its quantity instructions use
`.mk-bundle__hint`.
