import { expect } from 'storybook/test';
import { collectionMenu, collectionPage } from '../fixtures.js';
import { loadModule, snippet } from '../liquid.js';
import { productCollections } from '../store.js';

const render = snippet('collection-category-tree', {
  stylesheets: ['section-main-collection.css'],
  globals: { linklists: collectionMenu.linklists, collections: collectionMenu.collections, routes: collectionMenu.routes },
});

/** A product page's product, in the collections the store's product of that handle is in. */
const storeProduct = (handle, title) => ({ title, collections: productCollections(handle) });

/**
 * `snippets/collection-category-tree.liquid`: where a collection or product sits in the store's main menu. As tiles it
 * lists the categories under the collection; as a tree, the whole branch opened down to it; as breadcrumbs, the levels
 * above it. A column heading that links to the collection above it, like Masks under Masks, adds no level. Empty
 * categories drop out, and counts and photos come from the collection each menu item links to.
 */
export default {
  title: 'Components/Collection category tree',
  loaders: [loadModule('collection-page.js')],
  render: (args) => `<div style="max-width: ${args.style === 'tree' ? '24rem' : 'none'}">${render(args)}</div>`,
  args: { collection: collectionPage(), style: 'tree', id_prefix: 'story' },
};

export const Tree = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'All equipment' })).toHaveAttribute('href', '/collections/all');
    await expect(canvas.getByRole('link', { name: /^Clothing\s+37 products$/ })).toHaveAttribute('aria-current', 'page');
    await expect(canvas.getByRole('link', { name: /^Uniforms\s+7 products$/ })).toBeVisible();
    // Lames is empty, so it drops out.
    await expect(canvas.queryByRole('link', { name: /Lames/ })).toBeNull();
  },
};

export const OpenBranch = {
  play: async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole('button', { name: 'Uniforms' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.queryByRole('link', { name: /^Men\s+3 products$/ })).toBeNull();
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByRole('link', { name: /^Men\s+3 products$/ })).toBeVisible();
  },
};

export const OnSubcategory = {
  args: { collection: collectionPage({ handle: 'uniforms', title: 'Uniforms' }) },
  play: async ({ canvas }) => {
    // The branch opens down to the collection on the page.
    await expect(canvas.getByRole('link', { name: /^Uniforms\s+7 products$/ })).toHaveAttribute('aria-current', 'page');
    await expect(canvas.getByRole('button', { name: 'Uniforms' })).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByRole('link', { name: /^Women\s+3 products$/ })).toBeVisible();
  },
};

export const UnderRepeatedHeading = {
  args: { collection: collectionPage({ handle: 'foil-masks', title: 'Foil Masks' }) },
  play: async ({ canvas }) => {
    // The Masks column heading links to Masks itself, so its categories sit right under Masks.
    await expect(canvas.getByRole('link', { name: /^Masks\s+10 products$/ })).toBeVisible();
    await expect(canvas.getAllByRole('link', { name: /^Masks/ })).toHaveLength(1);
    await expect(canvas.queryByRole('button', { name: 'Masks' })).toBeNull();
    await expect(canvas.getByRole('link', { name: /^Foil\s+2 products$/ })).toHaveAttribute('aria-current', 'page');
    await expect(canvas.getByRole('link', { name: /^Mask Cords\s+3 products$/ })).toBeVisible();
  },
};

export const Tiles = {
  args: { style: 'tiles' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('navigation', { name: 'Clothing categories' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: /Uniforms/ })).toHaveAttribute('href', '/collections/uniforms');
    await expect(canvas.getByText('7 products')).toBeVisible();
    await expect(canvas.queryByRole('link', { name: /Lames/ })).toBeNull();
  },
};

