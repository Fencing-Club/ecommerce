import { expect } from 'storybook/test';
import { snippet } from '../liquid.js';

// Our own location, in the city the theme's Shipping settings name. It offers no pickup.
const woodinville = { available: true, pick_up_enabled: false, location: { address: { city: 'Woodinville', province_code: 'WA' } } };
// Shopify lists the partner warehouse too.
const partnerWarehouse = { available: true, pick_up_enabled: false, location: { address: { city: 'Toronto', province_code: 'ON' } } };

// On pre-order: Shopify tracks it, none are left and it keeps selling. Midday keeps the date on the same day in any
// time zone.
const preorder = (shipsBy) => ({
  available: true,
  inventory_management: 'shopify',
  inventory_policy: 'continue',
  inventory_quantity: 0,
  metafields: { custom: { ships_by: shipsBy && { value: shipsBy } } },
});

/**
 * `snippets/product-stock-line.liquid`: the chosen variant's stock on the product page and in quick view. A dot, then
 * our Woodinville store when Shopify lists the variant as available there, otherwise the partner warehouse; how many
 * are left when few are; that it's on pre-order; or sold out. The product page's ships row is its own snippet, `product-ships-line`.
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

export const PreOrder = {
  args: { variant: preorder('2099-01-15T12:00:00') },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Available to pre-order')).toBeVisible();
  },
};

export const SoldOut = {
  args: { variant: { available: false, store_availabilities: [] }, size: '46' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Size 46 is sold out')).toBeVisible();
  },
};
