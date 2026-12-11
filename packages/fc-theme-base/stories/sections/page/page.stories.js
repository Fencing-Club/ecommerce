import { expect } from 'storybook/test';
import { pages } from '../../store.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/main-page.liquid` as `templates/page.json` sets it up: a page's title over its content, on the narrow
 * page width. Shown with the store's About us page, which uses this template in the content pack.
 */
export default {
  title: 'Sections/Page/Page',
  parameters: { layout: 'fullscreen' },
  render: templateSection('page', 'main-page', { variables: { page: pages['about-us'] } }),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'About us' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 2, name: 'Our background' })).toBeVisible();
    await expect(canvas.getByText(/Fencing Club is a specialty retailer of Olympic fencing equipment/)).toBeVisible();
  },
};
