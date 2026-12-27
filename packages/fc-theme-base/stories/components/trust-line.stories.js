import { expect, within } from 'storybook/test';
import { snippet } from '../liquid.js';

/**
 * `snippets/ui-trust-line.liquid`: an icon beside a short reassurance. The Trust line block, the collection banner and
 * the cart summary render it; the cart uses the small size, one list item per line.
 */
export default {
  title: 'Components/Trust line',
  render: snippet('ui-trust-line'),
  args: { text: 'In stock and packed by our team', icon: 'package-check' },
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('In stock and packed by our team')).toBeVisible();
  },
};

/** The cart's two notes: small, muted, side by side in a list. */
export const SmallInAList = {
  render: () =>
    `<ul role="list" style="display: flex; gap: 4px 20px; margin: 0; padding: 0; list-style: none; color: var(--muted-foreground)">${snippet('ui-trust-line')({
      text: 'Free 30-day returns',
      icon: 'rotate-ccw',
      tag: 'li',
      size: 'sm',
    })}${snippet('ui-trust-line')({ text: 'Secure checkout', icon: 'shield-check', tag: 'li', size: 'sm' })}</ul>`,
  play: async ({ canvas }) => {
    const items = within(canvas.getByRole('list')).getAllByRole('listitem');
    await expect(items.map((item) => item.textContent.trim())).toEqual(['Free 30-day returns', 'Secure checkout']);
  },
};
