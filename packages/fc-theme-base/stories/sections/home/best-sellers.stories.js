import { expect } from 'storybook/test';
import { loadScript, loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/best-sellers.liquid` as `templates/index.json` sets it up: the chosen products in a row of four, each a
 * `product-card` block, with the products, prices and photos from the store snapshot.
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
