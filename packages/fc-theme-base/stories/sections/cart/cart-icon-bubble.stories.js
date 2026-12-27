import { expect } from 'storybook/test';
import { storeCart } from '../../fixtures.js';
import { section } from '../../liquid.js';

/** The header's cart link, which this section fills. */
const inCartLink = (html) => `<a href="/cart" class="header__icon header__icon--cart link focus-inset" id="cart-icon-bubble">${html}</a>`;

/**
 * `sections/cart-icon-bubble.liquid`: the bag icon and item count inside the header's cart link. The store re-renders
 * it after the cart changes, so the count stays current. No template places it.
 */
export default {
  title: 'Sections/Cart/Cart icon',
  parameters: { layout: 'centered' },
};

export const WithItems = {
  render: () => inCartLink(section('cart-icon-bubble', { globals: { cart: storeCart() } })({})),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: /Cart/ })).toHaveTextContent('4 items');
    await expect(canvas.getByText('4', { selector: '[aria-hidden="true"]' })).toBeVisible();
  },
};

export const Empty = {
  render: () => inCartLink(section('cart-icon-bubble', { globals: { cart: storeCart([]) } })({})),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Cart' })).toBeVisible();
    await expect(canvas.queryByText(/items?$/)).toBeNull();
  },
};
