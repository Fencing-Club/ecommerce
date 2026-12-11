import { expect, within } from 'storybook/test';
import footer from '../sections/footer/footer.stories.js';
import newsletter from '../sections/footer/newsletter.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header from '../sections/header/header.stories.js';
import faq from '../sections/faq/faq.stories.js';
import breadcrumbs from '../sections/page/breadcrumbs.stories.js';
import { pages } from '../store.js';
import { templatePage } from '../templates.js';

const sections = [announcementBar, header, breadcrumbs, faq, newsletter, footer];

/** The FAQ page as `templates/page.faq.json` stacks it: breadcrumbs, then the FAQ topics and their questions. */
export default {
  title: 'Pages/FAQ page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: templatePage('page.faq', { variables: { page: pages.faq } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const main = canvas.getByRole('main');
    const breadcrumb = within(main).getByRole('navigation', { name: 'Breadcrumb' });
    await expect(within(breadcrumb).getByText('Frequently asked questions')).toHaveAttribute('aria-current', 'page');
    await expect(within(main).getByRole('heading', { level: 1, name: 'Frequently asked questions' })).toBeVisible();
    await expect(within(main).getByRole('navigation', { name: 'FAQ topics' })).toBeVisible();
    await expect(within(main).getByRole('heading', { level: 2, name: 'Shipping' })).toBeVisible();
    await expect(within(main).getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/pages/contact');
    await expect(canvas.getByRole('link', { name: /Cart/ })).toHaveAttribute('href', '/cart');
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
