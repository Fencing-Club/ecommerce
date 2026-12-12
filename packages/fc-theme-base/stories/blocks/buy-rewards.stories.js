import { expect } from 'storybook/test';
import { block } from '../liquid.js';

// Merchant Kit's Rewards copy, as the storefront-rewards app metafield holds it: free shipping at $375 in the US and
// these gift tiers. `count` is how many items a gift holds: point protectors come as a set of 3.
const gift = (name, count = 1) => ({ id: name, type: 'custom', name, image: null, description: '', count, value: null });
const tier = (minimum, ...gifts) => ({ id: `t${minimum}`, minimum, attribute: `Free gift at $${minimum}`, gifts });
const rewardsShop = (tiers) => ({
  currency: 'USD',
  metafields: {
    'app--459324915713': {
      'storefront-rewards': {
        value: {
          freeShipping: { startsAt: null, endsAt: null, customers: null, minimums: [{ minimum: 375, countries: ['US'] }] },
          gifts: { startsAt: null, endsAt: null, customers: null, oncePerCustomer: false, tiers },
        },
      },
    },
  },
});
const shop = rewardsShop([tier(175, gift('Point Protectors', 3)), tier(275, gift('Journal'))]);

// A $40 glove and a $50 gift card, each with one variant.
const glove = { 'gift_card?': false, selected_or_first_available_variant: { id: 101, price: 4000 } };
const giftCard = { 'gift_card?': true, selected_or_first_available_variant: { id: 202, price: 5000 } };
const giftCardLine = { variant_id: 202, original_line_price: 10000, final_line_price: 10000, properties: {}, product: { 'gift_card?': true } };

const cart = (items = []) => ({
  total_price: items.reduce((total, item) => total + item.final_line_price, 0),
  item_count: items.length,
  items,
  currency: { iso_code: 'USD', symbol: '$' },
});

/**
 * `blocks/_buy-rewards.liquid`: the product page buy box's rewards progress, counting the cart as it would be with the
 * product added. Gift cards in the cart count toward free shipping but not the gifts, which ship with the order, and a
 * gift card's own page shows no rewards. `product` is the page's product and `items` the cart's lines.
 */
export default {
  title: 'Blocks/Buy rewards',
  render: ({ product, items }) =>
    block('_buy-rewards', { globals: { shop, product, cart: cart(items), localization: { country: { iso_code: 'US' } } } })({}),
  args: { product: glove, items: [] },
};

/** The $40 glove counts as if it were in the cart already. */
export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $135 to unlock free Point Protectors')).toBeVisible();
  },
};

/** A $100 gift card in the cart doesn't count toward the gifts, so the glove is still $135 short of the first one. */
export const GiftCardInCart = {
  args: { items: [giftCardLine] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Add $135 to unlock free Point Protectors')).toBeVisible();
  },
};

/** A gift card's own page shows no rewards. */
export const GiftCard = {
  args: { product: giftCard },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent.trim()).toBe('');
  },
};
