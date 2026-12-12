import { expect } from 'storybook/test';
import { collections } from '../../store.js';
import { templateSection } from '../../templates.js';

// The store's collections as `collections` lists them, A to Z. The page shows 30 at a time. The photos have no alt
// text, as a photo beside its collection's name needs none.
const firstPage = Object.values(collections)
  .toSorted((a, b) => a.title.localeCompare(b.title))
  .slice(0, 30)
  .map((collection) => ({ ...collection, featured_image: collection.featured_image && { ...collection.featured_image, alt: '' } }));

/**
 * `sections/main-list-collections.liquid` as `templates/list-collections.json` sets it up: every collection on the
 * store, A to Z, as square cards three across. A collection without its own photo shows its first product's.
 */
export default {
  title: 'Sections/Collection/All collections',
  parameters: { layout: 'fullscreen' },
  render: templateSection('list-collections', 'main-list-collections', { globals: { collections: firstPage } }),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Collections' })).toBeVisible();
    await expect(canvas.getAllByRole('listitem')).toHaveLength(30);
    await expect(canvas.getAllByRole('link', { name: /Bags/ })[0]).toHaveAttribute('href', '/collections/bags');
  },
};
