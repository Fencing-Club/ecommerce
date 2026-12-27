import { expect, waitFor } from 'storybook/test';
import { collectionFilters as f, collectionMenu, collectionPage } from '../../fixtures.js';
import { loadModule, loadScript } from '../../liquid.js';
import { templateSection } from '../../templates.js';

const filters = (on = {}) => [f.weapon(), f.protection(on.protection), f.fie(on.fie), f.hand(on.hand), f.size(on.size), f.color(), f.brand(), f.price(), f.availability()];

/**
 * `sections/main-collection-product-grid.liquid` as `templates/collection.json` sets it up: the sticky toolbar, the
 * filter panel, the filters in use, the grid of product cards and Load more. The Category filter comes from the
 * store's main menu. When nothing matches it shows `snippets/collection-no-results.liquid`. Phones move the filters
 * into a drawer opened from the toolbar.
 */
export default {
  title: 'Sections/Collection/Product grid',
  parameters: { layout: 'fullscreen' },
  loaders: [loadModule('collection-page.js'), loadScript('ui-select.js')],
  render: ({ collection, ...args }) =>
    templateSection('collection', 'main-collection-product-grid', { variables: { collection }, globals: { routes: collectionMenu.routes } })(args),
  args: { collection: collectionPage({ filters: filters(), count: 137 }) },
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('complementary', { name: 'Filters' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3, name: 'Saber Electric Pro-Grip Glove 800N (FIE)' })).toBeVisible();
    await expect(canvas.getAllByRole('heading', { level: 3, name: 'Category' })[0]).toBeVisible();
    await expect(canvas.getByRole('combobox', { name: /Sort/ })).toBeInTheDocument();
    // The filter groups and cards sit under their own level 2 headings, not straight under the page's h1.
    await expect(canvas.getByRole('heading', { level: 2, name: 'Filters' })).toBeInTheDocument();
    await expect(canvas.getByRole('heading', { level: 2, name: 'Products' })).toBeInTheDocument();
    await expect(canvas.getAllByRole('status')[0]).toHaveTextContent('137 products');
  },
};

export const HideFilters = {
  play: async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole('button', { name: 'Hide filters' });
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(canvas.queryByRole('complementary', { name: 'Filters' })).toBeNull());
    await userEvent.click(canvas.getByRole('button', { name: 'Show filters' }));
    await expect(canvas.getByRole('complementary', { name: 'Filters' })).toBeVisible();
  },
};

export const ThreePerRow = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '3 per row' }));
    await expect(canvas.getByRole('button', { name: '3 per row' })).toHaveAttribute('aria-pressed', 'true');
    const grid = canvasElement.querySelector('.collection-product-grid');
    await waitFor(() => expect(getComputedStyle(grid).gridTemplateColumns.split(' ')).toHaveLength(3));
    await userEvent.click(canvas.getByRole('button', { name: '4 per row' }));
  },
};

export const NoResults = {
  args: { collection: collectionPage({ products: [], filters: filters({ size: ['3XL'], hand: ['Left-handed'], protection: ['800N'], fie: ['FIE'] }), count: 0 }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Remove Size 3XL' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: 'No products match these filters' })).toBeVisible();
    await expect(canvas.getAllByRole('link', { name: 'Clear all filters' })[0]).toHaveAttribute('href', '/collections/clothing');
  },
};
