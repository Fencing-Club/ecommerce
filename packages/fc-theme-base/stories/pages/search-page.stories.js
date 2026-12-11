import { expect, within } from 'storybook/test';
import { collectionFilters as f, collectionMenu, searchPage } from '../fixtures.js';
import footer from '../sections/footer/footer.stories.js';
import newsletter from '../sections/footer/newsletter.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header from '../sections/header/header.stories.js';
import searchResults from '../sections/search/search-results.stories.js';
import { blogs, pages } from '../store.js';
import { templatePage } from '../templates.js';

const sections = [announcementBar, header, searchResults, newsletter, footer];

const search = searchPage({
  terms: 'fencing',
  filters: [f.availability(), f.price(), f.protection(), f.fie(), f.brand()],
  pages: [pages['shipping-policy']],
  articles: [blogs.journal.articles[0]],
});

/** The search results page as `templates/search.json` lays it out, between the header and footer groups. */
export default {
  title: 'Pages/Search page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: templatePage('search', { variables: { search }, globals: { routes: collectionMenu.routes } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const main = canvas.getByRole('main');
    await expect(within(main).getByRole('heading', { level: 1, name: 'Search results' })).toBeVisible();
    await expect(within(main).getByRole('heading', { level: 2, name: '3 matching products' })).toBeVisible();
    await expect(within(main).getByRole('heading', { level: 2, name: '2 related reads' })).toBeVisible();
    await expect(canvas.getByRole('banner')).toBeVisible();
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
