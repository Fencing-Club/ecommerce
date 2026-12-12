import { expect, within } from 'storybook/test';
import { cartLines, collectionMenu, storeCart } from '../../fixtures.js';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * The cart scripts need Shopify's standard events, which the store loads from its CDN, so stories leave them out and
 * show the page as the server renders it.
 */
export const withoutScripts = (html) => html.replace(/<script\b[^>]*><\/script>/g, '');

const cartPage = (cart) => (args) => withoutScripts(templateSection('cart', 'main-cart-items', { globals: { cart, routes: collectionMenu.routes } })(args));

/**
 * `sections/main-cart-items.liquid` as `templates/cart.json` sets it up: the cart page, with the reward progress, the
 * lines and the order summary beside them, its trust lines a static Trust lines block. An empty cart shows Theme
 * settings > Popular collections through its static Popular collections block. On the store `assets/cart.js` keeps the
 * page current as quantities change.
 */
export default {
  title: 'Sections/Cart/Cart page',
  // The cart page story shares this; it isn't a story.
  excludeStories: ['withoutScripts'],
  parameters: { layout: 'fullscreen' },
  loaders: [loadStylesheet('cart-experience.css'), loadStylesheet('component-cart-items.css')],
};

export const Items = {
  render: cartPage(storeCart()),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: /Your cart/ })).toHaveTextContent('4 items');
    await expect(canvas.getByRole('link', { name: 'Continue shopping' })).toHaveAttribute('href', '/collections/all');
    await expect(canvas.getByRole('link', { name: 'Novus Mens Jacket 350N' })).toBeVisible();
    await expect(canvas.getByRole('spinbutton', { name: 'Quantity for 3-Weapon Washable Pro-Grip Glove' })).toHaveValue(2);
    const summary = canvas.getByRole('region', { name: 'Order summary' });
    await expect(within(summary).getByText('$199.80')).toBeVisible();
    await expect(within(summary).getByRole('button', { name: /Check out/ })).toBeVisible();
    const trust = within(summary).getByText('Secure checkout').closest('[role="list"]');
    await expect([...within(trust).getAllByRole('listitem')].map((item) => item.textContent.trim())).toEqual(['Free 30-day returns', 'Secure checkout']);
    // Shopify's express checkout buttons sit under Check out and take focus like it.
    const express = within(summary).getByRole('group', { name: 'Express checkout' });
    await expect(within(express).getAllByRole('button').map((button) => button.textContent)).toEqual(['Shop Pay', 'Apple Pay', 'Google Pay']);
    const shopPay = within(express).getByRole('button', { name: 'Shop Pay' });
    shopPay.focus();
    await expect(shopPay).toHaveFocus();
    await expect(canvas.queryByRole('heading', { name: 'Your cart is empty' })).toBeNull();
  },
};

/** An unavailable item blocks checkout: Check out is disabled and the express checkout buttons can't be reached. */
export const UnavailableItem = {
  render: cartPage(storeCart([cartLines[0], { ...cartLines[1], variant: { ...cartLines[1].variant, available: false } }])),
  play: async ({ canvas }) => {
    const summary = canvas.getByRole('region', { name: 'Order summary' });
    await expect(within(summary).getByRole('button', { name: /Check out/ })).toBeDisabled();
    await expect(within(summary).getByText('Remove 1 unavailable item to check out')).toBeVisible();
    const express = within(summary).getByRole('group', { name: 'Express checkout' });
    await expect(express).toHaveAttribute('inert');
    for (const button of within(express).getAllByRole('button')) {
      button.focus();
      await expect(button).not.toHaveFocus();
    }
  },
};

/** An empty cart points to Theme settings > Popular collections. */
export const Empty = {
  render: cartPage(storeCart([])),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'Popular with new fencers' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Starter Kits' })).toHaveAttribute('href', '/collections/starter-kits');
    await expect(canvas.queryByRole('region', { name: 'Order summary' })).toBeNull();
  },
};

/** One line is enough for the page; the summary totals it. */
export const OneLine = {
  render: cartPage(storeCart(cartLines.slice(0, 1))),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: /Your cart/ })).toHaveTextContent('1 item');
    await expect(within(canvas.getByRole('region', { name: 'Order summary' })).getByText('$69.95')).toBeVisible();
  },
};
