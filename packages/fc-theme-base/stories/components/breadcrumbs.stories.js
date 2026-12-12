import { expect } from 'storybook/test';
import { snippet } from '../liquid.js';

/** `snippets/ui-breadcrumbs.liquid`: the trail from Home to the current page. */
export default {
  title: 'Components/Breadcrumbs',
  render: snippet('ui-breadcrumbs'),
  args: { root_label: 'Home', root_url: '/', current_label: 'Shipping policy' },
};

export const Default = {
  play: async ({ canvas }) => {
    const trail = canvas.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(trail).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    await expect(canvas.getByText('Shipping policy')).toHaveAttribute('aria-current', 'page');
  },
};

export const WithParent = {
  args: { parent_label: 'Clothing', parent_url: '#clothing', current_label: 'Jackets' },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('link')).toHaveLength(2);
    await expect(canvas.getByRole('link', { name: 'Clothing' })).toHaveAttribute('href', '#clothing');
  },
};

/** Phones show only the level above the page, as a back link, so the trail never wraps. */
export const Phone = {
  globals: { viewport: { value: 'mobile2' } },
  args: {
    ancestors: [{ title: 'Clothing', url: '#clothing' }],
    parent_label: "Men's jackets",
    parent_url: '#mens-jackets',
    current_label: 'Novus Mens Jacket 350N',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('link')).toHaveLength(1);
    await expect(canvas.getByRole('link', { name: "Men's jackets" })).toHaveAttribute('href', '#mens-jackets');
    await expect(canvas.queryByText('Novus Mens Jacket 350N')).not.toBeVisible();
  },
};
