import { expect, within } from 'storybook/test';
import { productPageProduct } from '../../fixtures.js';
import { loadStylesheet } from '../../liquid.js';
import { templateSection } from '../../templates.js';

// A product's disclosures, as its shopify.disclosure field gives them: each a title, a rich text warning and the
// surfaces it shows on.
const disclosure = (title, warning, surfaces = ['product_page']) => ({
  title: { value: title },
  symbol: { value: null },
  content: { value: `<p>${warning}</p>` },
  display_preferences: { value: { surfaces } },
});

const withDisclosures = (...disclosures) => {
  const product = productPageProduct(9204);
  return { ...product, metafields: { ...product.metafields, shopify: { disclosure: { value: disclosures } } } };
};

const warnings = [
  disclosure('California Proposition 65', 'This product can expose you to chemicals known to the State of California to cause cancer.'),
  disclosure('Not protective equipment for other sports', 'Use this protector for fencing only, under a jacket rated for your level.'),
];

/**
 * `sections/disclosures.liquid` as `templates/product.json` sets it up, under the product details: the product's
 * required safety and regulatory warnings in one disclosure that opens to show each. A product without any shows
 * nothing.
 */
export default {
  title: 'Sections/Product/Disclosures',
  parameters: { layout: 'fullscreen' },
  // The section's own tag runs disclosures.js, which can't run twice.
  loaders: [loadStylesheet('component-disclosures.css')],
};

export const Default = {
  render: templateSection('product', 'disclosures', { variables: { product: withDisclosures(...warnings) } }),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const details = canvasElement.querySelector('details');
    await expect(details).not.toHaveAttribute('open');
    await userEvent.click(within(details.querySelector('summary')).getAllByText('California Proposition 65')[0]);
    await expect(details).toHaveAttribute('open');
    await expect(canvas.getByText(/chemicals known to the State of California/)).toBeVisible();
    await expect(canvas.getByText(/Use this protector for fencing only/)).toBeVisible();
  },
};

/** A disclosure meant for another surface, such as checkout, stays off the product page. */
export const OtherSurfaceOnly = {
  render: templateSection('product', 'disclosures', {
    variables: { product: withDisclosures(disclosure('Shipping restriction', 'Ships to US addresses only.', ['checkout'])) },
  }),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('details')).toBeNull();
  },
};

export const NoDisclosures = {
  render: templateSection('product', 'disclosures', { variables: { product: productPageProduct(9204) } }),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('details')).toBeNull();
  },
};
