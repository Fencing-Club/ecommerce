import { expect, within } from 'storybook/test';
import footer from '../sections/footer/footer.stories.js';
import newsletter from '../sections/footer/newsletter.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header from '../sections/header/header.stories.js';
import blog from '../sections/journal/blog.stories.js';
import { blogs } from '../store.js';
import { templatePage } from '../templates.js';

const sections = [announcementBar, header, blog, newsletter, footer];

/** The Journal as `templates/blog.json` lays it out, with the store's articles. */
export default {
  title: 'Pages/Journal page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: templatePage('blog', { variables: { blog: blogs.journal } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const main = canvas.getByRole('main');
    await expect(within(main).getByRole('heading', { level: 1, name: 'The Journal' })).toBeVisible();
    await expect(within(main).getByRole('navigation', { name: 'Filter articles by tag' })).toBeVisible();
    await expect(within(main).getByRole('heading', { level: 2, name: 'How to wash fencing whites without damaging them' })).toBeVisible();
    await expect(within(main).getByRole('region', { name: 'Past articles' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: /Cart/ })).toHaveAttribute('href', '/cart');
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
