# Tooltip

`assets/ui-tooltip.js` is the theme's tooltip, after shadcn's: a dark label in `--foreground` with `--background`
text, 12px, rounded, with a small arrow pointing at its trigger. The theme loads it on every page.

- **Trigger**: any element with `data-tooltip="Text"`. The product page's color swatches (`ui-swatch`) and the
  collection filter's swatches (`swatch-input`) use it for their color names, and the rewards bar's markers
  (`ui-reward-progress`) for their rewards. A swatch's radio sits outside its label, so keyboard focus on the radio
  shows the label's tooltip.
- **When**: on mouse hover, and on keyboard focus. Touch shows none. A press closes it until the pointer leaves, and
  Escape, scrolling or resizing closes it too. Escape closes the tooltip before a dialog around it.
- **Where**: 4px above the trigger, or below when there's no room above, kept 8px inside the window. It's one popover
  in the top layer, inside the dialog when the trigger is in one, so quick view and the filter drawer never clip it.
- **Screen readers**: the tooltip repeats a name the trigger already has, such as a swatch's hidden label, so it's
  hidden from them. Give every trigger its own accessible name, or, like the rewards bar, hide the triggers and give
  screen readers the same names another way.

Don't use the `title` attribute for this: the browser's own tooltip doesn't match the theme.

Storybook: `Components/Tooltip`. The Pen's design system has it as `UI/Tooltip`, shown in the swatch's hover state.
