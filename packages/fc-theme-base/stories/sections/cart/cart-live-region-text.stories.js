import { expect } from 'storybook/test';
import { storeCart } from '../../fixtures.js';
import { section } from '../../liquid.js';

/**
 * `sections/cart-live-region-text.liquid`: the cart's new total, which `assets/cart.js` reads into the cart's status
 * region after a quantity changes, so screen readers hear it. No template places it.
 */
export default {
  title: 'Sections/Cart/Live region text',
  render: () => section('cart-live-region-text', { globals: { cart: storeCart() } })({}),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('New estimated total: $588.85 USD')).toBeInTheDocument();
  },
};
