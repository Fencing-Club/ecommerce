import { expect } from 'storybook/test';
import { block } from '../liquid.js';

// The store's rewards: point protectors, a set of 3, at $175, a journal at $275 and free US shipping at $375.
const gift = (name, minimum, items = null) => ({ name: { value: name }, minimum_total: { value: minimum }, available: { value: true }, item_count: { value: items } });
const shop = { currency: 'USD', metaobjects: { cart_gift: { values: [gift('Point Protectors', 175, 3), gift('Journal', 275)] } } };

// A $40 glove and a $50 gift card, each with one variant.
const glove = { 'gift_card?': false, selected_or_first_available_variant: { id: 101, price: 4000 } };
const giftCard = { 'gift_card?': true, selected_or_first_available_variant: { id: 202, price: 5000 } };
const giftCardLine = { variant_id: 202, final_line_price: 10000, product: { 'gift_card?': true } };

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
