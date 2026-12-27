import { expect, within } from 'storybook/test';
import { collectionMenu } from '../fixtures.js';
import footer from '../sections/footer/footer.stories.js';
import newsletter from '../sections/footer/newsletter.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header from '../sections/header/header.stories.js';
import notFound from '../sections/not-found/not-found.stories.js';
import { templatePage } from '../templates.js';

const sections = [announcementBar, header, notFound, newsletter, footer];

/** The page Shopify shows for an address it can't find, as `templates/404.json` lays it out. */
export default {
  title: 'Pages/404 page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: templatePage('404', { globals: { routes: collectionMenu.routes } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const main = canvas.getByRole('main');
    await expect(within(main).getByRole('heading', { level: 1, name: "We couldn't find that page." })).toBeVisible();
    await expect(within(main).getByRole('link', { name: 'Browse all gear' })).toHaveAttribute('href', '/collections/all');
    await expect(canvas.getByRole('banner')).toBeVisible();
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
