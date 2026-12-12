import { expect, within } from 'storybook/test';
import { loadStylesheet, section } from '../../liquid.js';
import { collections } from '../../store.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/category-grid.liquid` as `templates/index.json` sets it up: the collections to shop by, each a
 * `_category-card` block shown through `ui-category-tile`'s card layout, with its product count.
 */
export default {
  title: 'Sections/Home/Category grid',
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-home.css')],
  parameters: { layout: 'fullscreen' },
};

export const Categories = {
  render: templateSection('index', 'category-grid'),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Shop by category' })).toBeVisible();
    for (const name of ['Masks', 'Jackets', 'Weapons', 'Blades', 'Gloves', 'Footwear']) {
      await expect(canvas.getByRole('link', { name: `Shop ${name}` })).toHaveAttribute('href', `/collections/${name.toLowerCase()}`);
    }
    const masks = canvas.getAllByRole('article').find((card) => within(card).queryByRole('link', { name: 'Shop Masks' }));
    await expect(within(masks).getByRole('heading', { level: 3, name: 'Masks' })).toBeVisible();
    await expect(within(masks).getByText('10 items')).toBeVisible();
  },
};

const cards = [
  { id: 'masks', type: '_category-card', settings: { collection: collections.masks } },
  { id: 'empty', type: '_category-card', settings: { collection: null } },
];

/** In the theme editor, a card without a collection shows a placeholder, so the merchant can select it and choose one. */
export const NoCollectionInEditor = {
  render: section('category-grid', { blocks: cards, globals: { request: { design_mode: true } } }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 3, name: 'Masks' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3, name: 'Choose a collection' })).toBeVisible();
  },
};

/** On the store, a card without a collection is left out. */
export const NoCollection = {
  render: section('category-grid', { blocks: cards }),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('article')).toHaveLength(1);
    await expect(canvas.queryByRole('heading', { name: 'Choose a collection' })).toBeNull();
  },
};
