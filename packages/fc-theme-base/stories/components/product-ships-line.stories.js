import { expect } from 'storybook/test';
import { loadStylesheet, renderLiquid, snippet, vacationShop } from '../liquid.js';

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


const row = snippet('product-ships-line');
const list = (html) => `<div class="product-page__trust" role="list"><div class="shopify-block" role="listitem">${html}</div></div>`;

/**
 * `snippets/product-ships-line.liquid`: the product page's ships row, in the list under the buy buttons, where its
 * block's wrapper is a list item. These show the row as Liquid renders it, before the product page's script counts
 * down to the cutoff and adds arrival dates; the main product stories cover those.
 */
export default {
  title: 'Components/Product ships line',
  loaders: [loadStylesheet('section-main-product.css')],
  render: (args) => list(row(args)),
};

export const Woodinville = {
  args: { variant: { available: true, store_availabilities: [woodinville] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('listitem')).toHaveTextContent('Ships within one business day');
  },
};

export const PartnerWarehouse = {
  args: { variant: { available: true, store_availabilities: [partnerWarehouse] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('listitem')).toHaveTextContent('Ships in 1 to 2 business days');
  },
};

export const PreOrder = {
  args: { variant: preorder('2099-01-15T12:00:00') },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('listitem')).toHaveTextContent("Ships by Jan 15 We'll email you when it's on its way");
  },
};

/** With no ship date, or one that has passed, the row doesn't promise a day. */
export const PreOrderWithoutDate = {
  args: { variant: preorder('2020-01-15T12:00:00') },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('listitem')).toHaveTextContent("Ships when it's back in stock");
  },
};

export const SoldOut = {
  args: { variant: { available: false, store_availabilities: [woodinville] } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('listitem')).toBeNull();
  },
};

const away = vacationShop('away', 'keep');

/** While the store is away on a vacation set in Merchant Kit, in-stock items ship on the vacation's ship date. */
export const WhileAway = {
  args: { variant: { available: true, store_availabilities: [woodinville] } },
  render: (args) => list(renderLiquid('product-ships-line', args, { shop: away.shop })),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('listitem')).toHaveTextContent(`Ships ${away.dates.ships} We're closed`);
  },
};

const paused = vacationShop('away', 'pause');

/** With orders paused, the row says when checkout opens again. */
export const WhileAwayOrdersPaused = {
  args: { variant: { available: true, store_availabilities: [partnerWarehouse] } },
  render: (args) => list(renderLiquid('product-ships-line', args, { shop: paused.shop })),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('listitem')).toHaveTextContent(`Checkout opens ${paused.dates.opens} We're closed`);
  },
};
