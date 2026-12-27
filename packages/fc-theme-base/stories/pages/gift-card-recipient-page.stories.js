import { expect, within } from 'storybook/test';
import { giftCard } from '../fixtures.js';
import footer from '../sections/footer/footer.stories.js';
import recipientPage from '../sections/gift-card/main-gift-card.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header from '../sections/header/header.stories.js';
import { sectionPage } from '../templates.js';

/**
 * A gift card's own page, the one Shopify's gift card email links to, as `templates/gift_card.liquid` renders it
 * between the header and footer groups. From 990px the header floats over the dark hero.
 */
export default {
  title: 'Pages/Gift card recipient page',
  parameters: { layout: 'fullscreen' },
  loaders: [announcementBar, header, recipientPage, footer].flatMap((story) => story.loaders ?? []),
  render: sectionPage('gift_card', 'main-gift-card', { variables: { gift_card: giftCard() } }),
};

export const SentAsAGift = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('banner')).toBeVisible();
    const main = within(canvas.getByRole('main'));
    await expect(main.getByRole('heading', { level: 1, name: 'Here’s to your next bout, Sam.' })).toBeVisible();
    await expect(main.getByRole('button', { name: 'Copy gift card code' })).toBeVisible();
    await expect(main.getByRole('heading', { level: 2, name: 'Where to start' })).toBeVisible();
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
