import { expect, within } from 'storybook/test';
import { collectionFilters as f, collectionMenu, collectionPage, question } from '../fixtures.js';
import buyingGuide from '../sections/collection/buying-guide.stories.js';
import collectionGrid from '../sections/collection/collection-grid.stories.js';
import collectionHero from '../sections/collection/collection-hero.stories.js';
import recentlyViewed from '../sections/collection/recently-viewed.stories.js';
import footer from '../sections/footer/footer.stories.js';
import newsletter from '../sections/footer/newsletter.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header from '../sections/header/header.stories.js';
import { templatePage } from '../templates.js';

const sections = [announcementBar, header, collectionHero, collectionGrid, recentlyViewed, buyingGuide, newsletter, footer];

// The Clothing collection with Shopify's filters and the buying guide's questions.
const collection = {
  ...collectionPage({ filters: [f.availability(), f.price(), f.protection(), f.size(), f.brand()], count: 137 }),
  metafields: { custom: { questions: { value: [question('How should a jacket fit?', 'Snug at the chest, with room to lunge.')] } } },
};

/**
 * A collection page as `templates/collection.json` stacks it, between the header and footer groups: the banner with
 * its categories, the product grid with filters and sort, recently viewed products and the buying guide. Recently
 * viewed stays hidden until this browser has viewed a product.
 */
export default {
  title: 'Pages/Collection page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: templatePage('collection', { variables: { collection }, globals: { routes: collectionMenu.routes } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const main = canvas.getByRole('main');
    await expect(within(main).getByRole('heading', { level: 1, name: 'Clothing' })).toBeVisible();
    await expect(within(main).getByRole('navigation', { name: 'Clothing categories' })).toBeVisible();
    await expect(within(main).getByRole('combobox', { name: /Sort/ })).toBeInTheDocument();
    await expect(within(main).getByRole('heading', { level: 3, name: 'Saber Electric Pro-Grip Glove 800N (FIE)' })).toBeVisible();
    await expect(within(main).getByRole('heading', { level: 2, name: 'How to choose clothing' })).toBeVisible();
    // Testing Library counts a section's own <header> as a banner too, so the site header is the first.
    await expect(canvas.getAllByRole('banner')[0]).toBeVisible();
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
