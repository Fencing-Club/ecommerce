import { expect } from 'storybook/test';
import { snippet } from '../liquid.js';

/**
 * `snippets/product-brand.liquid`: the brand above the product's name, as a link to everything from that brand. The
 * product page and quick view share it.
 */
export default {
  title: 'Components/Product brand',
  render: snippet('product-brand'),
  args: { vendor: 'FWF' },
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Shop all FWF' })).toHaveAttribute('href', '/collections/vendors?q=FWF');
  },
};
