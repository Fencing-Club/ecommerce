import { expect, within } from 'storybook/test';
import { cartLines, collectionMenu, storeCart } from '../../fixtures.js';
import { loadStylesheet, settings, vacationShop } from '../../liquid.js';
import { templateSection } from '../../templates.js';
import { withoutScripts } from './cart-items.stories.js';

/**
 * The drawer open, as `assets/cart-drawer.js` opens it when a shopper picks the cart icon or adds a product. The cart
 * scripts need Shopify's standard events, which the store loads from its CDN, so stories leave them out and set the
 * open state themselves.
 */
const open = (html) =>
  withoutScripts(html).replace('<cart-drawer class="drawer fc-cart-panel"', '<cart-drawer class="drawer fc-cart-panel active"');

const drawer = (cart, { globals = {}, blocks } = {}) =>
  () => open(templateSection('overlay-group', 'cart-drawer', { globals: { cart, routes: collectionMenu.routes, ...globals }, blocks })());

/**
 * `sections/cart-drawer.liquid` as `sections/overlay-group.json` sets it up: the cart flyout, the first section of the
 * Overlays group the layout renders on every page but the cart. Its trust lines under checkout are Trust line blocks
 * in its static Trust lines block, and its static Popular collections block shows Theme settings > Popular collections
 * under the empty message. After a cart change the store renders this section again by its group section id.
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
    const trust = within(panel).getByText('Secure checkout').closest('[role="list"]');
    await expect(within(trust).getAllByRole('listitem').map((item) => item.textContent.trim())).toEqual(['Free 30-day returns', 'Secure checkout']);
    const express = within(panel).getByRole('group', { name: 'Express checkout' });
    await expect(within(express).getAllByRole('button').map((button) => button.textContent)).toEqual(['Shop Pay', 'Apple Pay', 'Google Pay']);
    await expect(express).not.toHaveAttribute('inert');
  },
};

export const Empty = {
  render: drawer(storeCart([])),
  play: async ({ canvas }) => {
    const panel = canvas.getByRole('dialog', { name: /Your cart/ });
    await expect(within(panel).getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
    await expect(within(panel).getByRole('heading', { name: 'Popular with new fencers' })).toBeVisible();
    await expect(within(panel).getByRole('link', { name: 'Weapons' })).toHaveAttribute('href', '/collections/weapons');
  },
};

/** With its Popular collections block hidden, the empty drawer shows only the message. */
export const EmptyWithoutPopularCollections = {
  render: drawer(storeCart([]), { blocks: { popular: { disabled: true } } }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
    await expect(canvas.queryByRole('heading', { name: 'Popular with new fencers' })).toBeNull();
  },
};

/** In the theme editor, a blank Popular collections list leaves the heading over a note saying where to choose them. */
export const NoPopularCollectionsInEditor = {
  render: drawer(storeCart([]), {
    globals: { request: { design_mode: true }, settings: { ...settings, cart_empty_link: '/collections/starter-kits', popular_collections: [] } },
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Popular with new fencers' })).toBeVisible();
    await expect(canvas.getByText('Choose collections under Popular collections in Theme settings.')).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Weapons' })).toBeNull();
  },
};

const away = vacationShop('away', 'keep');

// Two of each item, which puts the cart over the free shipping minimum.
const twoOfEach = cartLines.map((line) => ({ ...line, quantity: line.quantity * 2, original_line_price: line.original_line_price * 2, final_line_price: line.final_line_price * 2 }));

/**
 * While the store is away on a vacation set in Merchant Kit, the Shipping row says when orders ship. It shows when
 * shipping is free, so this is a US cart in dollars over the minimum.
 */
export const WhileAway = {
  render: drawer({ ...storeCart(twoOfEach), currency: { iso_code: 'USD', symbol: '$' } }, { globals: { shop: { ...away.shop, currency: 'USD' } } }),
  play: async ({ canvas }) => {
    const panel = canvas.getByRole('dialog', { name: /Your cart/ });
    await expect(within(panel).getByText(`Shipping, ships ${away.dates.ships}`)).toBeVisible();
  },
};
