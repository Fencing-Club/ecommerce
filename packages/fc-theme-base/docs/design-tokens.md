# Design tokens

The theme's design tokens are CSS variables defined once: at the top of `assets/base.css`, which every layout loads,
or by the two theme settings below.
Colors and radii use [shadcn/ui's theme names](https://ui.shadcn.com/docs/theming) with Fencing Club's values.
Spacing, type, shadows and motion use [Tailwind's theme variables](https://tailwindcss.com/docs/theme), which shadcn is
built on, with Tailwind's values. Storybook's Foundations stories show each scale.

## Theme settings

Two tokens are the merchant's, in Theme settings > Brand. `snippets/theme-tokens.liquid` writes them, and `base.css`
leaves them out, since it loads later and would win. Their defaults in `config/settings_schema.json` are Fencing
Club's values.

- **Primary color** writes `--primary`, the fill of main buttons, selected options, the announcement bar and the
  header's top bar. `--primary-foreground` stays white, because dark bands such as the footer and newsletter also use
  it as their light text. So the text on the primary color stays readable, the snippet darkens a color too light for
  white text until it reaches 4.5:1.
- **Corner radius** writes `--radius`, in steps of 2px. `base.css` derives the scale from it: `--radius-sm` and
  `--radius-md` are 4px and 2px smaller, `--radius-xl` and `--radius-3xl` 4px and 12px larger, and a derived radius
  below 0 draws square.

No other setting writes a token.

## Rules

- Prefer alignment with shadcn over custom values. A custom value or a token shadcn doesn't have needs a before and
  after, shown with the real components in Storybook side by side with the shadcn value, before it's added.
- Use the role, not the look: `--primary` for the main action, `--muted-foreground` for secondary text, `--border`
  for dividers and card edges, `--input` for field borders, `--ring` for the focus ring, `--destructive` for errors.
  Error text on a `--muted` panel is red-700, `#c10007`, because `--destructive` falls under 4.5:1 there.
- Color prices and savings by what they mean, the same on every page. Red means the price dropped, green means money
  the customer keeps:
  - Regular price: `--foreground`.
  - Sale price, wherever a reduced price shows (cards, product page, buy bar, kit, cart lines): red-700, `#c10007`.
    The percent-off badge is white on the same red.
  - Compare-at price: `--muted-foreground`, struck through.
  - Savings (You save, Save 10%), applied discounts (code chips, discount rows, free shipping) and rewards earned
    (reward progress, free gifts): green-700, `#008236`, on green-50, `#f0fdf4`, where they sit in a pill or panel.
- Use the radius scale: `--radius-sm` for small marks, `--radius-md` for controls and fields, `--radius-lg` for
  notices, `--radius-xl` for cards and media, and `--radius-3xl` for large feature panels. Pills and swatches stay
  fully rounded.
- Controls come in three heights, as the Pen's Design language board has them: 36px for compact ones (`--spacing-9`),
  44px by default and for touch targets (`--spacing-11`), and 52px for checkout and Add to cart. Icon buttons are
  square at 32px, 36px or 44px; filter chips are pills at 32px or 36px. The quantity stepper is the one exception: 40px
  (`--spacing-10`) in cart lines and 52px beside Add to cart.
- Space with the step tokens, `--spacing-0-5` to `--spacing-24`, named after Tailwind's steps (its `p-4` is
  `--spacing-4`, 16px). Half steps use a hyphen: `--spacing-1-5`.
- Size text with `--text-xs` to `--text-5xl` and their `--text-*--line-height` pairs, and weight it with
  `--font-weight-*`. One family, `--font-sans`, the device's own font: SF Pro on Apple devices, Segoe UI Variable on Windows 11,
  Roboto on Android. Nothing downloads. `--font-body-family` and `--font-heading-family` point at it. `--font-mono`, the
  device's monospace font, sets codes a shopper types, such as a gift card's.
- Give text a size by its role:
  - Page title: `--text-3xl` on phones, `--text-4xl` from 750px.
  - Section heading: `--text-2xl` on phones, `--text-3xl` from 750px.
  - Lead paragraph: `--text-lg` on phones, `--text-xl` from 750px.
  - Item heading, such as a feature, review or guide title: `--text-lg`.
  - Body text and labels: `--text-base`.
  - Secondary text, such as dates, notes and small prices: `--text-sm`.
  - Captions and badges: `--text-xs`.

  Controls follow shadcn: buttons, selects, checkboxes, chips and field labels are `--text-sm`, and field text is
  `--text-base` on phones, so iOS doesn't zoom in, then `--text-sm` from 750px. Sheet and drawer titles are
  `--text-xl` and dialog titles `--text-2xl`. Headings track at -0.02em. Body text is `--foreground`; only secondary
  text is `--muted-foreground`. The product page, the `ui-*` components, the header, search, cookie banner and cart follow these roles; other sections move to
  them as they're restyled.
- Printables use Inter Regular and SemiBold, embedded in the PDF, because a PDF can't use the device's font. Their
  colors are the same tokens, copied into the generator ([printables](../printables/README.md)).
- Raise with the shadow scale: `--shadow-lg` for menus and popovers, `--shadow-xl` for panels and banners,
  `--shadow-2xl` for dialogs.
- Animate with `--default-transition-duration` (150ms) or `--duration-enter` (200ms) and `--ease-out`.
- Lay pages out on the gutter tokens (`--gutter`, `--content-max`, `--page-gutter`), described in
  [page layout](shopify-page-layout.md).
- Colors shadcn has no role for come from the Tailwind palette, written as the hex value with the palette name in a
  comment.
- `FencingClubWebsite.pen` uses the same names on its Tokens board, so a token reads the same in the design and in
  code.

## Not tokens yet

The `ui-*` components in `assets/component-ui.css` use only the color, spacing and type tokens, never Dawn's
`--color-foreground` channels or raw colors. A scope that changes color, such as the hero's light text, sets the
shadcn tokens (`--foreground`, `--muted-foreground`) and the components follow. A custom property reads the values
set on its own element, so a scope that swaps roles, such as the newsletter band making `--primary` light, sets them
on nested elements, each reading only roles set further out. Where the Pen uses a size off the scale, such as 13px or
11px text, the component takes the nearest token. Section CSS, the inverted header and a few one-off colors still use
raw values; they move to tokens as their components are restyled.

Dawn's remaining classes (its buttons, fields, media, pop-ups, drawers, badges, collection card, grid and the password
page) read Dawn's own variables, such as `--buttons-radius`, `--inputs-border-width` and `--page-width`. No theme
setting writes them: `base.css` fixes them at the values Dawn's style settings last held, and they go when that CSS
does. New code uses the tokens above instead. Dawn's color schemes, in Theme settings > Colors, still write the
`--color-*` channels Dawn's CSS reads: the first scheme on every page, and the one the password page sections pick.
