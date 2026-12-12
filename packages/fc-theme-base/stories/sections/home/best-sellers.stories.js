import { expect } from 'storybook/test';
import { loadScript, loadStylesheet } from '../../liquid.js';
import { collections } from '../../store.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/best-sellers.liquid` as `templates/index.json` sets it up: the chosen products in a row of four, each a
 * `product-card` block, with the products, prices and photos from the store snapshot. Products can instead come from a
 * collection, and Products per row sets the columns on wide screens.
 */
export default {
  title: 'Sections/Home/Best sellers',
  parameters: { layout: 'fullscreen' },
  loaders: [loadStylesheet('section-shell.css'), loadScript('product-form.js')],
  render: templateSection('index', 'best-sellers'),
};

export const Products = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Best sellers' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'View all' })).toHaveAttribute('href', '/collections/all');
    await expect(canvas.getAllByRole('heading', { level: 3 })).toHaveLength(4);
    for (const link of canvas.getAllByRole('link', { name: 'Standard Electric Foil (French)' })) {
      await expect(link).toHaveAttribute('href', '/products/standard-electric-foil-french');
    }
  },
};

/** From a collection, the section shows its first products, as many as Number of products says. */
export const FromCollection = {
  args: { source: 'collection', collection: collections.masks, product_count: 3, columns: 3 },
  play: async ({ canvas }) => {
    const names = collections.masks.products.slice(0, 3).map((product) => product.title);
    await expect(canvas.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent.trim())).toEqual(names);
    await expect(canvas.getAllByRole('link', { name: names[0] })[0]).toHaveAttribute('href', collections.masks.products[0].url);
  },
};

/** In the theme editor, a collection source without a collection shows empty cards that ask for one. */
export const NoCollectionInEditor = {
  args: { source: 'collection', collection: null, product_count: 4 },
  render: templateSection('index', 'best-sellers', { globals: { request: { design_mode: true } } }),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('heading', { level: 3, name: 'Choose a collection' })).toHaveLength(4);
  },
};

/** On the store, a collection source without a collection shows only the heading. */
export const NoCollection = {
  args: { source: 'collection', collection: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Best sellers' })).toBeVisible();
    await expect(canvas.queryAllByRole('heading', { level: 3 })).toHaveLength(0);
  },
};
