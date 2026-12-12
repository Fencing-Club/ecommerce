import { expect, within } from 'storybook/test';
import { section } from '../../liquid.js';
import { collections } from '../../store.js';
import { templateSection } from '../../templates.js';

const header = {
  id: 'header',
  type: 'group',
  settings: { direction: 'column', gap: 'md', align: 'start' },
  blocks: [{ id: 'heading', type: 'heading', settings: { heading: 'Shop by category', size: 'md' } }],
};

/**
 * `sections/category-links.liquid` as `templates/article.json` sets it up under an article: a heading over a grid of
 * `_category-link` blocks, each a collection's name linking to it through `ui-category-link-card`.
 */
export default {
  title: 'Sections/Page/Category links',
  parameters: { layout: 'fullscreen' },
  render: templateSection('article', 'category-links'),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Shop by category' })).toBeVisible();
    const links = within(canvas.getByRole('navigation', { name: 'Shop by category' })).getAllByRole('link');
    await expect(links.map((link) => [link.textContent.trim(), link.getAttribute('href')])).toEqual([
      ['Weapons', '/collections/weapons'],
      ['Masks', '/collections/masks'],
      ['Clothing', '/collections/clothing'],
      ['Footwear', '/collections/footwear'],
      ['Bags', '/collections/bags'],
      ['Club Gear', '/collections/club-gear'],
    ]);
  },
};

/** A label replaces the collection's title. A link without a collection is left out of the page. */
export const Labels = {
  render: section('category-links', {
    staticBlocks: [header],
    blocks: [
      { id: 'masks', type: '_category-link', settings: { collection: collections.masks, label: 'Fencing masks' } },
      { id: 'bags', type: '_category-link', settings: { collection: collections.bags } },
      { id: 'empty', type: '_category-link', settings: {} },
    ],
  }),
  play: async ({ canvas }) => {
    const links = within(canvas.getByRole('navigation', { name: 'Shop by category' })).getAllByRole('link');
    await expect(links.map((link) => link.textContent.trim())).toEqual(['Fencing masks', 'Bags']);
  },
};

/** In the theme editor, a link without a collection shows as a placeholder asking for one, so it can be selected. */
export const ChooseACollection = {
  render: section('category-links', {
    staticBlocks: [header],
    blocks: [{ id: 'empty', type: '_category-link', settings: {} }],
    globals: { request: { design_mode: true } },
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Choose a collection' })).toBeVisible();
  },
};
