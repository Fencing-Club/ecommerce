import { expect } from 'storybook/test';
import { image } from '../fixtures.js';
import { snippet } from '../liquid.js';

/**
 * `snippets/ui-category-tile.liquid`: a category's photo, name and how many products it holds. The tile, under a
 * collection's title, shows the photo small beside the name, and phones show it as a smaller pill. The card shows it
 * wide over the name.
 */
export default {
  title: 'Components/Category tile',
  render: (args) => `<div style="max-width: 20rem">${snippet('ui-category-tile', { stylesheets: ['section-main-collection.css'] })(args)}</div>`,
  args: { url: '/collections/jackets', label: 'Jackets', count: 24, image: image('collection-aero-competition-jacket.jpg', 'Jacket') },
};

export const Default = {
  play: async ({ canvas }) => {
    const tile = canvas.getByRole('link', { name: /Jackets/ });
    await expect(tile).toHaveAttribute('href', '/collections/jackets');
    await expect(canvas.getByText('24 products')).toBeVisible();
    // The photo only illustrates the name, so it has no text of its own.
    await expect(tile.querySelector('img')).toHaveAttribute('alt', '');
  },
};

export const LongName = {
  args: { label: 'Pants and knickers', count: 18, image: image('collection-knicker-pants-350n.jpg', 'Knickers') },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Pants and knickers')).toBeVisible();
  },
};

export const NoPhoto = {
  args: { image: null, count: 1 },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('img')).toBeNull();
    await expect(canvas.getByText('1 product')).toBeVisible();
  },
};

/** The card layout, as Shop by category on the homepage shows it: a wide photo over the name, its count and a link. */
export const Card = {
  render: (args) => `<div style="max-width: 24rem">${snippet('ui-category-tile')(args)}</div>`,
  args: { layout: 'card', count: null, count_label: '24 items', link_label: 'Shop' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 3, name: 'Jackets' })).toBeVisible();
    await expect(canvas.getByText('24 items')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop Jackets' })).toHaveAttribute('href', '/collections/jackets');
    // The photo repeats the name's link, so only the name and Shop links are reachable.
    await expect(canvas.getAllByRole('link')).toHaveLength(2);
  },
};

/** The card as the collection list shows it: the photo over the name, a level 2 heading right under the page's. */
export const CollectionListCard = {
  render: (args) => `<div style="max-width: 24rem">${snippet('ui-category-tile')(args)}</div>`,
  args: { layout: 'card', count: null, heading: 'h2' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Jackets' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Jackets' })).toHaveAttribute('href', '/collections/jackets');
  },
};
