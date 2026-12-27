import { expect } from 'storybook/test';
import { snippet } from '../liquid.js';

/**
 * `snippets/product-buy-row.liquid`: the quantity beside Add to cart, which the product page and quick view share.
 * While the chosen variant is sold out, both are disabled and the button reads Sold out. On pre-order the button reads
 * Pre-order and the line carries when it ships.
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

export const PreOrder = {
  args: {
    variant: {
      available: true,
      inventory_management: 'shopify',
      inventory_policy: 'continue',
      inventory_quantity: 0,
      // Midday keeps the date on the same day in any time zone.
      metafields: { custom: { ships_by: { value: '2099-01-15T12:00:00' } } },
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('button', { name: 'Pre-order' })).toHaveAttribute('type', 'submit');
    const property = canvasElement.querySelector('input[name="properties[Pre-order]"]');
    await expect(property).toHaveValue('Ships by Jan 15');
    await expect(property).toHaveAttribute('form', 'StoryForm');
  },
};

export const SoldOut = {
  args: { variant: { available: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('spinbutton', { name: 'Quantity for Foil glove' })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Sold out' })).toHaveAttribute('aria-disabled', 'true');
  },
};