export const TilesUnderRepeatedHeading = {
  args: { collection: collectionPage({ handle: 'masks', title: 'Masks' }), style: 'tiles' },
  play: async ({ canvas }) => {
    // Masks lists the heading's categories, not a tile back to Masks.
    await expect(canvas.queryByRole('link', { name: /^Masks/ })).toBeNull();
    await expect(canvas.getByRole('link', { name: /^Foil/ })).toHaveAttribute('href', '/collections/foil-masks');
    await expect(canvas.getByRole('link', { name: /^Mask Cords/ })).toHaveAttribute('href', '/collections/mask-cords');
  },
};

export const ShopParent = {
  args: { collection: collectionPage({ handle: 'mens-uniforms', title: 'Mens Uniforms' }), style: 'parent' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Shop all uniforms' })).toHaveAttribute('href', '/collections/uniforms');
  },
};

export const ShopParentAboveRepeatedHeading = {
  args: { collection: collectionPage({ handle: 'foil-masks', title: 'Foil Masks' }), style: 'parent' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Shop all masks' })).toHaveAttribute('href', '/collections/masks');
  },
};

export const NotInMenu = {
  args: { collection: collectionPage({ handle: 'sale', title: 'Sale' }) },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.collection-tree')).toBeNull();
  },
};

export const CollectionBreadcrumbs = {
  args: { collection: collectionPage({ handle: 'mens-uniforms', title: 'Mens Uniforms' }), style: 'breadcrumbs' },
  play: async ({ canvas }) => {
    // Each level is named as the menu names it.
    await expect(canvas.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    await expect(canvas.getByRole('link', { name: 'Clothing' })).toHaveAttribute('href', '/collections/clothing');
    await expect(canvas.getByRole('link', { name: 'Uniforms' })).toHaveAttribute('href', '/collections/uniforms');
    await expect(canvas.getByText('Men')).toHaveAttribute('aria-current', 'page');
  },
};

export const CollectionBreadcrumbsUnderRepeatedHeading = {
  args: { collection: collectionPage({ handle: 'foil-masks', title: 'Foil Masks' }), style: 'breadcrumbs' },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('link', { name: 'Masks' })).toHaveLength(1);
    await expect(canvas.getByRole('link', { name: 'Masks' })).toHaveAttribute('href', '/collections/masks');
    await expect(canvas.getByText('Foil')).toHaveAttribute('aria-current', 'page');
  },
};

export const BreadcrumbsNotInMenu = {
  args: { collection: collectionPage({ handle: 'sale', title: 'Sale' }), style: 'breadcrumbs' },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('link')).toHaveLength(1);
    await expect(canvas.getByText('Sale')).toHaveAttribute('aria-current', 'page');
  },
};

export const ProductBreadcrumbs = {
  args: { collection: null, style: 'breadcrumbs', product: storeProduct('novus-mens-fencing-jacket-350n', 'Novus Mens Jacket 350N') },
  play: async ({ canvas }) => {
    // The deepest menu collection holding the product leads to it.
    await expect(canvas.getByRole('link', { name: 'Clothing' })).toHaveAttribute('href', '/collections/clothing');
    await expect(canvas.getByRole('link', { name: 'Uniforms' })).toHaveAttribute('href', '/collections/uniforms');
    await expect(canvas.getByRole('link', { name: 'Men' })).toHaveAttribute('href', '/collections/mens-uniforms');
    await expect(canvas.getByText('Novus Mens Jacket 350N')).toHaveAttribute('aria-current', 'page');
  },
};

export const ProductBreadcrumbsUnderRepeatedHeading = {
  args: { collection: null, style: 'breadcrumbs', product: storeProduct('novus-epee-fencing-mask-350n', 'Novus Epee Mask 350N') },
  play: async ({ canvas }) => {
    // The Masks heading under Masks links to the same collection, so the trail names it once.
    await expect(canvas.getAllByRole('link', { name: 'Masks' })).toHaveLength(1);
    await expect(canvas.getByRole('link', { name: 'Epee' })).toHaveAttribute('href', '/collections/epee-masks');
    await expect(canvas.getByText('Novus Epee Mask 350N')).toHaveAttribute('aria-current', 'page');
  },
};
