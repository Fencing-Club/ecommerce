import { expect, within } from 'storybook/test';
import { collections } from '../../store.js';
import { templateSection } from '../../templates.js';

// The store's collections as `collections` lists them, A to Z. The page shows the first 30.
const sorted = Object.values(collections).toSorted((a, b) => a.title.localeCompare(b.title));

/**
 * `sections/main-list-collections.liquid` as `templates/list-collections.json` sets it up: every collection on the
 * store, A to Z, as category cards three across, each its photo over its name. A collection without its own photo
 * shows its first product's. Pages of 30 follow through the pagination under the grid.
 */
export default {
  title: 'Sections/Collection/All collections',
  parameters: { layout: 'fullscreen' },
  render: templateSection('list-collections', 'main-list-collections', { globals: { collections: sorted } }),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Collections' })).toBeVisible();
    const list = canvas.getByRole('list');
    await expect(within(list).getAllByRole('listitem')).toHaveLength(Math.min(sorted.length, 30));
    // Each card names its collection in a heading under the page's, linking to it.
    await expect(within(list).getByRole('heading', { level: 2, name: 'Bags' })).toBeVisible();
    await expect(within(list).getByRole('link', { name: 'Bags' })).toHaveAttribute('href', '/collections/bags');
  },
};

/** More collections than fit on a page add the page links under the grid. */
export const Pages = {
  render: templateSection('list-collections', 'main-list-collections', { globals: { collections: [...sorted, ...sorted] } }),
  play: async ({ canvas }) => {
    const pagination = canvas.getByRole('navigation', { name: 'Pagination' });
    await expect(within(pagination).getByText('1')).toHaveAttribute('aria-current', 'page');
    await expect(within(pagination).getByRole('link', { name: 'Next page' })).toHaveAttribute('href', '?page=2');
  },
};
