import { expect, within } from 'storybook/test';
import footer from '../sections/footer/footer.stories.js';
import newsletter from '../sections/footer/newsletter.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header from '../sections/header/header.stories.js';
import article from '../sections/journal/article.stories.js';
import { blogs } from '../store.js';
import { templatePage } from '../templates.js';

const sections = [announcementBar, header, article, newsletter, footer];

/**
 * A Journal article as `templates/article.json` lays it out, with one of the store's articles: the Blog post section,
 * then Page links, Category links and Related articles.
 */
export default {
  title: 'Pages/Article page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: templatePage('article', {
    variables: { article: blogs.journal.articles.find((article) => article.handle === 'caring-for-your-fie-mask'), blog: blogs.journal },
    globals: { routes: { root_url: '/', search_url: '/search', cart_url: '/cart', all_products_collection_url: '/collections/all' } },
  }),
};

export const Default = {
  play: async ({ canvas }) => {
    const main = canvas.getByRole('main');
    await expect(within(main).getByRole('heading', { level: 1, name: 'Caring for your FIE mask' })).toBeVisible();
    await expect(within(main).getByRole('navigation', { name: 'Explore Fencing Club' })).toBeVisible();
    await expect(within(main).getByRole('navigation', { name: 'Shop by category' })).toBeVisible();
    await expect(within(main).getByRole('region', { name: 'Keep reading' })).toBeVisible();
    await expect(within(main).getByRole('heading', { level: 3, name: 'How to wash fencing whites without damaging them' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: /Cart/ })).toHaveAttribute('href', '/cart');
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
