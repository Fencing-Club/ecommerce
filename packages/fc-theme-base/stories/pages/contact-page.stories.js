import { expect, within } from 'storybook/test';
import footer from '../sections/footer/footer.stories.js';
import newsletter from '../sections/footer/newsletter.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header from '../sections/header/header.stories.js';
import contactForm from '../sections/contact/contact-form.stories.js';
import breadcrumbs from '../sections/page/breadcrumbs.stories.js';
import { pages } from '../store.js';
import { templatePage } from '../templates.js';

const sections = [announcementBar, header, breadcrumbs, contactForm, newsletter, footer];

/** The Contact page as `templates/page.contact.json` stacks it: breadcrumbs, then the contact form. */
export default {
  title: 'Pages/Contact page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: templatePage('page.contact', { variables: { page: pages.contact } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const main = canvas.getByRole('main');
    const breadcrumb = within(main).getByRole('navigation', { name: 'Breadcrumb' });
    await expect(within(breadcrumb).getByText('Contact')).toHaveAttribute('aria-current', 'page');
    await expect(within(main).getByRole('heading', { level: 1, name: 'How can we help?' })).toBeVisible();
    await expect(within(main).getByRole('button', { name: 'Send message' })).toBeVisible();
    await expect(within(main).getByRole('region', { name: 'A few quick answers' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: /Cart/ })).toHaveAttribute('href', '/cart');
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
