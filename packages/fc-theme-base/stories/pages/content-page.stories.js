import { expect, within } from 'storybook/test';
import footer from '../sections/footer/footer.stories.js';
import newsletter from '../sections/footer/newsletter.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header from '../sections/header/header.stories.js';
import page from '../sections/page/page.stories.js';
import { pages } from '../store.js';
import { templatePage } from '../templates.js';

const sections = [announcementBar, header, page, newsletter, footer];

/**
 * A page on `templates/page.json`, the plain page template, between the header and footer groups. Shown with the
 * store's About us page, which uses this template in the content pack.
 */
export default {
  title: 'Pages/Content page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: templatePage('page', { variables: { page: pages['about-us'] } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const main = canvas.getByRole('main');
    await expect(within(main).getByRole('heading', { level: 1, name: 'About us' })).toBeVisible();
    await expect(within(main).getByRole('heading', { level: 2, name: 'Sourcing and operations' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: /Cart/ })).toHaveAttribute('href', '/cart');
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
