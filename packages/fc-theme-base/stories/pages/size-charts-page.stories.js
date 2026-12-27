import { expect } from 'storybook/test';
import footer from '../sections/footer/footer.stories.js';
import header from '../sections/header/header.stories.js';
import directory from '../sections/size-charts/directory.stories.js';
import { pages } from '../store.js';
import { templatePage } from '../templates.js';

/**
 * The Size charts page as `templates/page.size-charts.json` stacks it, between the header and footer groups: the
 * breadcrumbs, then every chart under its group.
 */
export default {
  title: 'Pages/Size charts page',
  parameters: { layout: 'fullscreen' },
  loaders: [header, directory, footer].flatMap((story) => story.loaders ?? []),
  render: templatePage('page.size-charts', { variables: { page: pages['size-charts'] } }),
};

export const Default = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 1, name: 'Size charts' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Standard socks' })).toHaveAttribute('href', '/pages/size-charts/standard-socks');
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
