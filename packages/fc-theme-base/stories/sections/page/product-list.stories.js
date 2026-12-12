import { expect } from 'storybook/test';
import { loadScript, loadStylesheet, section } from '../../liquid.js';
import { collections, product } from '../../store.js';

const header = {
  id: 'header',
  type: 'group',
  settings: { direction: 'row', gap: 'lg', align: 'end', justify: 'between' },
  blocks: [
    {
      id: 'title',
      type: 'group',
      settings: { direction: 'column', gap: 'sm', align: 'start' },
      blocks: [
        { id: 'eyebrow', type: 'text', settings: { text: '<p>Shop the range</p>', style: 'eyebrow' } },
        { id: 'heading', type: 'heading', settings: { heading: 'New arrivals', size: 'xl' } },
      ],
    },
    { id: 'link', type: 'link', settings: { label: 'View all', link: '/collections/all' } },
  ],
};

const render = (options = {}) => section('product-list', { staticBlocks: [header], ...options });

/**
 * `sections/product-list.liquid` as its preset adds it, with a collection chosen: a header over the collection's first
 * products. It shares Best sellers' root, `product-list-shell`, its settings and its CSS.
 */
export default {
  title: 'Sections/Page/Product list',
  parameters: { layout: 'fullscreen' },
  loaders: [loadStylesheet('section-shell.css'), loadStylesheet('section-home.css'), loadScript('product-form.js')],
  args: { collection: collections.masks },
  render: render(),
};

export const FromCollection = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'New arrivals' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'View all' })).toHaveAttribute('href', '/collections/all');
    const names = collections.masks.products.slice(0, 4).map((entry) => entry.title);
    await expect(canvas.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent.trim())).toEqual(names);
    await expect(canvas.getAllByRole('link', { name: names[0] })[0]).toHaveAttribute('href', collections.masks.products[0].url);
  },
};

/** Number of products and Products per row: six from the collection, three to a row on wide screens. */
export const SixInRowsOfThree = {
  args: { product_count: 6, columns: 3 },
  play: async ({ canvas }) => {
    const names = collections.masks.products.slice(0, 6).map((entry) => entry.title);
    await expect(canvas.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent.trim())).toEqual(names);
  },
};

/** Products set to Choose each one shows the Product card blocks the merchant adds, in their order. */
export const ChosenProducts = {
  args: { source: 'blocks' },
  render: render({
    blocks: ['standard-electric-foil-french', 'novus-epee-fencing-mask-350n', 'standard-foil-saber-body-cord'].map((handle) => ({
      id: handle,
      type: 'product-card',
      settings: { product: product(handle) },
    })),
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('heading', { level: 3 })).toHaveLength(3);
    for (const link of canvas.getAllByRole('link', { name: 'Standard Electric Foil (French)' })) {
      await expect(link).toHaveAttribute('href', '/products/standard-electric-foil-french');
    }
  },
};

/** In the theme editor, a collection source without a collection shows empty cards that ask for one. */
export const NoCollectionInEditor = {
  args: { collection: null },
  render: render({ globals: { request: { design_mode: true } } }),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('heading', { level: 3, name: 'Choose a collection' })).toHaveLength(4);
  },
};

/** On the store, a collection source without a collection shows only the header. */
export const NoCollection = {
  args: { collection: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'New arrivals' })).toBeVisible();
    await expect(canvas.queryAllByRole('heading', { level: 3 })).toHaveLength(0);
  },
};

/** The shell's own settings: a muted background, compact space above and below, and an anchor for links to jump to. */
export const MutedWithAnchor = {
  args: { surface: 'muted', spacing: 'compact', anchor: 'New arrivals' },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvasElement.ownerDocument.getElementById('new-arrivals')).toContainElement(canvas.getByRole('heading', { level: 2 }));
  },
};
