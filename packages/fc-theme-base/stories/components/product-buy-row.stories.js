import { expect } from 'storybook/test';
import { snippet } from '../liquid.js';

/**
 * `snippets/product-buy-row.liquid`: the quantity beside Add to cart, which the product page and quick view share.
 * While the chosen variant is sold out, both are disabled and the button reads Sold out.
 */
export default {
  title: 'Components/Product buy row',
  render: snippet('product-buy-row'),
  args: { product: { title: 'Foil glove' }, variant: { available: true }, form_id: 'StoryForm', quantity_id: 'StoryQuantity' },
  decorators: [(story) => `<div style="max-width: 44rem">${story()}</div>`],
};

export const InStock = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('spinbutton', { name: 'Quantity for Foil glove' })).toBeEnabled();
    await expect(canvas.getByRole('button', { name: 'Add to cart' })).toHaveAttribute('type', 'submit');
  },
};

export const SoldOut = {
  args: { variant: { available: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('spinbutton', { name: 'Quantity for Foil glove' })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Sold out' })).toHaveAttribute('aria-disabled', 'true');
  },
};
