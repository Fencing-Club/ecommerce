import { expect, within } from 'storybook/test';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/category-grid.liquid` as `templates/index.json` sets it up: the collections to shop by, each a
 * `_category-card` block with its product count.
 */
export default {
  title: 'Sections/Home/Category grid',
  loaders: [loadStylesheet('section-home.css')],
  parameters: { layout: 'fullscreen' },
  render: templateSection('index', 'category-grid'),
};

export const Categories = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Shop by category' })).toBeVisible();
    for (const name of ['Masks', 'Jackets', 'Weapons', 'Blades', 'Gloves', 'Footwear']) {
      await expect(canvas.getByRole('link', { name: `Shop ${name}` })).toHaveAttribute('href', `/collections/${name.toLowerCase()}`);
    }
    const masks = canvas.getAllByRole('article').find((card) => within(card).queryByRole('link', { name: 'Shop Masks' }));
    await expect(within(masks).getByText('10 items')).toBeVisible();
  },
};
