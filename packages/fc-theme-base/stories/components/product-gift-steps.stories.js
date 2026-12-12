import { expect, within } from 'storybook/test';
import { giftCardProduct } from '../fixtures.js';
import { loadStylesheet, snippet } from '../liquid.js';

/**
 * `snippets/product-gift-steps.liquid`: How it works, under a gift card's preview. The first step names the card's
 * amounts from its variants.
 */
export default {
  title: 'Components/Product gift steps',
  loaders: [loadStylesheet('section-gift-card.css')],
  render: snippet('product-gift-steps'),
  args: { product: giftCardProduct() },
};

export const ThreeSteps = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'How it works' })).toBeVisible();
    const steps = within(canvas.getByRole('list')).getAllByRole('listitem');
    await expect(steps.map((step) => within(step).getByRole('heading', { level: 3 }).textContent.trim())).toEqual([
      'Pick an amount',
      'Choose who gets it',
      'They spend it at checkout',
    ]);
    await expect(canvas.getByText('$25, $50, $100 or $200. Buy several at once with the quantity.')).toBeVisible();
  },
};
