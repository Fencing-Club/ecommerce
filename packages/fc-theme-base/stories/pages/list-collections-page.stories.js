import { expect, within } from 'storybook/test';
import listCollections from '../sections/collection/list-collections.stories.js';
import footer from '../sections/footer/footer.stories.js';
import newsletter from '../sections/footer/newsletter.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header from '../sections/header/header.stories.js';
import { collections } from '../store.js';
import { templatePage } from '../templates.js';

const sections = [announcementBar, header, listCollections, newsletter, footer];

// The first page of the store's collections, A to Z. The photos have no alt text, as on the section's story.
const firstPage = Object.values(collections)
  .toSorted((a, b) => a.title.localeCompare(b.title))
  .slice(0, 30)
  .map((collection) => ({ ...collection, featured_image: collection.featured_image && { ...collection.featured_image, alt: '' } }));

/** The all collections page as `templates/list-collections.json` lays it out, between the header and footer groups. */
export default {
  title: 'Pages/Collections list page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: templatePage('list-collections', { globals: { collections: firstPage } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const main = canvas.getByRole('main');
    await expect(within(main).getByRole('heading', { level: 1, name: 'Collections' })).toBeVisible();
    await expect(within(main).getAllByRole('link', { name: /Bags/ })[0]).toHaveAttribute('href', '/collections/bags');
    await expect(canvas.getByRole('banner')).toBeVisible();
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
