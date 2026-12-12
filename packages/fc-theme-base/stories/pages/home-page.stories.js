import { expect, within } from 'storybook/test';
import footer from '../sections/footer/footer.stories.js';
import newsletter from '../sections/footer/newsletter.stories.js';
import announcementBar from '../sections/header/announcement-bar.stories.js';
import header, { OverHeroPhoto } from '../sections/header/header.stories.js';
import bestSellers from '../sections/home/best-sellers.stories.js';
import brandLogos from '../sections/home/brand-logos.stories.js';
import categoryGrid from '../sections/home/category-grid.stories.js';
import featuredPicks from '../sections/home/featured-picks.stories.js';
import hero from '../sections/home/home-hero.stories.js';
import journalHighlights from '../sections/home/journal-highlights.stories.js';
import testimonials from '../sections/home/testimonials.stories.js';
import whyUs from '../sections/home/why-us.stories.js';
import { templatePage } from '../templates.js';

const sections = [announcementBar, header, hero, featuredPicks, categoryGrid, bestSellers, whyUs, testimonials, brandLogos, journalHighlights, newsletter, footer];

/**
 * The homepage as `templates/index.json` stacks it, between the header and footer groups. The header floats over the
 * hero's photo.
 */
export default {
  title: 'Pages/Home page',
  parameters: { layout: 'fullscreen' },
  loaders: sections.flatMap((story) => story.loaders ?? []),
  render: templatePage('index'),
};

export const Default = {
  play: async ({ canvas }) => {
    const main = canvas.getByRole('main');
    await expect(within(main).getByRole('heading', { level: 1, name: 'Shop' })).toBeVisible();
    for (const name of [
      'Featured picks',
      'Shop by category',
      'Best sellers',
      'Trusted by competitive fencers, clubs, and coaches nationwide',
      'Loved by the fencing community',
      'Official dealer for the sport’s best brands',
      'From the journal',
    ]) {
      await expect(within(main).getByRole('heading', { level: 2, name })).toBeVisible();
    }
    await expect(within(main).getByRole('link', { name: 'Shop Masks' })).toHaveAttribute('href', '/collections/masks');
    await expect(within(main).getByRole('heading', { level: 3, name: 'How to wash fencing whites without damaging them' })).toBeVisible();
    await expect(canvas.getByRole('banner')).toBeVisible();
    await expect(canvas.getByRole('contentinfo')).toBeVisible();
  },
};

const homeLogo = (canvas) => within(within(canvas.getByRole('banner')).getByRole('link', { name: 'Fencing Club' })).getByRole('img', { name: 'Fencing Club' });

/** From 990px the header floats over the hero's photo, as Home hero > Header over this section is on, with the light logo. */
export const HeaderOverHero = {
  parameters: OverHeroPhoto.parameters,
  globals: OverHeroPhoto.globals,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('banner').getBoundingClientRect().bottom).toBeGreaterThan(canvas.getByRole('main').getBoundingClientRect().top);
    await expect(homeLogo(canvas)).toHaveAttribute('src', expect.stringContaining('fencing-club-logo-light'));
  },
};

/** With Header over this section off, the header sits above the hero with the logo, as on any other page. */
export const HeaderAboveHero = {
  parameters: OverHeroPhoto.parameters,
  globals: OverHeroPhoto.globals,
  render: templatePage('index', { sections: { hero: { header_overlay: false } } }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('banner').getBoundingClientRect().bottom).toBeLessThanOrEqual(canvas.getByRole('main').getBoundingClientRect().top);
    await expect(homeLogo(canvas)).toHaveAttribute('src', expect.not.stringContaining('fencing-club-logo-light'));
  },
};
