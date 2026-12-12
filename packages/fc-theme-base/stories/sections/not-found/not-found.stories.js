import { expect } from 'storybook/test';
import { collectionMenu } from '../../fixtures.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/main-404.liquid` as `templates/404.json` sets it up: its heading and text in a static header group, a
 * search, a link home and a static Support band block for gear the store no longer stocks, which links to the contact
 * page and all products.
 */
export default {
  title: 'Sections/404/Page not found',
  parameters: { layout: 'fullscreen' },
  render: templateSection('404', 'main-404', { globals: { routes: collectionMenu.routes } }),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: "We couldn't find that page." })).toBeVisible();
    await expect(canvas.getByRole('combobox', { name: 'Search for a product or page' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Back to homepage' })).toHaveAttribute('href', '/');
    await expect(canvas.getByRole('heading', { name: 'Looking for something we no longer stock?' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/pages/contact');
    await expect(canvas.getByRole('link', { name: 'Browse all gear' })).toHaveAttribute('href', '/collections/all');
  },
};

/** Hiding the Support band block in the editor leaves the band out. */
export const HiddenSupportBand = {
  render: templateSection('404', 'main-404', { globals: { routes: collectionMenu.routes }, blocks: { 'support-band': { disabled: true } } }),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('heading', { name: 'Looking for something we no longer stock?' })).toBeNull();
  },
};
