import { expect } from 'storybook/test';
import { snippet } from '../liquid.js';

const woodinville = { available: true, pick_up_enabled: true, location: { address: { city: 'Woodinville', province_code: 'WA' } } };
// Shopify lists the partner warehouse too, but it offers no pickup.
const partnerWarehouse = { available: true, pick_up_enabled: false, location: { address: { city: 'Toronto', province_code: 'ON' } } };

/**
 * `snippets/product-stock-line.liquid`: the chosen variant's stock on the product page and in quick view. A dot, then
 * our Woodinville store when Shopify lists the variant as available there, otherwise the partner warehouse; how many
 * are left when few are; or sold out. The product page's ships row is its own snippet, `product-ships-line`.
 */
export default {
  title: 'Components/Product stock line',
  render: snippet('product-stock-line'),
};

export const InOurStore = {
  args: { variant: { available: true, store_availabilities: [woodinville] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('In stock in Woodinville, WA')).toBeVisible();
  },
};

export const PartnerWarehouse = {
  args: { variant: { available: true, store_availabilities: [partnerWarehouse] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('In stock at our partner warehouse')).toBeVisible();
  },
};

export const LowStock = {
  args: {
    variant: { available: true, store_availabilities: [woodinville], inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 2 },
    size: '46',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Only 2 left in size 46')).toBeVisible();
  },
};

export const SoldOut = {
  args: { variant: { available: false, store_availabilities: [] }, size: '46' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Size 46 is sold out')).toBeVisible();
  },
};
