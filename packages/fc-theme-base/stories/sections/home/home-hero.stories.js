import { expect, waitFor } from 'storybook/test';
import { image } from '../../fixtures.js';
import { loadScript, loadStylesheet, section } from '../../liquid.js';
import { templateSection } from '../../templates.js';

/**
 * `sections/home-hero.liquid` as `templates/index.json` sets it up: full-bleed slides that fade one to the next. Each
 * slide is a `_hero-slide` block. Autoplay stays off so the play tests see each slide when they choose it.
 */
export default {
  title: 'Sections/Home/Hero',
  args: { autoplay: false },
  loaders: [loadStylesheet('section-home.css'), loadScript('fc-carousel.js')],
  parameters: { layout: 'fullscreen' },
};

export const Slides = {
  render: templateSection('index', 'home-hero'),
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Shop' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Shop Now' })).toHaveAttribute('href', '/collections/all');
    await userEvent.click(canvas.getByRole('button', { name: 'Next slide' }));
    await waitFor(() => expect(canvas.getByRole('tab', { name: 'Slide 2' })).toHaveAttribute('aria-selected', 'true'));
    await waitFor(() => expect(canvas.getByRole('group', { name: '2 of 3' })).toBeVisible());
    await expect(canvas.getByRole('link', { name: 'Blades' })).toHaveAttribute('href', '/collections/blades');
    await expect(canvas.getByRole('link', { name: 'Weapons' })).toHaveAttribute('href', '/collections/weapons');
  },
};

/** With one slide there's nothing to move to, so the arrows and dots are left out. */
export const OneSlide = {
  render: section('home-hero', {
    blocks: [
      {
        id: 'slide-1',
        type: '_hero-slide',
        settings: { image: image('collection-fie-800n-jacket.jpg', '') },
        blocks: [{ id: 'slide-1-heading', type: 'heading', settings: { heading: 'Shop', tag: 'h1', size: 'xl' } }],
      },
    ],
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Shop' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Next slide' })).toBeNull();
  },
};
