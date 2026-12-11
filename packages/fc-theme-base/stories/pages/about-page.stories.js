import { expect, within } from 'storybook/test';
import aboutClosing from '../sections/about/about-closing.stories.js';
import footer from '../sections/footer/footer.stories.js';
import newsletter from '../sections/footer/newsletter.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header from '../sections/header/header.stories.js';
import { pages } from '../store.js';
import { templatePage } from '../templates.js';

// Every About section loads section-about.css, as the closing story does.
const sections = [announcementBar, header, aboutClosing, newsletter, footer];

/**
 * The About page as `templates/page.about.json` stacks it, between the header and footer groups: the hero, the story,
 * the clubs, the principles, the programs, the timeline, the brands, the numbers and the closing invitation. The header
 * floats over the hero's photo.
 */
export default {
  title: 'Pages/About page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: templatePage('page.about', { variables: { page: pages['about-us'] } }),
};

export const Default = {
  play: async ({ canvas, canvasElement }) => {
    const main = canvas.getByRole('main');
    await expect(within(main).getByRole('heading', { level: 1, name: 'From first lesson to the final touch.' })).toBeVisible();
    for (const name of [
      "It started in other people's clubs",
      'The clubs we call home',
      'Prêts',
      'Pricing built for clubs, schools, and teams',
      'Allez',
      'Official dealer for the brands fencers trust',
      'Touché',
      'La belle',
    ]) {
      await expect(within(main).getByRole('heading', { level: 2, name })).toBeVisible();
    }
    // Each chapter link in the hero leads to its chapter further down the page.
    for (const link of within(canvas.getByRole('navigation', { name: 'Chapters' })).getAllByRole('link')) {
      await expect(canvasElement.querySelector(link.getAttribute('href'))).not.toBeNull();
    }
    await expect(canvas.getByRole('banner')).toBeVisible();
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};
