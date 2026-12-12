import { expect, within } from 'storybook/test';
import { snippet } from '../liquid.js';
import { squarePhotos } from '../store.js';

// Custom gifts from Merchant Kit's Rewards copy, with the store's own photos. `value` is in the store's currency, and
// `available` is false once a gift's tracked stock runs out.
const custom = (name, handle, value, description = '') => ({
  id: handle,
  type: 'custom',
  name,
  image: squarePhotos(handle)[0].src,
  description,
  count: 1,
  value,
  available: true,
});
const socks = custom('Standard Socks', 'standard-socks', 11.95, 'Knee-high socks for training.');
const bag = custom('Single Weapon Bag', 'single-weapon-bag', 8.95);
const rewardsShop = (gifts) => ({
  currency: 'USD',
  metafields: {
    'app--459324915713': {
      'storefront-rewards': {
        value: {
          freeShipping: null,
          gifts: { startsAt: null, endsAt: null, customers: null, oncePerCustomer: false, counting: null, tiers: [{ id: 't175', minimum: 175, attribute: 'Free gift at $175', gifts }] },
        },
      },
    },
  },
});
// A $200 cart, past the $175 tier.
const cart = { items: [{ key: 'gear', quantity: 1, original_line_price: 20000, final_line_price: 20000, properties: {}, product: {} }], total_price: 20000, attributes: {}, currency: { iso_code: 'USD', symbol: '$' } };

/**
 * `snippets/cart-gifts.liquid`: the gift choice above the cart's lines, for a reached tier with more than one gift and
 * none chosen yet. A gift that has run out shows as Unavailable and can't be picked. `gifts` are the tier's gifts.
 */
export default {
  title: 'Components/Gift choice',
  render: (args) =>
    `<div class="fc-cart-page" style="max-width: 52rem; margin: 0; padding: 0">${snippet('cart-gifts', {
      stylesheets: ['cart-experience.css'],
      globals: ({ gifts }) => ({ shop: rewardsShop(gifts), cart }),
    })(args)}</div>`,
  args: { context: 'drawer', gifts: [socks, bag] },
};

export const Default = {
  play: async ({ canvas }) => {
    const choice = canvas.getByRole('region', { name: 'Your free gift is ready' });
    const gifts = within(choice).getByRole('group', { name: 'Your free gift is ready' });
    await expect(within(gifts).getByRole('radio', { name: /^Standard Socks/ })).toBeEnabled();
    await expect(within(gifts).getByRole('radio', { name: /^Single Weapon Bag/ })).toBeEnabled();
    await expect(within(gifts).getByText('$11.95')).toBeVisible();
  },
};

/** The bag's tracked stock ran out in Merchant Kit: it shows as Unavailable, like a sold-out product gift, and can't be picked. */
export const CustomGiftOutOfStock = {
  args: { gifts: [socks, { ...bag, available: false }] },
  play: async ({ canvas }) => {
    const bagChoice = canvas.getByRole('radio', { name: /^Single Weapon Bag/ });
    await expect(bagChoice).toBeDisabled();
    await expect(bagChoice).toHaveAccessibleName(/Unavailable/);
    await expect(canvas.getByRole('radio', { name: /^Standard Socks/ })).toBeEnabled();
  },
};
