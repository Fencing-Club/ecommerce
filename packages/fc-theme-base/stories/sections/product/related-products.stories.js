import { expect } from 'storybook/test';
import { cardProducts, productPageProduct } from '../../fixtures.js';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

const product = productPageProduct(9204);
const recommended = [cardProducts.ownBrand, cardProducts.sale, cardProducts.single, cardProducts.soldOut];

/**
 * `sections/related-products.liquid` as `templates/product.json` sets it up: You might also like, four of Shopify's
 * related products for the product. The store renders the section empty and its script loads the products once it
 * nears the screen; these stories render it as the server answers that request.
 */
export default {
  title: 'Sections/Product/Related products',
  parameters: { layout: 'fullscreen' },
  loaders: [loadStylesheet('section-related-products.css')],
};

export const Default = {
  render: templateSection('product', 'related-products', {
    variables: { product, recommendations: { performed: true, products_count: recommended.length, products: recommended } },
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'You might also like' })).toBeVisible();
    for (const { title } of recommended) await expect(canvas.getAllByRole('link', { name: new RegExp(title.replace(/[()]/g, '\\$&')) })[0]).toBeVisible();
  },
};

/** Before the recommendations load, and for a product Shopify has none for, the section is empty. */
export const BeforeLoading = {
  render: templateSection('product', 'related-products', { variables: { product, recommendations: { performed: false, products_count: 0, products: [] } } }),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('heading', { name: 'You might also like' })).toBeNull();
  },
};

/**
 * In the theme editor, before the recommendations load and for a product Shopify has none for, a placeholder under the
 * heading says what shows here, so the merchant can see the section and select it. Shoppers never get it.
 */
export const InTheThemeEditor = {
  render: templateSection('product', 'related-products', {
    variables: { product, recommendations: { performed: false, products_count: 0, products: [] } },
    globals: { request: { page_type: 'product', design_mode: true } },
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'You might also like' })).toBeVisible();
    await expect(canvas.getByText('Recommended products show here')).toBeVisible();
    await expect(canvas.getByText('Shoppers see this row only when Shopify has recommendations for the product.')).toBeVisible();
  },
};
