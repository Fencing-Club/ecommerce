import { expect, within } from 'storybook/test';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/header.liquid` as `sections/header-group.json` sets it up: the utility row's links are `_utility-link`
 * blocks beside the language and currency selectors, over the logo, the main menu and the search, account and cart
 * icons. Shown on a collection page with two items in the cart.
 */
export default {
  title: 'Sections/Header/Header',
  parameters: { layout: 'fullscreen' },
  // The layout loads the localization and search styles. The header loads its drawer and mega menu styles with a
  // print-media swap on load, which never fires for markup a story inserts.
  loaders: ['component-localization-form.css', 'component-predictive-search.css', 'component-menu-drawer.css', 'component-mega-menu.css'].map(
    loadStylesheet,
  ),
  render: templateSection('header-group', 'header', { globals: { request: { page_type: 'collection' }, cart: { item_count: 2 } } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const utility = canvas.getByRole('navigation', { name: 'Store information' });
    await expect(within(utility).getAllByRole('link').map((link) => link.textContent.trim())).toEqual([
      'Home',
      'About us',
      'Contact',
      'Order tracking',
      'Returns',
    ]);
    await expect(within(utility).getByRole('link', { name: 'Returns' })).toHaveAttribute('href', '/pages/refund-policy');
    await expect(canvas.getAllByRole('button', { name: /United States \(USD \$\)/ }).length).toBeGreaterThan(0);
    await expect(canvas.getByRole('link', { name: /Cart/ })).toHaveAttribute('href', '/cart');
  },
};

/** With both selectors switched off, neither the utility row nor the menu offers a language or currency. */
export const WithoutSelectors = {
  args: { enable_language_selector: false, enable_country_selector: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: /United States/ })).toBeNull();
    await expect(canvas.queryByRole('button', { name: /English/ })).toBeNull();
  },
};
