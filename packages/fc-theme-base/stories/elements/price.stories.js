import { expect } from 'storybook/test';
import { snippet } from '../liquid.js';

/**
 * `snippets/ui-price.liquid`: a price, a badge and, for a variant with a unit price, its price per unit under it. On
 * sale, the sale price leads and the regular price follows it, struck through, to its right or, with
 * `compare_position: 'above'`, above it, as the buy bar and Complete the kit have it. Sizes: sm for product cards and the
 * buy bar, md (default) for quick view, lg for the product page.
 */
export default {
  title: 'Elements/Price',
  render: snippet('ui-price'),
  args: { price: 4500 },
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('$45.00')).toBeVisible();
    await expect(canvas.queryByText('Regular price')).toBeNull();
    await expect(canvas.queryByText('Unit price')).toBeNull();
  },
};

export const Sale = {
  args: { price: 3600, compare_at_price: 4500, badge_label: 'Sale' },
  play: async ({ canvas }) => {
    // Screen readers hear the sale price first, as it's shown.
    await expect(canvas.getByText('Sale price').closest('.ui-price')).toHaveTextContent(/^Sale price\$36\.00\s*Regular price\$45\.00/);
    await expect(canvas.getByText('Sale', { exact: true })).toBeVisible();
  },
};

/** A variant sold by volume shows its price per 100ml under the price. */
export const UnitPrice = {
  args: { price: 1200, unit_price: 240, unit_price_measurement: { reference_value: 100, reference_unit: 'ml' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Unit price').parentElement).toHaveTextContent('Unit price$2.40/100ml');
  },
};

export const Small = {
  args: { price: 3600, compare_at_price: 4500, size: 'sm' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Sale price')).toBeInTheDocument();
  },
};

export const Large = {
  args: { price: 6995, compare_at_price: 7400, size: 'lg' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Sale price').closest('.ui-price')).toHaveTextContent(/^Sale price\$69\.95\s*Regular price\$74\.00/);
  },
};

export const CompareAbove = {
  args: { price: 6995, compare_at_price: 7400, size: 'sm', compare_position: 'above' },
  play: async ({ canvas }) => {
    // The regular price shows above, but screen readers still hear the sale price first.
    await expect(canvas.getByText('Sale price').closest('.ui-price')).toHaveTextContent(/^Sale price\$69\.95\s*Regular price\$74\.00/);
    await expect(canvas.getByText('$74.00')).toBeVisible();
  },
};
