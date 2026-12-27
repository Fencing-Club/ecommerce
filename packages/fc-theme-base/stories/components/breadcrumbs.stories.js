import { expect, userEvent, waitFor } from 'storybook/test';
import { loadScript, snippet } from '../liquid.js';

/**
 * `snippets/ui-breadcrumbs.liquid`: the trail from Home to the current page. When it won't fit on one line, the levels
 * between Home and the page fold into …, which opens a menu of them.
 */
export default {
  title: 'Components/Breadcrumbs',
  loaders: [loadScript('breadcrumb-trail.js')],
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

const deepTrail = {
  ancestors: [{ title: 'Clothing', url: '#clothing' }],
  parent_label: "Men's jackets",
  parent_url: '#mens-jackets',
  current_label: 'Novus Mens Jacket 350N',
};

/** A trail that fits shows every level and no … button. */
export const FullTrail = {
  args: deepTrail,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Clothing' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: "Men's jackets" })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Show hidden levels' })).not.toBeInTheDocument();
  },
};

/** On a phone the trail won't fit, so Clothing and Men's jackets fold into …, which lists them. */
export const Folded = {
  globals: { viewport: { value: 'mobile2' } },
  args: deepTrail,
  play: async ({ canvas }) => {
    const more = await canvas.findByRole('button', { name: 'Show hidden levels' });
    await expect(canvas.getByRole('link', { name: 'Home' })).toBeVisible();
    await expect(canvas.getByText('Novus Mens Jacket 350N')).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Clothing' })).toBeNull();

    await userEvent.click(more);
    await waitFor(() => expect(canvas.getByRole('link', { name: 'Clothing' })).toBeVisible());
    const levels = canvas.getByRole('list');
    await expect([...levels.querySelectorAll('a')].map((link) => link.textContent)).toEqual(['Clothing', "Men's jackets"]);
    await expect(canvas.getByRole('link', { name: "Men's jackets" })).toHaveAttribute('href', '#mens-jackets');

    // Pressing … again closes it. Escape and a tap outside close it too, which the browser's popover handles.
    await userEvent.click(more);
    await waitFor(() => expect(levels).not.toBeVisible());
  },
};
