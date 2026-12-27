import { expect, within } from 'storybook/test';
import { collectionMenu, collectionPage } from '../../fixtures.js';
import { loadModule, section, shop } from '../../liquid.js';
import { templateSection } from '../../templates.js';

// The template's Trust signals block, which shows the signals set to Collection pages in Merchant Kit.
const blocks = [{ id: 'signals', type: '_trust-signals', settings: { place: 'collection' } }];
const staticBlocks = [{ id: 'breadcrumbs', type: 'breadcrumbs', settings: {} }];
// A US shopper paying in dollars, who gets free shipping.
const usStore = { shop: { ...shop, currency: 'USD' }, cart: { currency: { iso_code: 'USD', symbol: '$' } } };
const menu = { linklists: collectionMenu.linklists, collections: collectionMenu.collections, routes: collectionMenu.routes, request: { page_type: 'collection' } };

/**
 * `sections/main-collection-banner.liquid` as `templates/collection.json` sets it up, on the Clothing collection: the
 * collection's breadcrumbs (a static Breadcrumbs block), title and description, a link down to the buying guide, the
 * trust lines and the categories under it. The breadcrumbs and categories come from the store's main menu. The trust
 * lines are the template's Trust signals block, with the signals set to Collection pages in Merchant Kit
 * (`stories/merchant-kit.json`); the free shipping one reads its minimum from Merchant Kit's Rewards and shows only to
 * US shoppers. Phones cut the description to three lines with Read more and show the categories as a row of pills.
 */
export default {
  title: 'Sections/Collection/Hero',
  parameters: { layout: 'fullscreen' },
  loaders: [loadModule('collection-page.js')],
  render: templateSection('collection', 'main-collection-banner', {
    variables: { collection: collectionPage() },
    globals: { routes: collectionMenu.routes, ...usStore },
  }),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent('Clothing');
    await expect(canvas.getByRole('link', { name: 'Free US shipping over $375' })).toHaveAttribute('href', '/policies/shipping-policy');
    await expect(canvas.getByRole('heading', { level: 1, name: 'Clothing' })).toBeVisible();
    await expect(canvas.getByText(/from 350N club kit to 800N FIE/)).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'How to choose clothing' })).toHaveAttribute('href', '#BuyingGuide');
    await expect(canvas.getByText('In stock and packed by our team')).toBeVisible();
    await expect(canvas.getByText('Club and team pricing')).toBeVisible();
    // The store's main menu lists Clothing's categories.
    await expect(canvas.getByRole('navigation', { name: 'Clothing categories' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: /Gloves/ })).toHaveAttribute('href', '/collections/gloves');
  },
};

export const NoCategories = {
  render: section('main-collection-banner', {
    blocks,
    staticBlocks,
    variables: { collection: collectionPage({ title: 'Fencing clothing' }) },
    globals: { ...menu, ...usStore },
  }),
  args: { show_categories: false, show_guide: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('navigation', { name: 'Clothing categories' })).toBeNull();
    await expect(canvas.queryByRole('link', { name: /How to choose/ })).toBeNull();
  },
};

/** A collection with a Page heading shows it as the H1, while the breadcrumbs and tiles keep its short name. */
export const PageHeading = {
  render: templateSection('collection', 'main-collection-banner', {
    variables: { collection: collectionPage({ heading: 'Fencing clothing' }) },
    globals: { routes: collectionMenu.routes, ...usStore },
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Fencing clothing' })).toBeVisible();
    await expect(canvas.getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent('Clothing');
    await expect(canvas.getByRole('navigation', { name: 'Clothing categories' })).toBeVisible();
  },
};

/** A collection three levels down the menu gets every level above it, named as the menu names them. */
export const DeepInTheMenu = {
  render: section('main-collection-banner', {
    blocks,
    staticBlocks,
    variables: { collection: collectionPage({ handle: 'mens-uniforms', title: 'Mens Uniforms' }) },
    globals: { ...menu, ...usStore },
  }),
  play: async ({ canvas }) => {
    const breadcrumbs = within(canvas.getByRole('navigation', { name: 'Breadcrumb' }));
    await expect(breadcrumbs.getByRole('link', { name: 'Clothing' })).toHaveAttribute('href', '/collections/clothing');
    await expect(breadcrumbs.getByRole('link', { name: 'Uniforms' })).toHaveAttribute('href', '/collections/uniforms');
    await expect(breadcrumbs.getByText('Men')).toHaveAttribute('aria-current', 'page');
  },
};

export const OutsideTheUs = {
  render: section('main-collection-banner', {
    blocks,
    staticBlocks,
    variables: { collection: collectionPage({ title: 'Fencing clothing' }) },
    globals: { ...menu, ...usStore, localization: { country: { iso_code: 'CA', name: 'Canada', currency: { iso_code: 'CAD', symbol: '$' } } } },
  }),
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/Free US shipping/)).toBeNull();
    await expect(canvas.getByText('Club and team pricing')).toBeVisible();
  },
};
