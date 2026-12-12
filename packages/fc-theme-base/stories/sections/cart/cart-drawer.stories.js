import { expect, within } from 'storybook/test';
import { collectionMenu, storeCart } from '../../fixtures.js';
import { loadStylesheet, section, settings } from '../../liquid.js';
import { collections } from '../../store.js';
import { withoutScripts } from './cart-items.stories.js';

/**
 * The drawer open, as `assets/cart-drawer.js` opens it when a shopper picks the cart icon or adds a product. The cart
 * scripts need Shopify's standard events, which the store loads from its CDN, so stories leave them out and set the
 * open state themselves.
 */
const open = (html) =>
  withoutScripts(html).replace('<cart-drawer class="drawer fc-cart-panel"', '<cart-drawer class="drawer fc-cart-panel active"');

// The theme settings' popular collections, as the store's own.
const cartSettings = {
  ...settings,
  cart_empty_link: '/collections/starter-kits',
  cart_popular_collection_1: collections['starter-kits'],
  cart_popular_collection_2: collections.clothing,
  cart_popular_collection_3: collections.weapons,
};
const drawer = (cart) => () => open(section('cart-drawer', { globals: { cart, settings: cartSettings, routes: collectionMenu.routes } })({}));

/**
 * `sections/cart-drawer.liquid`: the cart flyout `snippets/cart-drawer.liquid` draws. The layout renders it on every
 * page but the cart, and the store re-renders this section after a product is added. No template places it.
 */
export default {
  title: 'Sections/Cart/Cart drawer',
  parameters: { layout: 'fullscreen' },
  // The drawer loads its styles with a print-media swap, which never fires for markup a story inserts.
  loaders: [loadStylesheet('cart-experience.css'), loadStylesheet('component-cart-items.css')],
};

export const Items = {
  render: drawer(storeCart()),
  play: async ({ canvas }) => {
    const panel = canvas.getByRole('dialog', { name: /Your cart/ });
    await expect(panel).toBeVisible();
    await expect(within(panel).getByRole('link', { name: 'Your cart' })).toHaveAttribute('href', '/cart');
    await expect(within(panel).getByRole('link', { name: 'Kids Plastic Training Kit (Epee)' })).toBeVisible();
    await expect(within(panel).getByRole('button', { name: /Check out/ })).toBeVisible();
    await expect(within(panel).getByRole('button', { name: 'Close cart' })).toBeVisible();
  },
};

export const Empty = {
  render: drawer(storeCart([])),
  play: async ({ canvas }) => {
    const panel = canvas.getByRole('dialog', { name: /Your cart/ });
    await expect(within(panel).getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
    await expect(within(panel).getByRole('link', { name: 'Weapons' })).toHaveAttribute('href', '/collections/weapons');
  },
};
