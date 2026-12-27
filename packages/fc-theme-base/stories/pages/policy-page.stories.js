import { expect, waitFor, within } from 'storybook/test';
import footer from '../sections/footer/footer.stories.js';
import newsletter from '../sections/footer/newsletter.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header from '../sections/header/header.stories.js';
import policy from '../sections/page/policy.stories.js';
import { pages } from '../store.js';
import { templatePage } from '../templates.js';

const sections = [announcementBar, header, policy, newsletter, footer];

/** A policy page as `templates/page.policy.json` lays it out, with the store's Return & Refund Policy. */
export default {
  title: 'Pages/Policy page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: templatePage('page.policy', { variables: { page: pages['refund-policy'] } }),
};

export const Default = {
  play: async ({ canvas }) => {
    const main = canvas.getByRole('main');
    await expect(within(main).getByRole('heading', { level: 1, name: 'Return & Refund Policy' })).toBeVisible();
    await expect(within(main).getByRole('heading', { level: 2, name: 'Can I return or exchange my purchase?' })).toBeVisible();
    await waitFor(() => expect(within(main).getByRole('navigation', { name: 'On this page' })).toBeVisible());
    await expect(canvas.getByRole('link', { name: /Cart/ })).toHaveAttribute('href', '/cart');
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
