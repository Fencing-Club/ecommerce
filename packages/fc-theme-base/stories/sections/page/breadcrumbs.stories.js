import { expect } from 'storybook/test';
import { productPageProduct } from '../../fixtures.js';
import { section } from '../../liquid.js';
import { metaobjects } from '../../store.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/page-breadcrumbs.liquid`: the breadcrumb band under the header, on the page gutter. A page's trail has an
 * optional parent page between Home and the page; a product's follows the main menu down to its collection.
 */
export default {
  title: 'Sections/Page/Breadcrumbs',
  parameters: { layout: 'fullscreen' },
  render: (args) => section('page-breadcrumbs', { variables: { page: { title: 'FAQ' }, routes: { root_url: '/' } } })(args),
};

/** As `templates/product.json` sets it up: the trail follows the main menu down to a collection holding the product. */
export const Product = {
  render: templateSection('product', 'page-breadcrumbs', { variables: { product: productPageProduct(9204) } }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    // The protector is in each uniform collection, three levels down; the first in the menu, Men, leads to it.
    await expect(canvas.getByRole('link', { name: 'Clothing' })).toHaveAttribute('href', '/collections/clothing');
    await expect(canvas.getByRole('link', { name: 'Uniforms' })).toHaveAttribute('href', '/collections/uniforms');
    await expect(canvas.getByRole('link', { name: 'Men' })).toHaveAttribute('href', '/collections/mens-uniforms');
    await expect(canvas.queryByRole('link', { name: 'Underarm Protectors' })).toBeNull();
    await expect(canvas.getByText('Novus Underarm Protector 350N')).toHaveAttribute('aria-current', 'page');
  },
};

/** As `templates/metaobject/size_chart.json` sets it up: a chart's page leads back to the Size charts page. */
export const SizeChart = {
  render: templateSection('metaobject/size_chart', 'page-breadcrumbs', { variables: { metaobject: metaobjects.size_chart.masks } }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Size charts' })).toHaveAttribute('href', '/pages/size-charts');
    await expect(canvas.getByText('Masks')).toHaveAttribute('aria-current', 'page');
  },
};

/** As `templates/page.json` sets it up for a page with no template of its own. */
export const GenericPage = {
  render: templateSection('page', 'page-breadcrumbs', { variables: { page: { title: 'FAQ' }, routes: { root_url: '/' } } }),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('link')).toHaveLength(1);
    await expect(canvas.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    await expect(canvas.getByText('FAQ')).toHaveAttribute('aria-current', 'page');
  },
};

export const Page = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    await expect(canvas.getByText('FAQ')).toHaveAttribute('aria-current', 'page');
  },
};

export const WithParent = {
  args: { parent_page: { title: 'Size charts', url: '/pages/size-charts' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Size charts' })).toHaveAttribute('href', '/pages/size-charts');
    await expect(canvas.getByText('FAQ')).toHaveAttribute('aria-current', 'page');
  },
};
